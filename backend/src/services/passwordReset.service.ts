import { createHash, randomBytes } from "node:crypto";
import { db, FieldValue } from "../config/firebase";
import { env } from "../config/env";
import { AppError } from "../utils/AppError";
import { hashPassword } from "../utils/password";
import { forgetAccountStatus } from "../utils/accountStatus";
import { recordAdminAction } from "./adminAudit.service";
import { notify } from "./notify.service";
import { logAccount } from "./accountLog.service";

// Password reset links, made by the superadmin for someone who lost access (support requests). The
// superadmin sends the link by email; the person opens it and chooses their own password, so no one
// else ever knows it. A link works once and for 24 hours; making a new one cancels the old ones.
// Only a hash of the token is kept (passwordResets/<hash> { userId, createdAt, expiresAt, usedAt }),
// so a database reader can't use it. Deleted with the account; pruned 30 days after it expires.

const resets = db.collection("passwordResets");
const users = db.collection("users");
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
export const RESET_LINK_HOURS = 24;

const hashOf = (token: string) => createHash("sha256").update(token).digest("hex");

function invalid(): AppError {
  return new AppError(400, "RESET_LINK_INVALID", "This link has expired or was already used.");
}

/** The app's address, for the link (the first CORS origin is the app). */
function appOrigin(): string {
  const origin = env.CORS_ORIGIN.split(",")[0]?.trim() ?? "";
  return origin.replace(/\/$/, "");
}

/** a***@example.com: enough for the person to see it is their account. */
function mask(email: string): string {
  const [name = "", domain = ""] = email.split("@");
  return `${name.slice(0, 1)}***@${domain}`;
}

export async function createResetLink(actorId: string, targetId: string) {
  const doc = await users.doc(targetId).get();
  if (!doc.exists) throw AppError.notFound("user");
  if (doc.data()!.role === "superadmin") throw AppError.forbidden("A superadmin's password can only be changed by themselves.");

  // Earlier links for this account stop working.
  const open = await resets.where("userId", "==", targetId).get();
  const now = Date.now();
  const batch = db.batch();
  open.docs.filter((d) => !d.data().usedAt && Date.parse(d.data().expiresAt) > now).forEach((d) => batch.update(d.ref, { usedAt: new Date(now).toISOString(), cancelled: true }));

  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(now + RESET_LINK_HOURS * HOUR_MS).toISOString();
  batch.set(resets.doc(hashOf(token)), { userId: targetId, createdBy: actorId, createdAt: new Date(now).toISOString(), expiresAt, usedAt: null });
  await batch.commit();

  // The link itself is never put in the audit log or the alert.
  await recordAdminAction(actorId, "user.reset_link", targetId, { expiresAt });
  return { url: `${appOrigin()}/reset-password/${token}`, expiresAt };
}

async function load(token: string) {
  const ref = resets.doc(hashOf(token));
  const doc = await ref.get();
  const d = doc.data();
  if (!d || d.usedAt || Date.parse(d.expiresAt) <= Date.now()) throw invalid();
  return { ref, userId: d.userId as string };
}

/** For the page that asks for the new password: is the link good, and whose account it is (masked). */
export async function inspectResetLink(token: string) {
  const { userId } = await load(token);
  const user = await users.doc(userId).get();
  if (!user.exists) throw invalid();
  return { email: mask(user.data()!.email as string) };
}

export async function useResetLink(token: string, password: string, req: import("express").Request) {
  const { ref, userId } = await load(token);
  const userRef = users.doc(userId);
  const passwordHash = await hashPassword(password);
  const email = await db.runTransaction(async (tx) => {
    const [link, user] = await Promise.all([tx.get(ref), tx.get(userRef)]);
    if (!link.exists || link.data()!.usedAt || !user.exists) throw invalid();
    // Ends every earlier session, like any password change.
    tx.update(userRef, { passwordHash, sessionsValidFrom: Date.now(), updatedAt: FieldValue.serverTimestamp() });
    tx.update(ref, { usedAt: new Date().toISOString() });
    return user.data()!.email as string;
  });
  forgetAccountStatus(userId);
  logAccount(userId, "password_changed", req, "reset link");
  notify("minor", { title: "Password reset link used", accountId: userId, fields: [["Account", email]] });
}

/** Thirty days after they expired (from the scheduler). */
export async function pruneResetLinks() {
  const before = new Date(Date.now() - 30 * DAY_MS).toISOString();
  const snap = await resets.where("expiresAt", "<", before).limit(400).get();
  if (snap.empty) return;
  const batch = db.batch();
  snap.docs.forEach((d) => batch.delete(d.ref));
  await batch.commit();
}
