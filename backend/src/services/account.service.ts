import { FieldPath } from "firebase-admin/firestore";
import { db, bucket, FieldValue } from "../config/firebase";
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
import { notify } from "./notify.service";
import { recordAdminAction } from "./adminAudit.service";
import { setHiddenOwner } from "../utils/hiddenOwners";
import { createHash } from "node:crypto";

const DAY_MS = 24 * 60 * 60 * 1000;
/** How long a deleted account can still be restored by signing in. */
export const GRACE_DAYS = 30;

async function checkPassword(user: FirebaseFirestore.DocumentData, password: string) {
  if (!(await comparePassword(password, user.passwordHash))) {
    throw new AppError(400, "WRONG_PASSWORD", "The password is not right.");
  }
}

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
  "accountActivity",
  "emailClaims",
  "supportRequests",
  "passwordResets",
] as const;
/** Documents whose id starts with `<userId>_`. */
const BY_ID_PREFIX = ["activityDays", "aiUsage", "savedNotes", "sharedNoteSubjects", "accountDevices", "accountIps"] as const;
/** Documents whose id is the user's id. */
const BY_ID = ["activityMeta", "scheduleIntegrations", "riskScores"] as const;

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
export async function exportData(userId: string, password: string) {
  const userDoc = await users.doc(userId).get();
  if (!userDoc.exists) throw AppError.notFound("user");
  // As large services do: the password again (a session someone else took over can't take
  // everything at once), at most once a day (it reads every document), and noted for the operator.
  await checkPassword(userDoc.data()!, password);
  const last = userDoc.data()!.lastExportAt as string | undefined;
  if (last && Date.now() - Date.parse(last) < DAY_MS) {
    throw new AppError(429, "EXPORT_COOLDOWN", "Your data can be downloaded once a day. Try again tomorrow.");
  }
  await users.doc(userId).update({ lastExportAt: new Date().toISOString() });
  notify("minor", { accountId: userId, title: "Data downloaded", fields: [["Account", userDoc.data()!.email]] });
  const { passwordHash: _hidden, ...profile } = (await users.doc(userId).get()).data()!;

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
    ...BY_USER_ID.filter((n) => n !== "emailClaims" && n !== "attachments" && n !== "passwordResets").map((n) => [n, db.collection(n).where("userId", "==", userId).get()] as [string, Promise<FirebaseFirestore.QuerySnapshot>]),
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
 * Deleting an account, the way large services do it: the account is closed at once (signed out
 * everywhere, its shared notes and tests hidden from others) and deleted for good after 30 days.
 * Signing in during those days offers to restore it as it was (restoreAccount).
 */
export async function requestDeletion(userId: string, password: string) {
  const userDoc = await users.doc(userId).get();
  if (!userDoc.exists) throw AppError.notFound("user");
  const user = userDoc.data()!;
  await checkPassword(user, password);
  if (user.role === "superadmin") {
    throw new AppError(400, "SUPERADMIN_DELETE", "The superadmin account can't be deleted here. Remove the role in the database first.");
  }
  const now = Date.now();
  const purgeAt = new Date(now + GRACE_DAYS * DAY_MS).toISOString();
  await users.doc(userId).update({ deletion: { requestedAt: new Date(now).toISOString(), purgeAt }, sessionsValidFrom: now });
  forgetAccountStatus(userId);
  setHiddenOwner(userId, true);
  notify("minor", { accountId: userId, title: "Account deletion requested", fields: [["Account", user.email], ["Deleted for good on", purgeAt]], hint: `It can be restored by signing in within ${GRACE_DAYS} days.` });
  return { purgeAt };
}

/** Signing in to an account waiting to be deleted, and choosing to keep it. */
export async function cancelDeletion(userId: string, by: "self" | string) {
  const doc = await users.doc(userId).get();
  if (!doc.exists || !doc.data()!.deletion) return;
  await users.doc(userId).update({ deletion: FieldValue.delete() });
  forgetAccountStatus(userId);
  if (doc.data()!.disabled !== true) setHiddenOwner(userId, false);
  if (by === "self") notify("minor", { accountId: userId, title: "Account restored", fields: [["Account", doc.data()!.email]], hint: "The person changed their mind within the 30 days." });
  else await recordAdminAction(by, "user.cancel_deletion", userId);
}

/** Accounts whose 30 days are over: deleted for good (from the scheduler). */
export async function purgeDue() {
  const due = await users.where("deletion.purgeAt", "<=", new Date().toISOString()).limit(20).get();
  for (const d of due.docs) {
    try {
      await purgeAccount(d.id);
    } catch (err) {
      console.error(`Could not delete account ${d.id}:`, err);
    }
  }
}

/** Deletes the account and everything that is the person's own, at once. */
export async function purgeAccount(userId: string) {
  const userDoc = await users.doc(userId).get();
  if (!userDoc.exists) return;
  const user = userDoc.data()!;
  if (user.role === "superadmin") return;
  const email = user.email as string;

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
  setHiddenOwner(userId, false);
  for (const forget of [invalidateNotes, invalidateTests, invalidateClasses, invalidateScheduleEvents, invalidateTasks, invalidateSubjects]) forget(userId);
  // Only a fingerprint of the email: the account is gone, its address shouldn't stay in alerts.
  notify("minor", { title: "Account deleted for good", fields: [["Account id", userId], ["Email fingerprint", createHash("sha256").update(email).digest("hex").slice(0, 12)]] });
}
