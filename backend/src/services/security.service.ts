import type { Request } from "express";
import { db, FieldValue } from "../config/firebase";
import { env } from "../config/env";
import { AppError } from "../utils/AppError";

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
  | "switched_off";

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

// ---- Alerts to the webhook ----

async function sendAlert(text: string) {
  const url = env.ALERT_WEBHOOK_URL;
  if (!url) return;
  try {
    const plain = /ntfy/i.test(new URL(url).hostname);
    await fetch(url, {
      method: "POST",
      headers: { "content-type": plain ? "text/plain" : "application/json" },
      // Discord reads "content", Slack "text"; ntfy takes the text itself.
      body: plain ? text : JSON.stringify({ content: text, text }),
      signal: AbortSignal.timeout(5000),
    });
  } catch (err) {
    console.error("Could not send the alert:", err);
  }
}

// ---- Recording ----

export function recordEvent(type: SecurityEventType, req: Request, detail?: string) {
  const w = who(req);
  const key = `${type}|${w.userId ?? w.email ?? w.ip}`;
  if (!allowed(`event|${key}`, 5 * 60_000)) return;
  void events
    .add({ type, ...w, detail: detail?.slice(0, 300) ?? null, at: new Date().toISOString() })
    .catch((err) => console.error("Could not record a security event:", err));
  if (allowed(`alert|${key}`, 10 * 60_000)) {
    void sendAlert(`Study: ${type.replace(/_/g, " ")} - ${w.email ?? w.userId ?? w.ip} (${w.path})${detail ? `: ${detail.slice(0, 120)}` : ""}`);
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
  if (allowed(`alert-error|${message}`, 10 * 60_000)) void sendAlert(`Study: server error - ${message} (${w.path})`);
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

/** From the error handler: an AppError that says someone hit a limit or tried something not allowed. */
export function recordAppError(err: AppError, req: Request) {
  const type = CODE_TYPES[err.code] ?? (err.statusCode === 403 ? "forbidden" : null);
  if (type) recordEvent(type, req, err.message);
}

// ---- Emergency switches ----

let switchCache: { at: number; off: Partial<Record<SwitchName, { at: string; by: string | null }>> } | null = null;

export async function switchesOff() {
  if (switchCache && Date.now() - switchCache.at < 10_000) return switchCache.off;
  const doc = await settings.doc("emergency").get();
  const off = (doc.data()?.off ?? {}) as Partial<Record<SwitchName, { at: string; by: string | null }>>;
  switchCache = { at: Date.now(), off };
  return off;
}

export async function setSwitch(name: SwitchName, on: boolean, by: string) {
  const update = on ? { [`off.${name}`]: FieldValue.delete() } : { [`off.${name}`]: { at: new Date().toISOString(), by } };
  await settings.doc("emergency").set({}, { merge: true });
  await settings.doc("emergency").update(update);
  switchCache = null;
  void sendAlert(`Study: ${name} turned ${on ? "back on" : "off"} by ${by}`);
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
    switches: SWITCHES.map((name) => ({ name, on: !off[name], since: off[name]?.at ?? null, by: off[name]?.by ?? null })),
    suspects: [...byWho.values()].sort((a, b) => b.count - a.count).slice(0, 30),
    events: list.slice(0, 150),
    errors: [...byMessage.values()].sort((a, b) => b.lastAt.localeCompare(a.lastAt)),
    seenAt: (seen.data()?.at as string | undefined) ?? null,
    webhook: Boolean(env.ALERT_WEBHOOK_URL),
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
