import type { Request } from "express";
import { db, FieldValue } from "../config/firebase";
import { env } from "../config/env";
import { AppError } from "../utils/AppError";
import { notify, channelsConfigured, type Channel } from "./notify.service";
import { onEvent, onNotFound } from "./detection.service";
import { recordAdminAction } from "./adminAudit.service";

// What the superadmin needs to notice and stop trouble quickly (admin Security tab):
//
// - Suspicious activity (`securityEvents`): an account running into a limit (too many requests,
//   uploads, notes, logins, AI use, storage full), a forbidden action, a refused calendar link.
//   Written at most once per account and kind per few minutes, so a flood doesn't flood this too.
// - Server errors (`serverErrors`): anything that ended in a 500, at most once per message a minute.
// - Alerts: new events and errors are counted for the superadmin's banner in the app, and, when
//   ALERT_WEBHOOK_URL is set, sent there (a Discord or Slack webhook, or an ntfy.sh topic, which
//   reach a phone), at most once per kind and account per 10 minutes.
// - Emergency switches (`settings/emergency`): turn off uploads, new notes, sharing, sign-ups, AI,
//   classes, timetable reading, or every change at once, for everyone, until switched back on.
//
// Kept 30 days (pruned by the scheduler, pruneOld).

const events = db.collection("securityEvents");
const errors = db.collection("serverErrors");
const settings = db.collection("settings");

export type SecurityEventType =
  | "rate_limited"
  | "login_rate_limited"
  | "upload_rate_limited"
  | "note_rate_limited"
  | "ai_limited"
  | "storage_full"
  | "too_many_notes"
  | "forbidden"
  | "bad_calendar_link"
  | "bad_file_type"
  | "switched_off"
  // From the detection rules (services/detection.service.ts).
  | "admin_probe"
  | "probing"
  | "high_request_rate"
  | "script_client"
  | "many_ips"
  | "many_devices"
  | "shared_device"
  | "new_admin_device"
  | "signup_burst"
  | "login_attack"
  | "credential_stuffing"
  | "risk_rising"
  | "auto_suspended";

/** Which alert channel each kind goes to (notify.service.ts). Kinds that alert on their own: none. */
const CHANNEL: Partial<Record<SecurityEventType, Channel | "none">> = {
  bad_calendar_link: "major",
  admin_probe: "major",
  // These send their own, more detailed alert from detection.service.ts.
  many_devices: "none",
  shared_device: "none",
  new_admin_device: "none",
  signup_burst: "none",
  login_attack: "none",
  credential_stuffing: "none",
  risk_rising: "none",
  auto_suspended: "none",
  switched_off: "none",
};

const TITLES: Partial<Record<SecurityEventType, string>> = {
  rate_limited: "Too many requests",
  login_rate_limited: "Sign-in attempts slowed down",
  upload_rate_limited: "Upload limit reached",
  note_rate_limited: "Note creation limit reached",
  ai_limited: "AI limit reached",
  storage_full: "Storage full",
  too_many_notes: "Note count limit reached",
  forbidden: "Forbidden action",
  bad_calendar_link: "Refused calendar link (possible server probing)",
  bad_file_type: "Disguised or refused file",
  admin_probe: "Non-admin account tried the admin area",
  probing: "Guessing ids (many not-found answers)",
  high_request_rate: "Scripted traffic",
  script_client: "Request from a script, not the app",
  many_ips: "Many addresses on one account",
};

export const SWITCHES = ["uploads", "notes", "sharing", "signups", "ai", "classes", "timetable", "writes"] as const;
export type SwitchName = (typeof SWITCHES)[number];

// ---- Who is asking ----

function who(req: Request) {
  const user = req.user;
  return {
    userId: user?.userId ?? null,
    email: user?.email ?? (typeof req.body?.email === "string" ? String(req.body.email).slice(0, 120) : null),
    ip: req.ip ?? null,
    path: `${req.method} ${req.originalUrl.split("?")[0]}`.slice(0, 200),
  };
}

// ---- Throttling (in memory: the server is one process) ----

const lastWrite = new Map<string, number>();
function allowed(key: string, everyMs: number) {
  const now = Date.now();
  if (now - (lastWrite.get(key) ?? 0) < everyMs) return false;
  if (lastWrite.size > 20_000) lastWrite.clear();
  lastWrite.set(key, now);
  return true;
}


// ---- Recording ----

export interface Who {
  userId: string | null;
  email: string | null;
  ip: string | null;
  path: string;
}

export function recordEvent(type: SecurityEventType, req: Request, detail?: string) {
  const w = who(req);
  // Every occurrence counts toward the account's risk score; the log itself is throttled below.
  onEvent(type, w.userId, detail ?? null);
  recordEventFor(type, w, detail ?? null);
}

/** Writes the event (at most once per kind and account per 5 minutes) and alerts its channel. */
export function recordEventFor(type: SecurityEventType, w: Who, detail: string | null) {
  const key = `${type}|${w.userId ?? w.email ?? w.ip}`;
  if (!allowed(`event|${key}`, 5 * 60_000)) return;
  void events
    .add({ type, ...w, detail: detail?.slice(0, 300) ?? null, at: new Date().toISOString() })
    .catch((err) => console.error("Could not record a security event:", err));
  const channel = CHANNEL[type] ?? "minor";
  if (channel !== "none" && allowed(`alert|${key}`, 10 * 60_000)) {
    notify(channel, {
      title: TITLES[type] ?? type.replace(/_/g, " "),
      accountId: w.userId,
      fields: [["Account", w.email ?? w.userId], ["Address", w.ip], ["Request", w.path], ["Detail", detail?.slice(0, 200)]],
    });
  }
}

export function recordError(err: unknown, req: Request) {
  const message = (err instanceof Error ? err.message : String(err)).slice(0, 300);
  if (!allowed(`error|${message}`, 60_000)) return;
  const w = who(req);
  const stack = err instanceof Error && err.stack ? err.stack.split("\n").slice(0, 6).join("\n") : null;
  void errors
    .add({ message, stack, ...w, at: new Date().toISOString() })
    .catch((e) => console.error("Could not record a server error:", e));
  if (allowed(`alert-error|${message}`, 10 * 60_000)) {
    notify("minor", { title: "Server error", fields: [["Message", message], ["Request", w.path], ["Account", w.email ?? w.userId]], hint: "Details are in the admin panel, Security, Server errors." });
  }
}

/** The AppError codes that count as suspicious activity, and as which kind. */
const CODE_TYPES: Record<string, SecurityEventType> = {
  FORBIDDEN: "forbidden",
  AI_RATE_LIMITED: "ai_limited",
  AI_DAILY_LIMIT: "ai_limited",
  STORAGE_FULL: "storage_full",
  TOO_MANY_FILES: "storage_full",
  TOO_MANY_NOTES: "too_many_notes",
  UNSUPPORTED_FILE_TYPE: "bad_file_type",
  SWITCHED_OFF: "switched_off",
};

/** 403 answers that are ordinary (a closed invite, a full class), not someone trying their luck. */
const ORDINARY_403 = new Set(["ACCOUNT_DISABLED", "INVITE_OFF", "CLASS_FULL", "REFERRAL_INVALID", "SUPERADMIN_DELETE"]);

/** From the error handler: an AppError that says someone hit a limit or tried something not allowed. */
export function recordAppError(err: AppError, req: Request) {
  if (err.statusCode === 404) return onNotFound(req);
  if (err.statusCode === 403 && req.originalUrl.startsWith("/api/admin") && !ORDINARY_403.has(err.code)) {
    return recordEvent("admin_probe", req, err.message);
  }
  const type = CODE_TYPES[err.code] ?? (err.statusCode === 403 && !ORDINARY_403.has(err.code) ? "forbidden" : null);
  if (type) recordEvent(type, req, err.message);
}

// ---- Emergency switches ----

// Each switch that is off: when, by whom, a private reason (admin panel only) and a public message
// everyone sees in a banner (GET /api/status). Plus one announcement with nothing switched off
// ("maintenance tonight at 22:00").
interface OffSwitch {
  at: string;
  by: string | null;
  reason?: string | null;
  message?: string | null;
}
interface Emergency {
  off: Partial<Record<SwitchName, OffSwitch>>;
  announcement: { message: string; at: string } | null;
}

let switchCache: { at: number; value: Emergency } | null = null;

async function emergency(): Promise<Emergency> {
  if (switchCache && Date.now() - switchCache.at < 10_000) return switchCache.value;
  const d = (await settings.doc("emergency").get()).data();
  const value: Emergency = { off: (d?.off ?? {}) as Emergency["off"], announcement: (d?.announcement as Emergency["announcement"]) ?? null };
  switchCache = { at: Date.now(), value };
  return value;
}

export async function switchesOff() {
  return (await emergency()).off;
}

export async function setSwitch(name: SwitchName, on: boolean, by: string, actorId: string, note: { reason?: string | null; message?: string | null } = {}) {
  const value: OffSwitch = { at: new Date().toISOString(), by, reason: note.reason?.trim() || null, message: note.message?.trim() || null };
  const update = on ? { [`off.${name}`]: FieldValue.delete() } : { [`off.${name}`]: value };
  await settings.doc("emergency").set({}, { merge: true });
  await settings.doc("emergency").update(update);
  switchCache = null;
  await recordAdminAction(actorId, on ? "security.switch_on" : "security.switch_off", name, {
    switch: name,
    ...(on ? {} : { reason: value.reason ?? "", message: value.message ?? "" }),
  });
}

export async function setAnnouncement(actorId: string, message: string | null) {
  const text = message?.trim() || null;
  await settings.doc("emergency").set({ announcement: text ? { message: text, at: new Date().toISOString() } : null }, { merge: true });
  switchCache = null;
  await recordAdminAction(actorId, text ? "security.announcement" : "security.announcement_removed", null, text ? { message: text } : undefined);
}

/** For everyone (GET /api/status): what is switched off and why, and the announcement. No reasons, no names. */
export async function publicStatus() {
  const e = await emergency();
  return {
    off: SWITCHES.filter((n) => e.off[n]).map((n) => ({ name: n, since: e.off[n]!.at, message: e.off[n]!.message ?? null })),
    announcement: e.announcement,
  };
}

/** Middleware: refuses while the named switch is off. */
export function unlessSwitchedOff(name: SwitchName) {
  return async (req: Request, _res: unknown, next: (err?: unknown) => void) => {
    try {
      const off = await switchesOff();
      if (off[name]) return next(new AppError(503, "SWITCHED_OFF", "This is turned off for a moment. Try again later."));
      next();
    } catch (err) {
      next(err);
    }
  };
}

// ---- The admin's view ----

const DAY_MS = 24 * 60 * 60 * 1000;

export async function securityOverview() {
  const since = new Date(Date.now() - DAY_MS).toISOString();
  const [recent, errs, off, seen] = await Promise.all([
    events.orderBy("at", "desc").limit(300).get(),
    errors.orderBy("at", "desc").limit(200).get(),
    switchesOff(),
    settings.doc("adminSeen").get(),
  ]);
  const list = recent.docs.map((d) => ({ id: d.id, ...(d.data() as { type: SecurityEventType; userId: string | null; email: string | null; ip: string | null; path: string; detail: string | null; at: string }) }));
  // Accounts (or addresses) with the most events in the last day.
  const byWho = new Map<string, { userId: string | null; email: string | null; ip: string | null; count: number; types: Record<string, number>; lastAt: string }>();
  for (const e of list) {
    if (e.at < since) continue;
    const key = e.userId ?? e.email ?? e.ip ?? "?";
    const entry = byWho.get(key) ?? { userId: e.userId, email: e.email, ip: e.ip, count: 0, types: {}, lastAt: e.at };
    entry.count++;
    entry.types[e.type] = (entry.types[e.type] ?? 0) + 1;
    if (e.at > entry.lastAt) entry.lastAt = e.at;
    byWho.set(key, entry);
  }
  // Errors grouped by message.
  const byMessage = new Map<string, { message: string; count: number; lastAt: string; path: string; stack: string | null }>();
  for (const d of errs.docs) {
    const e = d.data() as { message: string; at: string; path: string; stack: string | null };
    const entry = byMessage.get(e.message) ?? { message: e.message, count: 0, lastAt: e.at, path: e.path, stack: e.stack };
    entry.count++;
    byMessage.set(e.message, entry);
  }
  return {
    switches: SWITCHES.map((name) => ({ name, on: !off[name], since: off[name]?.at ?? null, by: off[name]?.by ?? null, reason: off[name]?.reason ?? null, message: off[name]?.message ?? null })),
    announcement: (await emergency()).announcement,
    suspects: [...byWho.values()].sort((a, b) => b.count - a.count).slice(0, 30),
    events: list.slice(0, 150),
    errors: [...byMessage.values()].sort((a, b) => b.lastAt.localeCompare(a.lastAt)),
    seenAt: (seen.data()?.at as string | undefined) ?? null,
    webhook: Boolean(env.ALERT_WEBHOOK_URL),
    channels: channelsConfigured(),
  };
}

/** For the superadmin's banner: events and errors since they last looked. */
export async function unseenAlerts() {
  const seenAt = ((await settings.doc("adminSeen").get()).data()?.at as string | undefined) ?? "";
  const [e, r] = await Promise.all([events.where("at", ">", seenAt).count().get(), errors.where("at", ">", seenAt).count().get()]);
  return { events: e.data().count, errors: r.data().count };
}

export async function markSeen() {
  await settings.doc("adminSeen").set({ at: new Date().toISOString() });
}

/** Keeps 30 days (from the scheduler). */
export async function pruneOld() {
  const before = new Date(Date.now() - 30 * DAY_MS).toISOString();
  for (const col of [events, errors]) {
    const snap = await col.where("at", "<", before).limit(400).get();
    if (snap.empty) continue;
    const batch = db.batch();
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  }
}
