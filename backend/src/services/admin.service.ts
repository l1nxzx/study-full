import { db, FieldValue } from "../config/firebase";
import { AppError } from "../utils/AppError";
import { forgetAccountStatus } from "../utils/accountStatus";
import { hashPassword } from "../utils/password";
import { adminActionsOn, recordAdminAction } from "./adminAudit.service";
import { accountActivity } from "./accountLog.service";
import { setHiddenOwner } from "../utils/hiddenOwners";
import { accountDevices, accountRisk, describeAgent, forgetFacts, relatedAccounts } from "./detection.service";
import { AggregateField } from "firebase-admin/firestore";

const users = db.collection("users");

export async function listUsers() {
  const snapshot = await users.get();
  return snapshot.docs
    .map((doc) => {
      const d = doc.data();
      return {
        id: doc.id,
        email: d.email as string,
        name: (d.name ?? null) as string | null,
        role: (d.role ?? "user") as "user" | "superadmin",
        disabled: d.disabled === true,
        disabledReason: (d.disabledReason ?? null) as string | null,
        trusted: d.trusted === true,
        pendingDeletion: (d.deletion?.purgeAt ?? null) as string | null,
        lastLoginAt: (d.lastLogin?.at ?? null) as string | null,
        canCreateClasses: d.canCreateClasses === true,
        signedUpThroughClass: (d.signedUpThroughClass ?? null) as string | null,
        referralCodeId: (d.referralCodeId ?? null) as string | null,
        createdAt: (d.createdAt?.toDate?.() ?? null) as Date | null,
      };
    })
    .sort((a, b) => a.email.localeCompare(b.email));
}

async function targetOf(actorId: string, targetId: string) {
  const doc = await users.doc(targetId).get();
  if (!doc.exists) throw AppError.notFound("user");
  if (doc.id === actorId) throw AppError.badRequest("This is your own account; use another account.", "OWN_ACCOUNT");
  return doc;
}

export async function setUserPassword(actorId: string, targetId: string, password: string) {
  const doc = await targetOf(actorId, targetId);
  if (doc.data()!.role === "superadmin") {
    throw AppError.forbidden("A superadmin's password can only be changed by themselves.");
  }
  const passwordHash = await hashPassword(password);
  // Ends every session that existed before now: the old password's sessions stop working.
  await users.doc(targetId).update({ passwordHash, sessionsValidFrom: Date.now(), updatedAt: FieldValue.serverTimestamp() });
  forgetAccountStatus(targetId);
  await recordAdminAction(actorId, "user.password_reset", targetId);
}

export async function setUserDisabled(actorId: string, targetId: string, disabled: boolean, reason: string | null = null) {
  const doc = await targetOf(actorId, targetId);
  if (doc.data()!.role === "superadmin") {
    throw AppError.forbidden("A superadmin account cannot be disabled from the admin panel.");
  }
  const patch: Record<string, unknown> = {
    disabled,
    // Shown to the person when it was the automatic rules; the admin's own note stays in the panel.
    disabledReason: disabled ? "admin" : FieldValue.delete(),
    disabledNote: disabled && reason ? reason : FieldValue.delete(),
    disabledAt: disabled ? new Date().toISOString() : FieldValue.delete(),
    updatedAt: FieldValue.serverTimestamp(),
  };
  // Disabling ends the account's current sessions; enabling it again needs a new sign-in.
  if (disabled) patch.sessionsValidFrom = Date.now();
  await users.doc(targetId).update(patch);
  forgetAccountStatus(targetId);
  forgetFacts(targetId);
  setHiddenOwner(targetId, disabled || Boolean(doc.data()!.deletion));
  await recordAdminAction(actorId, disabled ? "user.disable" : "user.enable", targetId, reason ? { reason } : undefined);
}

/** Signs the account out on every device (its password stays). */
export async function endSessions(actorId: string, targetId: string) {
  await targetOf(actorId, targetId);
  await users.doc(targetId).update({ sessionsValidFrom: Date.now() });
  forgetAccountStatus(targetId);
  await recordAdminAction(actorId, "user.end_sessions", targetId);
}

/** A trusted account is never suspended automatically (services/detection.service.ts). */
export async function setTrusted(actorId: string, targetId: string, trusted: boolean) {
  await targetOf(actorId, targetId);
  await users.doc(targetId).update({ trusted });
  forgetFacts(targetId);
  await recordAdminAction(actorId, trusted ? "user.trust" : "user.untrust", targetId);
}

const iso = (v: unknown) => ((v as { toDate?: () => Date })?.toDate?.()?.toISOString() ?? (typeof v === "string" ? v : null));

/** Everything about one account, for the admin panel's account view. */
export async function accountDetail(targetId: string) {
  const doc = await users.doc(targetId).get();
  if (!doc.exists) throw AppError.notFound("user");
  const d = doc.data()!;
  const count = (col: string) => db.collection(col).where("userId", "==", targetId).count().get().then((r) => r.data().count);
  const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const [risk, seen, notes, tests, attempts, tasks, conversations, storage, shared, aiDays, memberships, events, actions] = await Promise.all([
    accountRisk(targetId),
    accountDevices(targetId),
    count("notes"),
    count("tests"),
    count("testAttempts"),
    count("tasks"),
    count("conversations"),
    db.collection("attachments").where("userId", "==", targetId).aggregate({ bytes: AggregateField.sum("fileSize"), files: AggregateField.count() }).get(),
    db.collection("notes").where("userId", "==", targetId).where("linkAccess", "==", "anyone").count().get(),
    db.collection("aiUsage").where("userId", "==", targetId).limit(60).get(),
    db.collection("classMembers").where("userId", "==", targetId).get(),
    db.collection("securityEvents").where("userId", "==", targetId).limit(300).get(),
    adminActionsOn(targetId, 200),
  ]);
  const activity = await accountActivity(targetId);
  const classIds = memberships.docs.map((m) => m.data().classId as string);
  const classDocs = classIds.length ? await db.getAll(...classIds.map((id) => db.collection("classGroups").doc(id))) : [];
  const related = await relatedAccounts(targetId, {
    deviceIds: [...new Set(seen.devices.map((x) => x.deviceId).filter((x): x is string => Boolean(x)))],
    ips: seen.ips.map((x) => x.ip),
  });
  return {
    id: doc.id,
    email: d.email as string,
    name: (d.name ?? null) as string | null,
    role: (d.role ?? "user") as string,
    createdAt: iso(d.createdAt),
    disabled: d.disabled === true,
    disabledReason: (d.disabledReason ?? null) as string | null,
    disabledNote: (d.disabledNote ?? null) as string | null,
    disabledAt: (d.disabledAt ?? null) as string | null,
    trusted: d.trusted === true,
    canCreateClasses: d.canCreateClasses === true,
    referralCodeId: (d.referralCodeId ?? null) as string | null,
    signedUpThroughClass: (d.signedUpThroughClass ?? null) as string | null,
    deletion: (d.deletion ?? null) as { requestedAt: string; purgeAt: string } | null,
    termsAcceptedAt: (d.termsAcceptedAt ?? null) as string | null,
    lastExportAt: (d.lastExportAt ?? null) as string | null,
    signup: d.signup ? { ...d.signup, device: describeAgent(d.signup.userAgent ?? null) } : null,
    lastLogin: d.lastLogin ? { ...d.lastLogin, device: describeAgent(d.lastLogin.userAgent ?? null) } : null,
    risk,
    devices: seen.devices,
    ips: seen.ips,
    related,
    usage: {
      notes,
      tests,
      attempts,
      tasks,
      conversations,
      files: Number(storage.data().files ?? 0),
      storageBytes: Number(storage.data().bytes ?? 0),
      publicLinks: shared.data().count,
      aiLast7Days: aiDays.docs.map((x) => x.data()).filter((x) => String(x.day) >= since).sort((a, b) => String(b.day).localeCompare(String(a.day))).map((x) => ({ day: x.day as string, units: Number(x.units ?? 0), requests: Number(x.requests ?? 0) })),
    },
    classes: memberships.docs.map((m) => {
      const c = classDocs.find((x) => x.id === m.data().classId);
      return { classId: m.data().classId as string, name: (c?.data()?.name ?? "?") as string, role: m.data().role as string, joinedAt: m.data().joinedAt as string };
    }),
    events: events.docs.map((e) => ({ id: e.id, ...(e.data() as { type: string; ip: string | null; path: string; detail: string | null; at: string }) })).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 100),
    actions,
    activity: activity.map((x) => ({ ...x, device: x.userAgent ? describeAgent(x.userAgent) : null })),
  };
}
