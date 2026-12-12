import { randomBytes } from "crypto";
import { db, FieldValue } from "../config/firebase";
import { AppError } from "../utils/AppError";
import { forgetAccountStatus } from "../utils/accountStatus";
import type { AuthPayload } from "../types";
import { recordAdminAction } from "./adminAudit.service";

// Classes ("class groups" in the code: `classes` already means the weekly timetable lessons).
// A class is a group of students; one of them is its admin. Being in one adds shared things (notes
// and tests shared with the class) next to your own; it never shows anyone your own notes,
// statistics or grades.
//
// Only accounts the superadmin allowed (`canCreateClasses` on the user) can create a class, because
// a class's invite link lets new people sign up without a referral code. Limits keep that in check:
// MAX_MEMBERS people per class, MAX_INVITE_SIGNUPS accounts ever created through one class's link
// (so removing people can't be used to make endless accounts), MAX_ADMIN_CLASSES classes per admin.
// Everything that happens to a class is logged (classActivity) for the superadmin, who can suspend
// a class: then nobody can join it or sign up through it, and it grants no access to anything.
//
// Documents:
//   classGroups/<id>   { name, adminId, memberCount, maxMembers, inviteCode, inviteEnabled,
//                        inviteSignups, suspended, suspendedReason, createdAt }
//   classMembers/<classId>_<userId>  { classId, userId, email, role: "admin" | "member", joinedAt, via }
//   classActivity/<auto> { classId, className, type, actorId, actorEmail, targetEmail, at }

export const MAX_MEMBERS = 35;
export const MAX_INVITE_SIGNUPS = 45;
export const MAX_ADMIN_CLASSES = 3;
export const MAX_CLASSES_PER_PERSON = 10;

const groups = db.collection("classGroups");
const members = db.collection("classMembers");
const activity = db.collection("classActivity");
const users = db.collection("users");

type Role = "admin" | "member";
export type ClassActivityType =
  | "created"
  | "joined"
  | "signed_up"
  | "left"
  | "removed"
  | "renamed"
  | "invite_reset"
  | "invite_on"
  | "invite_off"
  | "admin_transferred"
  | "suspended"
  | "unsuspended"
  | "deleted"
  | "timetable_on"
  | "timetable_off"
  | "timetable_link_added"
  | "timetable_link_removed";

function memberId(classId: string, userId: string) {
  return `${classId}_${userId}`;
}

function newInviteCode() {
  // Letters and digits that can't be mistaken for each other.
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
  return Array.from(randomBytes(12), (b) => alphabet[b % alphabet.length]).join("");
}

export async function log(classId: string, className: string, type: ClassActivityType, actor: { userId: string | null; email: string | null }, targetEmail: string | null = null) {
  await activity.add({ classId, className, type, actorId: actor.userId, actorEmail: actor.email, targetEmail, at: new Date().toISOString() });
}

// ---- Which classes a person is in (for access checks), kept in memory for a minute ----

const MEMBERSHIP_TTL_MS = 60_000;
const membershipCache = new Map<string, { at: number; classIds: string[] }>();

function forgetMemberships(userId: string) {
  membershipCache.delete(userId);
}

/** The classes this person is in that are not suspended: what grants access to shared things. */
export async function activeClassIds(userId: string): Promise<string[]> {
  const hit = membershipCache.get(userId);
  if (hit && Date.now() - hit.at < MEMBERSHIP_TTL_MS) return hit.classIds;
  const mine = await members.where("userId", "==", userId).get();
  const ids = mine.docs.map((d) => d.data().classId as string);
  const docs = ids.length ? await db.getAll(...ids.map((id) => groups.doc(id))) : [];
  const classIds = docs.filter((d) => d.exists && d.data()!.suspended !== true).map((d) => d.id);
  if (membershipCache.size > 5000) membershipCache.clear();
  membershipCache.set(userId, { at: Date.now(), classIds });
  return classIds;
}

/** Everyone in a class loses or gains access at once (a suspension, a deletion). */
export function forgetAllMemberships() {
  membershipCache.clear();
}

// ---- Reading ----

async function classDoc(classId: string) {
  const doc = await groups.doc(classId).get();
  if (!doc.exists) throw AppError.notFound("class");
  return doc;
}

export async function membership(classId: string, userId: string) {
  const doc = await members.doc(memberId(classId, userId)).get();
  return doc.exists ? (doc.data() as { role: Role; email: string }) : null;
}

export async function requireMember(classId: string, userId: string) {
  const [cls, me] = await Promise.all([classDoc(classId), membership(classId, userId)]);
  if (!me) throw AppError.notFound("class");
  return { cls, me };
}

export async function requireAdmin(classId: string, userId: string) {
  const { cls, me } = await requireMember(classId, userId);
  if (me.role !== "admin") throw AppError.forbidden("Only the class admin can do this.");
  return { cls, me };
}

function summary(doc: FirebaseFirestore.DocumentSnapshot, role: Role) {
  const d = doc.data()!;
  return {
    id: doc.id,
    name: d.name as string,
    role,
    memberCount: (d.memberCount ?? 0) as number,
    maxMembers: (d.maxMembers ?? MAX_MEMBERS) as number,
    suspended: d.suspended === true,
  };
}

export async function canCreateClasses(userId: string): Promise<boolean> {
  const d = (await users.doc(userId).get()).data();
  return d?.canCreateClasses === true || d?.role === "superadmin";
}

export async function listMyClasses(userId: string) {
  const mine = await members.where("userId", "==", userId).get();
  const roles = new Map(mine.docs.map((d) => [d.data().classId as string, d.data().role as Role]));
  const docs = roles.size ? await db.getAll(...[...roles.keys()].map((id) => groups.doc(id))) : [];
  return docs
    .filter((d) => d.exists)
    .map((d) => summary(d, roles.get(d.id)!))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** A class with its members. The invite link is shown only to the admin. Nobody's study data is. */
export async function getClass(userId: string, classId: string) {
  const { cls, me } = await requireMember(classId, userId);
  const list = await members.where("classId", "==", classId).get();
  const ids = list.docs.map((d) => d.data().userId as string);
  const userDocs = ids.length ? await db.getAll(...ids.map((id) => users.doc(id))) : [];
  const names = new Map(userDocs.map((d) => [d.id, (d.data()?.name as string | undefined) ?? null]));
  const d = cls.data()!;
  return {
    ...summary(cls, me.role),
    adminId: d.adminId as string,
    suspendedReason: d.suspended ? ((d.suspendedReason as string | undefined) ?? null) : null,
    // The class's subjects, kept by the admin (classShelf.service.ts).
    subjects: (d.subjects ?? []) as { id: string; code: string; name: string }[],
    members: list.docs
      .map((m) => ({
        userId: m.data().userId as string,
        // Members see each other's names only; the admin also sees addresses.
        email: me.role === "admin" || m.data().userId === userId ? (m.data().email as string) : null,
        name: names.get(m.data().userId) ?? null,
        role: m.data().role as Role,
        joinedAt: m.data().joinedAt as string,
      }))
      .sort((a, b) => (a.role === b.role ? (a.name ?? a.email ?? "").localeCompare(b.name ?? b.email ?? "") : a.role === "admin" ? -1 : 1)),
    invite:
      me.role === "admin"
        ? { code: d.inviteCode as string, enabled: d.inviteEnabled !== false, signupsLeft: Math.max(0, MAX_INVITE_SIGNUPS - (d.inviteSignups ?? 0)) }
        : null,
  };
}

// ---- Creating and running a class ----

export async function createClass(user: AuthPayload, name: string) {
  if (!(await canCreateClasses(user.userId))) {
    throw AppError.forbidden("Creating classes isn't turned on for your account. Ask the site's admin.");
  }
  const mine = await members.where("userId", "==", user.userId).get();
  if (mine.docs.filter((d) => d.data().role === "admin").length >= MAX_ADMIN_CLASSES) {
    throw AppError.badRequest(`You can run at most ${MAX_ADMIN_CLASSES} classes.`, "CLASS_LIMIT");
  }
  if (mine.size >= MAX_CLASSES_PER_PERSON) throw AppError.badRequest(`You can be in at most ${MAX_CLASSES_PER_PERSON} classes.`, "CLASS_LIMIT");

  const ref = groups.doc();
  const now = new Date().toISOString();
  const batch = db.batch();
  batch.set(ref, {
    name,
    adminId: user.userId,
    memberCount: 1,
    maxMembers: MAX_MEMBERS,
    inviteCode: newInviteCode(),
    inviteEnabled: true,
    inviteSignups: 0,
    suspended: false,
    createdAt: now,
  });
  batch.set(members.doc(memberId(ref.id, user.userId)), { classId: ref.id, userId: user.userId, email: user.email, role: "admin", joinedAt: now, via: "created" });
  await batch.commit();
  forgetMemberships(user.userId);
  await log(ref.id, name, "created", user);
  return getClass(user.userId, ref.id);
}

export async function updateClass(user: AuthPayload, classId: string, input: { name?: string; inviteEnabled?: boolean; resetInvite?: boolean }) {
  const { cls } = await requireAdmin(classId, user.userId);
  const d = cls.data()!;
  const patch: Record<string, unknown> = {};
  if (input.name !== undefined && input.name !== d.name) {
    patch.name = input.name;
    await log(classId, input.name, "renamed", user, d.name);
  }
  if (input.inviteEnabled !== undefined && input.inviteEnabled !== (d.inviteEnabled !== false)) {
    patch.inviteEnabled = input.inviteEnabled;
    await log(classId, d.name, input.inviteEnabled ? "invite_on" : "invite_off", user);
  }
  if (input.resetInvite) {
    patch.inviteCode = newInviteCode();
    await log(classId, d.name, "invite_reset", user);
  }
  if (Object.keys(patch).length) await cls.ref.update(patch);
  return getClass(user.userId, classId);
}

export async function removeMember(user: AuthPayload, classId: string, targetId: string) {
  const { cls } = await requireAdmin(classId, user.userId);
  if (targetId === user.userId) throw AppError.badRequest("Make someone else the admin first, or delete the class.", "ADMIN_CANNOT_LEAVE");
  const target = await membership(classId, targetId);
  if (!target) throw AppError.notFound("member");
  await db.runTransaction(async (tx) => {
    tx.delete(members.doc(memberId(classId, targetId)));
    tx.update(cls.ref, { memberCount: FieldValue.increment(-1) });
  });
  forgetMemberships(targetId);
  await log(classId, cls.data()!.name, "removed", user, target.email);
  return getClass(user.userId, classId);
}

export async function leaveClass(user: AuthPayload, classId: string) {
  const { cls, me } = await requireMember(classId, user.userId);
  if (me.role === "admin") throw AppError.badRequest("You're the class admin: make someone else the admin first, or delete the class.", "ADMIN_CANNOT_LEAVE");
  await db.runTransaction(async (tx) => {
    tx.delete(members.doc(memberId(classId, user.userId)));
    tx.update(cls.ref, { memberCount: FieldValue.increment(-1) });
  });
  forgetMemberships(user.userId);
  await log(classId, cls.data()!.name, "left", user);
}

export async function transferAdmin(user: AuthPayload, classId: string, targetId: string) {
  const { cls } = await requireAdmin(classId, user.userId);
  const target = await membership(classId, targetId);
  if (!target || targetId === user.userId) throw AppError.notFound("member");
  const batch = db.batch();
  batch.update(members.doc(memberId(classId, targetId)), { role: "admin" });
  batch.update(members.doc(memberId(classId, user.userId)), { role: "member" });
  batch.update(cls.ref, { adminId: targetId });
  await batch.commit();
  await log(classId, cls.data()!.name, "admin_transferred", user, target.email);
  return getClass(user.userId, classId);
}

async function deleteEverything(classId: string) {
  const [list, placed] = await Promise.all([members.where("classId", "==", classId).get(), db.collection("classPlacements").where("classId", "==", classId).get()]);
  const batch = db.batch();
  list.docs.forEach((d) => batch.delete(d.ref));
  // Where its notes and tests were moved to (services/classShelf.service.ts).
  placed.docs.forEach((d) => batch.delete(d.ref));
  // Its groups' questions (services/classQuestions.service.ts).
  batch.delete(db.collection("classQuestions").doc(classId));
  batch.delete(groups.doc(classId));
  await batch.commit();
  forgetAllMemberships();
}

export async function deleteClass(user: AuthPayload, classId: string) {
  const { cls } = await requireAdmin(classId, user.userId);
  await deleteEverything(classId);
  await log(classId, cls.data()!.name, "deleted", user);
}

// ---- Invites: joining, and signing up through a class ----

async function classByInvite(code: string) {
  if (!/^[a-z0-9]{8,32}$/.test(code)) return null;
  const snap = await groups.where("inviteCode", "==", code).limit(1).get();
  return snap.docs[0] ?? null;
}

function inviteProblem(d: FirebaseFirestore.DocumentData): AppError | null {
  if (d.suspended === true || d.inviteEnabled === false) return new AppError(403, "INVITE_OFF", "This invite link doesn't work anymore. Ask your class for a new one.");
  if ((d.memberCount ?? 0) >= (d.maxMembers ?? MAX_MEMBERS)) return new AppError(403, "CLASS_FULL", "This class is full.");
  return null;
}

/** What the invite page shows (also to people without an account). */
export async function invitePreview(code: string, viewer?: AuthPayload) {
  const doc = await classByInvite(code);
  if (!doc) throw new AppError(404, "INVITE_NOT_FOUND", "This invite link doesn't work. Check it was copied whole, or ask for a new one.");
  const d = doc.data();
  const problem = inviteProblem(d);
  return {
    className: d.name as string,
    memberCount: (d.memberCount ?? 0) as number,
    maxMembers: (d.maxMembers ?? MAX_MEMBERS) as number,
    // Why it can't be used, if it can't: "off" or "full".
    unavailable: problem ? (problem.code === "CLASS_FULL" ? ("full" as const) : ("off" as const)) : null,
    // Signing up through the link has its own limit.
    canSignUp: !problem && (d.inviteSignups ?? 0) < MAX_INVITE_SIGNUPS,
    alreadyMember: viewer ? Boolean(await membership(doc.id, viewer.userId)) : false,
    classId: doc.id,
  };
}

export async function joinByInvite(user: AuthPayload, code: string) {
  const doc = await classByInvite(code);
  if (!doc) throw new AppError(404, "INVITE_NOT_FOUND", "This invite link doesn't work. Check it was copied whole, or ask for a new one.");
  const mine = await members.where("userId", "==", user.userId).get();
  if (mine.docs.some((d) => d.data().classId === doc.id)) return { classId: doc.id };
  if (mine.size >= MAX_CLASSES_PER_PERSON) throw AppError.badRequest(`You can be in at most ${MAX_CLASSES_PER_PERSON} classes.`, "CLASS_LIMIT");
  await db.runTransaction(async (tx) => {
    const fresh = await tx.get(doc.ref);
    const problem = fresh.exists ? inviteProblem(fresh.data()!) : AppError.notFound("class");
    if (problem) throw problem;
    tx.set(members.doc(memberId(doc.id, user.userId)), { classId: doc.id, userId: user.userId, email: user.email, role: "member", joinedAt: new Date().toISOString(), via: "invite" });
    tx.update(doc.ref, { memberCount: FieldValue.increment(1) });
  });
  forgetMemberships(user.userId);
  await log(doc.id, doc.data().name, "joined", user);
  return { classId: doc.id };
}

/**
 * Part of the sign-up transaction (auth.service.ts) when someone signs up through a class's invite
 * link instead of with a referral code: checks the class can take them, then adds them to it. The
 * caller creates the account in the same transaction.
 */
export async function admitSignUpInTransaction(tx: FirebaseFirestore.Transaction, code: string, userId: string, email: string) {
  const doc = await classByInvite(code);
  if (!doc) throw new AppError(403, "INVITE_INVALID", "This invite link doesn't work anymore. Ask your class for a new one.");
  const fresh = await tx.get(doc.ref);
  const d = fresh.data()!;
  const problem = inviteProblem(d);
  if (problem) throw problem;
  if ((d.inviteSignups ?? 0) >= MAX_INVITE_SIGNUPS) {
    throw new AppError(403, "INVITE_SIGNUPS_USED", "This class can't bring in more new accounts. Ask the class for a referral code instead.");
  }
  return {
    classId: doc.id,
    className: d.name as string,
    // Writes, done after the transaction's reads.
    write: () => {
      tx.set(members.doc(memberId(doc.id, userId)), { classId: doc.id, userId, email, role: "member", joinedAt: new Date().toISOString(), via: "signup" });
      tx.update(doc.ref, { memberCount: FieldValue.increment(1), inviteSignups: FieldValue.increment(1) });
    },
  };
}

export async function logSignUp(classId: string, className: string, userId: string, email: string) {
  await log(classId, className, "signed_up", { userId, email });
}

// ---- The superadmin's view ----

const DAY_MS = 24 * 60 * 60 * 1000;

/** Every class, with what happened in it lately and anything that looks wrong. */
export async function adminListClasses() {
  const since = new Date(Date.now() - 7 * DAY_MS).toISOString();
  const [all, recent] = await Promise.all([groups.get(), activity.where("at", ">=", since).get()]);
  const events = recent.docs.map((d) => d.data());
  const adminIds = [...new Set(all.docs.map((d) => d.data().adminId as string))];
  const adminDocs = adminIds.length ? await db.getAll(...adminIds.map((id) => users.doc(id))) : [];
  const admins = new Map(adminDocs.map((d) => [d.id, { email: (d.data()?.email as string) ?? "?", disabled: d.data()?.disabled === true }]));
  const dayAgo = new Date(Date.now() - DAY_MS).toISOString();

  return all.docs
    .map((doc) => {
      const d = doc.data();
      const mine = events.filter((e) => e.classId === doc.id);
      const count = (type: ClassActivityType, after = since) => mine.filter((e) => e.type === type && e.at >= after).length;
      const signups24h = count("signed_up", dayAgo);
      const flags: string[] = [];
      if (signups24h >= 10) flags.push(`${signups24h} new accounts in 24 hours`);
      if (count("invite_reset", dayAgo) >= 3) flags.push("invite link reset many times today");
      if (count("removed", dayAgo) >= 5) flags.push("many people removed today");
      if ((d.inviteSignups ?? 0) >= MAX_INVITE_SIGNUPS) flags.push("used all its sign-ups");
      if (admins.get(d.adminId)?.disabled) flags.push("its admin's account is disabled");
      return {
        id: doc.id,
        name: d.name as string,
        admin: { id: d.adminId as string, email: admins.get(d.adminId)?.email ?? "?" },
        memberCount: (d.memberCount ?? 0) as number,
        maxMembers: (d.maxMembers ?? MAX_MEMBERS) as number,
        inviteSignups: (d.inviteSignups ?? 0) as number,
        maxInviteSignups: MAX_INVITE_SIGNUPS,
        inviteEnabled: d.inviteEnabled !== false,
        suspended: d.suspended === true,
        suspendedReason: (d.suspendedReason as string | undefined) ?? null,
        createdAt: d.createdAt as string,
        week: { signups: count("signed_up"), joins: count("joined"), removed: count("removed") + count("left") },
        flags,
      };
    })
    .sort((a, b) => b.flags.length - a.flags.length || a.name.localeCompare(b.name));
}

export async function adminClassDetail(classId: string) {
  const cls = await classDoc(classId);
  const [list, log] = await Promise.all([
    members.where("classId", "==", classId).get(),
    activity.where("classId", "==", classId).get(),
  ]);
  return {
    id: cls.id,
    members: list.docs
      .map((m) => ({ userId: m.data().userId as string, email: m.data().email as string, role: m.data().role as Role, joinedAt: m.data().joinedAt as string, via: (m.data().via as string) ?? null }))
      .sort((a, b) => a.joinedAt.localeCompare(b.joinedAt)),
    activity: log.docs
      .map((e) => ({ id: e.id, ...(e.data() as { type: ClassActivityType; actorEmail: string | null; targetEmail: string | null; at: string }) }))
      .sort((a, b) => b.at.localeCompare(a.at))
      .slice(0, 100),
  };
}

export async function adminSuspendClass(actorId: string, classId: string, suspended: boolean, reason: string | null) {
  const cls = await classDoc(classId);
  await cls.ref.update({ suspended, suspendedReason: suspended ? reason : null });
  forgetAllMemberships();
  await log(classId, cls.data()!.name, suspended ? "suspended" : "unsuspended", { userId: actorId, email: null });
  await recordAdminAction(actorId, suspended ? "class.suspend" : "class.unsuspend", classId, { name: cls.data()!.name, reason });
}

export async function adminDeleteClass(actorId: string, classId: string) {
  const cls = await classDoc(classId);
  await deleteEverything(classId);
  await log(classId, cls.data()!.name, "deleted", { userId: actorId, email: null });
  await recordAdminAction(actorId, "class.delete", classId, { name: cls.data()!.name });
}

export async function adminSetCanCreateClasses(actorId: string, targetId: string, enabled: boolean) {
  const doc = await users.doc(targetId).get();
  if (!doc.exists) throw AppError.notFound("user");
  await doc.ref.update({ canCreateClasses: enabled, updatedAt: FieldValue.serverTimestamp() });
  forgetAccountStatus(targetId);
  await recordAdminAction(actorId, enabled ? "user.allow_classes" : "user.disallow_classes", targetId);
}

/** Recent class events across all classes, for the superadmin's activity list. */
export async function adminRecentClassActivity(limit = 100) {
  const snap = await activity.orderBy("at", "desc").limit(limit).get();
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

/** Whether these people share a class that isn't suspended (for sharing a note with a class). */
export async function isActiveMember(userId: string, classId: string): Promise<boolean> {
  return (await activeClassIds(userId)).includes(classId);
}
