import type { Request } from "express";
import { db } from "../config/firebase";

// What happens to an account, for the admin panel's account view (its History, together with the
// admin actions on it and its security events): signing up and in, failed sign-ins, password
// changes, data downloads, deletion asked for and cancelled, agreeing to the terms, new devices,
// automatic suspension. Documents: accountActivity/<auto> { userId, type, at, ip, device, detail }.
// Kept a year (pruned by the scheduler), and deleted with the account (account.service.ts).

export type AccountActivityType =
  | "signed_up"
  | "signed_in"
  | "sign_in_failed"
  | "password_changed"
  | "data_downloaded"
  | "deletion_requested"
  | "deletion_cancelled"
  | "terms_accepted"
  | "new_device"
  | "auto_suspended";

const log = db.collection("accountActivity");
const last = new Map<string, number>();

function ua(req: Request | null): string | null {
  const v = req?.headers["user-agent"];
  return typeof v === "string" ? v.slice(0, 300) : null;
}

/** Records it; never throws. `onceEveryMs`: at most once per account and kind in that time. */
export function logAccount(userId: string, type: AccountActivityType, req: Request | null, detail: string | null = null, onceEveryMs = 0) {
  if (onceEveryMs) {
    const key = `${userId}|${type}`;
    if (Date.now() - (last.get(key) ?? 0) < onceEveryMs) return;
    if (last.size > 20_000) last.clear();
    last.set(key, Date.now());
  }
  void log
    .add({ userId, type, at: new Date().toISOString(), ip: req?.ip ?? null, userAgent: ua(req), detail: detail?.slice(0, 300) ?? null })
    .catch((err) => console.error("Could not record account activity:", err));
}

export async function accountActivity(userId: string) {
  const snap = await log.where("userId", "==", userId).limit(500).get();
  return snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as { type: AccountActivityType; at: string; ip: string | null; userAgent: string | null; detail: string | null }) }))
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 300);
}

/** Older than a year (from the scheduler). */
export async function pruneAccountActivity() {
  const before = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000).toISOString();
  const snap = await log.where("at", "<", before).limit(400).get();
  if (snap.empty) return;
  const batch = db.batch();
  snap.docs.forEach((d) => batch.delete(d.ref));
  await batch.commit();
}
