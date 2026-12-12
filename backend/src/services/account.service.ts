import { FieldPath } from "firebase-admin/firestore";
import { db, bucket } from "../config/firebase";
import { AppError } from "../utils/AppError";
import { comparePassword } from "../utils/password";
import { forgetAccountStatus } from "../utils/accountStatus";
import { deleteNote, invalidateNotes } from "./notes.service";
import { invalidateTests } from "./tests.service";
import { invalidateClasses } from "./classes.service";
import { invalidateScheduleEvents } from "./scheduleEvents.service";
import { invalidateTasks } from "./tasks.service";
import { invalidateSubjects } from "./subjects.service";
import { log as logClass, forgetAllMemberships } from "./classGroups.service";

// A person's own data: downloading all of it, and deleting the account with all of it (GDPR
// articles 15, 17 and 20). Every collection that holds something of one person is listed here;
// a new collection with user data must be added to one of these lists.

/** Documents with a `userId` field. */
const BY_USER_ID = [
  "subjects",
  "classes",
  "classSessions",
  "tasks",
  "tests",
  "testAttempts",
  "quizAttempts",
  "conversations",
  "testTemplates",
  "scheduleEvents",
  "studySessions",
  "noteVersions",
  "attachments",
  "emailClaims",
] as const;
/** Documents whose id starts with `<userId>_`. */
const BY_ID_PREFIX = ["activityDays", "aiUsage", "savedNotes", "sharedNoteSubjects"] as const;
/** Documents whose id is the user's id. */
const BY_ID = ["activityMeta", "scheduleIntegrations"] as const;

const users = db.collection("users");
const notes = db.collection("notes");
const members = db.collection("classMembers");
const groups = db.collection("classGroups");

function byPrefix(name: string, userId: string) {
  return db
    .collection(name)
    .where(FieldPath.documentId(), ">=", `${userId}_`)
    .where(FieldPath.documentId(), "<", `${userId}_`);
}

/** Firestore values as plain JSON (timestamps become ISO strings). */
function plain(value: unknown): unknown {
  if (value === null || typeof value !== "object") return value;
  const v = value as { toDate?: () => Date };
  if (typeof v.toDate === "function") return v.toDate().toISOString();
  if (Array.isArray(value)) return value.map(plain);
  return Object.fromEntries(Object.entries(value).map(([k, x]) => [k, plain(x)]));
}

function rows(snap: FirebaseFirestore.QuerySnapshot) {
  return snap.docs.map((d) => ({ id: d.id, ...(plain(d.data()) as object) }));
}

/** Everything stored about this person, as one JSON document. Files are listed, not included. */
export async function exportData(userId: string) {
  const userDoc = await users.doc(userId).get();
  if (!userDoc.exists) throw AppError.notFound("user");
  const { passwordHash: _hidden, ...profile } = userDoc.data()!;

  const myNotes = await notes.where("userId", "==", userId).get();
  const out: Record<string, unknown> = {
    exportedAt: new Date().toISOString(),
    account: { id: userId, ...(plain(profile) as object) },
    notes: rows(myNotes),
  };

  // Files are listed (name, type, size), not included: they can be opened from the notes.
  const files = await db.collection("attachments").where("userId", "==", userId).get();
  out.attachments = files.docs.map((f) => {
    const { url: _link, ...meta } = f.data();
    return { id: f.id, ...(plain(meta) as object) };
  });
  const published = myNotes.empty ? [] : await db.getAll(...myNotes.docs.map((n) => db.collection("noteSnapshots").doc(n.id)));
  out.publishedNoteVersions = published.filter((d) => d.exists).map((d) => ({ noteId: d.id, ...(plain(d.data()) as object) }));

  const named: Array<[string, Promise<FirebaseFirestore.QuerySnapshot>]> = [
    ...BY_USER_ID.filter((n) => n !== "emailClaims" && n !== "attachments").map((n) => [n, db.collection(n).where("userId", "==", userId).get()] as [string, Promise<FirebaseFirestore.QuerySnapshot>]),
    ...BY_ID_PREFIX.map((n) => [n, byPrefix(n, userId).get()] as [string, Promise<FirebaseFirestore.QuerySnapshot>]),
    ["classMemberships", members.where("userId", "==", userId).get()],
  ];
  const results = await Promise.all(named.map(([, p]) => p));
  named.forEach(([name], i) => (out[name] = rows(results[i])));

  for (const name of BY_ID) {
    const d = await db.collection(name).doc(userId).get();
    if (d.exists) out[name] = plain(d.data());
  }
  return out;
}

async function deleteQuery(query: FirebaseFirestore.Query) {
  // In pages, so a large account doesn't hit the 500-writes limit of a batch.
  for (;;) {
    const snap = await query.limit(400).get();
    if (snap.empty) return;
    const batch = db.batch();
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
    if (snap.size < 400) return;
  }
}

/** The classes this person is in: an admin hands the class to another member, or the class goes if they are alone. */
async function leaveAllClasses(userId: string, email: string) {
  const mine = await members.where("userId", "==", userId).get();
  for (const m of mine.docs) {
    const { classId, role } = m.data() as { classId: string; role: string };
    const cls = await groups.doc(classId).get();
    const name = (cls.data()?.name as string | undefined) ?? "";
    if (!cls.exists) {
      await m.ref.delete();
      continue;
    }
    if (role === "admin") {
      const others = (await members.where("classId", "==", classId).get()).docs
        .filter((d) => d.data().userId !== userId)
        .sort((a, b) => String(a.data().joinedAt).localeCompare(String(b.data().joinedAt)));
      if (others.length === 0) {
        const placed = await db.collection("classPlacements").where("classId", "==", classId).get();
        const batch = db.batch();
        placed.docs.forEach((d) => batch.delete(d.ref));
        batch.delete(db.collection("classQuestions").doc(classId));
        batch.delete(m.ref);
        batch.delete(cls.ref);
        await batch.commit();
        await logClass(classId, name, "deleted", { userId, email });
        continue;
      }
      // The longest-standing member becomes the admin.
      const next = others[0];
      const batch = db.batch();
      batch.update(next.ref, { role: "admin" });
      batch.update(cls.ref, { adminId: next.data().userId, memberCount: Math.max(0, Number(cls.data()?.memberCount ?? 1) - 1) });
      batch.delete(m.ref);
      await batch.commit();
      await logClass(classId, name, "admin_transferred", { userId, email }, next.data().email ?? null);
      await logClass(classId, name, "left", { userId, email });
      continue;
    }
    const batch = db.batch();
    batch.update(cls.ref, { memberCount: Math.max(0, Number(cls.data()?.memberCount ?? 1) - 1) });
    batch.delete(m.ref);
    await batch.commit();
    await logClass(classId, name, "left", { userId, email });
  }
  forgetAllMemberships();
}

/** Takes the person's email off notes other people shared with them. */
async function removeFromOthersShares(email: string) {
  const shared = await notes.where("sharedEmails", "array-contains", email).get();
  for (const d of shared.docs) {
    const data = d.data();
    await d.ref.update({
      sharedEmails: ((data.sharedEmails ?? []) as string[]).filter((e) => e !== email),
      sharedWith: ((data.sharedWith ?? []) as Array<{ email: string }>).filter((p) => p.email !== email),
    });
    if (data.userId) invalidateNotes(data.userId as string);
  }
}

/**
 * Deletes the account and everything that is the person's own. What stays: the class activity log
 * (that they joined or left a class), the security log (kept 30 days) and the admin audit log.
 */
export async function deleteAccount(userId: string, password: string) {
  const userDoc = await users.doc(userId).get();
  if (!userDoc.exists) throw AppError.notFound("user");
  const user = userDoc.data()!;
  if (!(await comparePassword(password, user.passwordHash))) {
    throw new AppError(400, "WRONG_PASSWORD", "The password is not right.");
  }
  if (user.role === "superadmin") {
    throw new AppError(400, "SUPERADMIN_DELETE", "The superadmin account can't be deleted here. Remove the role in the database first.");
  }
  const email = user.email as string;

  // Stop the account first: from here on no request with its token gets through.
  await users.doc(userId).update({ disabled: true, sessionsValidFrom: Date.now() });
  forgetAccountStatus(userId);

  await leaveAllClasses(userId, email);
  await removeFromOthersShares(email);

  const myNotes = await notes.where("userId", "==", userId).get();
  for (const n of myNotes.docs) await deleteNote(userId, n.id);
  // Any file left behind (a failed upload, a removed note's figure).
  await bucket.deleteFiles({ prefix: `users/${userId}/` }).catch(() => undefined);

  for (const name of BY_USER_ID) await deleteQuery(db.collection(name).where("userId", "==", userId));
  for (const name of BY_ID_PREFIX) await deleteQuery(byPrefix(name, userId));
  for (const name of BY_ID) await db.collection(name).doc(userId).delete();

  await users.doc(userId).delete();
  forgetAccountStatus(userId);
  for (const forget of [invalidateNotes, invalidateTests, invalidateClasses, invalidateScheduleEvents, invalidateTasks, invalidateSubjects]) forget(userId);
}
