import { createHash } from "node:crypto";
import type { Request } from "express";
import { db, FieldValue } from "../config/firebase";
import { forgetAccountStatus } from "../utils/accountStatus";
import { recordAdminAction } from "./adminAudit.service";
import { notify } from "./notify.service";
import { logAccount } from "./accountLog.service";
// Circular on purpose (security.service calls onEvent here): only used inside functions.
import { recordEventFor, type SecurityEventType } from "./security.service";

// Abuse and fraud detection. Three parts:
//
// 1. What is collected about each signed-in request (throttled: one write per account, device and
//    address per 10 minutes): the device (a random id the app keeps on the device, sent as
//    X-Device-Id, with the browser and system from the User-Agent, time zone and screen size), and
//    the IP address. Stored per account: accountDevices/<userId>_<deviceKey>, accountIps/<userId>_<ipKey>;
//    pruned 90 days after they were last seen. Sign-up and the last sign-in are kept on the user.
//
// 2. Rules, each adding points to the account's risk score (riskScores/<userId>; the score halves
//    every 24 hours, so old trouble fades). Points count up to 4 times per rule and hour, so one
//    stuck client can't run it up on its own; a new account (under 48 hours) counts 1.5 times.
//      - running into limits: requests, uploads, notes, AI, storage, note count
//      - forbidden actions, refused calendar links (probing the server), disguised files
//      - many "not found" answers in a row (guessing other people's ids)
//      - very many requests a minute (a script)
//      - many devices or addresses on one account in a short time (a shared or stolen account)
//      - one device used by several accounts, several sign-ups from one device or address
//    Also watched, without points for the account (it is the victim): many failed sign-ins on one
//    account, and one address failing sign-ins on many accounts (credential stuffing).
//
// 3. What happens: 50 points sends a minor alert; 100 suspends the account automatically (if
//    automatic suspension is on, settings/detection) and sends a major alert. The superadmin and
//    accounts marked trusted are never suspended automatically. Everything shows in the admin panel.

const devices = db.collection("accountDevices");
const ips = db.collection("accountIps");
const scores = db.collection("riskScores");
const users = db.collection("users");
const settings = db.collection("settings");

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
export const WATCH_AT = 50;
export const SUSPEND_AT = 100;
const HALF_LIFE_MS = DAY;

/** Points per kind of security event (security.service.ts), for the account that caused it. */
const EVENT_POINTS: Partial<Record<SecurityEventType, number>> = {
  rate_limited: 10,
  upload_rate_limited: 15,
  note_rate_limited: 15,
  ai_limited: 5,
  storage_full: 10,
  too_many_notes: 25,
  forbidden: 10,
  admin_probe: 40,
  bad_calendar_link: 30,
  bad_file_type: 20,
};

// ---- In-memory windows (one server process) ----

const windows = new Map<string, number[]>();
/** Adds now to the window `key` and returns how many entries are within `ms`. */
function hit(key: string, ms: number): number {
  const now = Date.now();
  const list = (windows.get(key) ?? []).filter((t) => now - t < ms);
  list.push(now);
  if (windows.size > 50_000) windows.clear();
  windows.set(key, list);
  return list.length;
}
const sets = new Map<string, Map<string, number>>();
/** Adds `value` to the set `key` and returns how many distinct values were seen within `ms`. */
function distinct(key: string, value: string, ms: number): number {
  const now = Date.now();
  const map = sets.get(key) ?? new Map<string, number>();
  map.set(value, now);
  for (const [v, t] of map) if (now - t >= ms) map.delete(v);
  if (sets.size > 50_000) sets.clear();
  sets.set(key, map);
  return map.size;
}
const once = new Map<string, number>();
/** True at most once per `ms` for `key`. */
function onceEvery(key: string, ms: number): boolean {
  const now = Date.now();
  if (now - (once.get(key) ?? 0) < ms) return false;
  if (once.size > 50_000) once.clear();
  once.set(key, now);
  return true;
}

// ---- The client ----

export interface ClientInfo {
  ip: string | null;
  userAgent: string | null;
  deviceId: string | null;
  timeZone: string | null;
  screen: string | null;
  language: string | null;
}

function header(req: Request, name: string, max: number, pattern?: RegExp): string | null {
  const v = req.headers[name];
  const s = (Array.isArray(v) ? v[0] : v)?.trim().slice(0, max) ?? null;
  return s && (!pattern || pattern.test(s)) ? s : null;
}

export function clientInfo(req: Request): ClientInfo {
  return {
    ip: req.ip ?? null,
    userAgent: header(req, "user-agent", 300),
    deviceId: header(req, "x-device-id", 64, /^[A-Za-z0-9-]{8,64}$/),
    timeZone: header(req, "x-client-tz", 64, /^[A-Za-z0-9_+\-/]+$/),
    screen: header(req, "x-client-screen", 24, /^[0-9x@.]+$/),
    language: header(req, "accept-language", 60),
  };
}

/** The country the host's network reports for the address (Cloudflare's header), when it sends one. */
export function countryOf(req: Request): string | null {
  const country = header(req, "cf-ipcountry", 2, /^[A-Za-z]{2}$/)?.toUpperCase() ?? null;
  return country && country !== "XX" && country !== "T1" ? country : null;
}

function hash(value: string): string {
  return createHash("sha256").update(value).digest("hex").slice(0, 24);
}
const deviceKey = (c: ClientInfo) => hash(c.deviceId ?? `ua:${c.userAgent ?? "?"}`);

/** "Chrome on Android" from a User-Agent, for people to read. */
export function describeAgent(ua: string | null): string {
  if (!ua) return "Unknown";
  const browser = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : /curl|python|axios|node|Go-http|wget|okhttp|postman/i.test(ua) ? "Script" : "Browser";
  const os = /iPhone|iPad/.test(ua) ? "iOS" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Mac OS X|Macintosh/.test(ua) ? "macOS" : /CrOS/.test(ua) ? "ChromeOS" : /Linux/.test(ua) ? "Linux" : "unknown system";
  return `${browser} on ${os}`;
}

// ---- Accounts (cached a few minutes: role, trust, age) ----

interface AccountFacts {
  email: string;
  superadmin: boolean;
  trusted: boolean;
  disabled: boolean;
  createdMs: number;
}
const factsCache = new Map<string, { at: number; facts: AccountFacts | null }>();
async function facts(userId: string): Promise<AccountFacts | null> {
  const hitCache = factsCache.get(userId);
  if (hitCache && Date.now() - hitCache.at < 5 * MINUTE) return hitCache.facts;
  const d = (await users.doc(userId).get()).data();
  const f = d
    ? {
        email: d.email as string,
        superadmin: d.role === "superadmin",
        trusted: d.trusted === true,
        disabled: d.disabled === true,
        createdMs: d.createdAt?.toMillis?.() ?? 0,
      }
    : null;
  if (factsCache.size > 10_000) factsCache.clear();
  factsCache.set(userId, { at: Date.now(), facts: f });
  return f;
}
export function forgetFacts(userId: string) {
  factsCache.delete(userId);
}

// ---- Settings ----

let settingsCache: { at: number; autoSuspend: boolean } | null = null;
export async function detectionSettings() {
  if (settingsCache && Date.now() - settingsCache.at < 30_000) return settingsCache;
  const d = (await settings.doc("detection").get()).data();
  settingsCache = { at: Date.now(), autoSuspend: d?.autoSuspend !== false };
  return settingsCache;
}
export async function setAutoSuspend(actorId: string, on: boolean) {
  await settings.doc("detection").set({ autoSuspend: on, updatedAt: new Date().toISOString() }, { merge: true });
  settingsCache = null;
  await recordAdminAction(actorId, "security.auto_suspend_setting", null, { autoSuspend: on ? "on" : "off" });
}

// ---- Risk score ----

export interface RiskReason {
  rule: string;
  points: number;
  at: string;
  detail: string | null;
}

export function decayed(score: number, updatedAt: string | undefined): number {
  if (!updatedAt) return score;
  const age = Date.now() - Date.parse(updatedAt);
  return age > 0 ? score * Math.pow(0.5, age / HALF_LIFE_MS) : score;
}

/** Adds points to the account's risk score; alerts and suspends at the thresholds. */
export async function addRisk(userId: string, rule: string, points: number, detail: string | null = null) {
  if (points <= 0) return;
  if (hit(`risk|${userId}|${rule}`, HOUR) > 4) return;
  const f = await facts(userId);
  if (!f) return;
  const isNew = f.createdMs > 0 && Date.now() - f.createdMs < 2 * DAY;
  const add = Math.round(points * (isNew ? 1.5 : 1));
  const ref = scores.doc(userId);
  const now = new Date().toISOString();
  const { before, after, reasons } = await db.runTransaction(async (tx) => {
    const d = (await tx.get(ref)).data();
    const before = decayed(Number(d?.score ?? 0), d?.updatedAt);
    const after = before + add;
    const reasons = [{ rule, points: add, at: now, detail: detail?.slice(0, 200) ?? null }, ...((d?.reasons ?? []) as RiskReason[])].slice(0, 40);
    tx.set(ref, { userId, email: f.email, score: after, peak: Math.max(Number(d?.peak ?? 0), after), updatedAt: now, reasons });
    return { before, after, reasons };
  });
  if (before < WATCH_AT && after >= WATCH_AT && after < SUSPEND_AT) {
    recordEventFor("risk_rising", { userId, email: f.email, ip: null, path: "detection" }, `score ${Math.round(after)}`);
    notify("minor", {
      title: "Account risk rising",
      accountId: userId,
      fields: [["Account", f.email], ["Risk score", Math.round(after)], ["Latest", `${rule}${detail ? ` (${detail})` : ""}`], ["Recent reasons", summary(reasons)]],
      hint: `At ${SUSPEND_AT} the account is suspended automatically.`,
    });
  }
  if (after >= SUSPEND_AT) await maybeSuspend(userId, f, after, reasons);
}

function summary(reasons: RiskReason[]): string {
  const counts = new Map<string, number>();
  for (const r of reasons.slice(0, 20)) counts.set(r.rule, (counts.get(r.rule) ?? 0) + r.points);
  return [...counts].sort((a, b) => b[1] - a[1]).map(([rule, p]) => `${rule} +${p}`).join(", ");
}

async function maybeSuspend(userId: string, f: AccountFacts, score: number, reasons: RiskReason[]) {
  if (f.superadmin || f.trusted || f.disabled) return;
  if (!(await detectionSettings()).autoSuspend) {
    if (onceEvery(`would-suspend|${userId}`, 6 * HOUR)) {
      notify("major", {
        title: "Account over the suspension threshold",
        accountId: userId,
        fields: [["Account", f.email], ["Risk score", Math.round(score)], ["Reasons", summary(reasons)]],
        hint: "Automatic suspension is off: check the account in the admin panel and disable it if needed.",
      });
    }
    return;
  }
  const now = new Date().toISOString();
  await users.doc(userId).update({ disabled: true, disabledReason: "auto", disabledAt: now, sessionsValidFrom: Date.now(), updatedAt: FieldValue.serverTimestamp() });
  forgetAccountStatus(userId);
  forgetFacts(userId);
  recordEventFor("auto_suspended", { userId, email: f.email, ip: null, path: "detection" }, `score ${Math.round(score)}: ${summary(reasons)}`);
  logAccount(userId, "auto_suspended", null, `${Math.round(score)}: ${summary(reasons)}`);
  await recordAdminAction("system", "user.auto_suspend", userId, { score: Math.round(score), reasons: summary(reasons) });
  notify("major", {
    title: "Account suspended automatically",
    accountId: userId,
    fields: [["Account", f.email], ["Account id", userId], ["Risk score", Math.round(score)], ["Reasons", summary(reasons)]],
    hint: "Its sessions are ended. If it's a mistake, enable it again in the admin panel and mark it trusted.",
  });
}

// ---- Rules fed by other parts of the server ----

/** A security event for an account (security.service.ts). */
export function onEvent(type: SecurityEventType, userId: string | null, detail: string | null) {
  const points = EVENT_POINTS[type];
  if (userId && points) void addRisk(userId, type, points, detail).catch((err) => console.error("Risk scoring failed:", err));
}

/** Every answer "not found" to a signed-in account: many in a row means guessing ids. */
export function onNotFound(req: Request) {
  const userId = req.user?.userId;
  if (!userId) return;
  if (hit(`404|${userId}`, 10 * MINUTE) === 40) {
    recordEventFor("probing", who(req), `40 "not found" answers in 10 minutes, last ${req.method} ${req.originalUrl.split("?")[0]}`);
    void addRisk(userId, "probing", 25, req.originalUrl.split("?")[0]).catch(() => undefined);
  }
}

function who(req: Request) {
  return {
    userId: req.user?.userId ?? null,
    email: req.user?.email ?? null,
    ip: req.ip ?? null,
    path: `${req.method} ${req.originalUrl.split("?")[0]}`.slice(0, 200),
  };
}

// ---- Tracking requests, devices and addresses ----

/** On every signed-in request (middleware/auth.ts). Never throws, never waits. */
export function trackRequest(req: Request, userId: string, email: string) {
  void track(req, userId, email).catch((err) => console.error("Tracking failed:", err));
}

async function track(req: Request, userId: string, email: string) {
  const c = clientInfo(req);
  // A script: hundreds of requests a minute (the app makes a few).
  if (hit(`rpm|${userId}`, MINUTE) === 240) {
    recordEventFor("high_request_rate", { userId, email, ip: c.ip, path: who(req).path }, "240 requests in a minute");
    void addRisk(userId, "high_request_rate", 20, describeAgent(c.userAgent));
  }
  if (/Script/.test(describeAgent(c.userAgent)) && onceEvery(`script|${userId}`, HOUR)) {
    recordEventFor("script_client", { userId, email, ip: c.ip, path: who(req).path }, c.userAgent);
    void addRisk(userId, "script_client", 15, c.userAgent);
  }
  // Many addresses in an hour: a shared or stolen session, or a proxy.
  if (c.ip && distinct(`ips|${userId}`, c.ip, HOUR) === 6) {
    recordEventFor("many_ips", { userId, email, ip: c.ip, path: who(req).path }, "6 addresses in an hour");
    void addRisk(userId, "many_ips", 15, null);
  }
  const dKey = deviceKey(c);
  if (!onceEvery(`track|${userId}|${dKey}|${c.ip}`, 10 * MINUTE)) return;
  await saveSighting(userId, email, c, dKey, req);
}

async function saveSighting(userId: string, email: string, c: ClientInfo, dKey: string, req: Request | null) {
  const now = new Date().toISOString();
  const dRef = devices.doc(`${userId}_${dKey}`);
  const known = (await dRef.get()).exists;
  await dRef.set(
    {
      userId,
      email,
      deviceKey: dKey,
      deviceId: c.deviceId,
      userAgent: c.userAgent,
      device: describeAgent(c.userAgent),
      timeZone: c.timeZone,
      screen: c.screen,
      language: c.language,
      lastSeen: now,
      lastIp: c.ip,
      seen: FieldValue.increment(1),
      ...(known ? {} : { firstSeen: now }),
    },
    { merge: true }
  );
  if (c.ip) {
    const iRef = ips.doc(`${userId}_${hash(c.ip)}`);
    const ipKnown = (await iRef.get()).exists;
    await iRef.set({ userId, email, ip: c.ip, lastSeen: now, seen: FieldValue.increment(1), lastDevice: describeAgent(c.userAgent), ...(ipKnown ? {} : { firstSeen: now }) }, { merge: true });
  }
  if (!known) await onNewDevice(userId, email, c, req);
}

async function onNewDevice(userId: string, email: string, c: ClientInfo, req: Request | null) {
  const f = await facts(userId);
  logAccount(userId, "new_device", req, `${describeAgent(c.userAgent)}${c.timeZone ? `, ${c.timeZone}` : ""}`);
  const path = req ? who(req).path : "sign-in";
  const mine = await devices.where("userId", "==", userId).limit(60).get();
  const recent = mine.docs.filter((d) => Date.now() - Date.parse(d.data().firstSeen ?? d.data().lastSeen ?? 0) < DAY).length;
  // The superadmin's account on a device it hasn't used: always worth knowing at once.
  if (f?.superadmin && mine.size > 1) {
    recordEventFor("new_admin_device", { userId, email, ip: c.ip, path }, describeAgent(c.userAgent));
    notify("major", {
      title: "New device on the superadmin account",
      accountId: userId,
      fields: [["Account", email], ["Device", describeAgent(c.userAgent)], ["Address", c.ip], ["Time zone", c.timeZone]],
      hint: "If this wasn't you: change the password now (it ends every other session).",
    });
  }
  if (recent === 5) {
    recordEventFor("many_devices", { userId, email, ip: c.ip, path }, "5 new devices in a day");
    void addRisk(userId, "many_devices", 25, null);
    notify("major", {
      title: "Many devices on one account",
      accountId: userId,
      fields: [["Account", email], ["New devices today", recent], ["Latest", `${describeAgent(c.userAgent)}, ${c.ip ?? "?"}`]],
      hint: "A shared or stolen account. Check its devices in the admin panel.",
    });
  }
  // One device, several accounts.
  if (c.deviceId) {
    const same = await devices.where("deviceId", "==", c.deviceId).limit(30).get();
    const accounts = new Set(same.docs.map((d) => d.data().userId as string));
    accounts.add(userId);
    if (accounts.size >= 3 && onceEvery(`shared-device|${c.deviceId}|${accounts.size}`, DAY)) {
      const emails = [...new Set(same.docs.map((d) => d.data().email as string))].join(", ");
      recordEventFor("shared_device", { userId, email, ip: c.ip, path }, `${accounts.size} accounts: ${emails}`);
      notify("major", {
        title: "Several accounts on one device",
        fields: [["Accounts", accounts.size], ["Emails", emails], ["Device", describeAgent(c.userAgent)]],
        hint: "Could be siblings sharing a computer, or one person making accounts. Check them in the admin panel.",
      });
      if (f && Date.now() - f.createdMs < 7 * DAY) void addRisk(userId, "shared_device", 15, `${accounts.size} accounts`);
    }
  }
}

// ---- Sign-up and sign-in ----

export async function onSignUp(req: Request, userId: string, email: string) {
  const c = clientInfo(req);
  await users.doc(userId).set({ signup: { at: new Date().toISOString(), ip: c.ip, userAgent: c.userAgent, deviceId: c.deviceId, timeZone: c.timeZone, country: countryOf(req) } }, { merge: true });
  await saveSighting(userId, email, c, deviceKey(c), req);
  const byIp = c.ip ? hit(`signup-ip|${c.ip}`, DAY) : 0;
  const byDevice = c.deviceId ? hit(`signup-device|${c.deviceId}`, DAY) : 0;
  if (byDevice >= 3) {
    recordEventFor("signup_burst", { userId, email, ip: c.ip, path: "POST /api/auth/register" }, `${byDevice} sign-ups from one device today`);
    void addRisk(userId, "signup_burst", 40, `${byDevice} from one device`);
    if (onceEvery(`signup-device-alert|${c.deviceId}`, 6 * HOUR)) {
      notify("major", { accountId: userId, title: "Several sign-ups from one device", fields: [["Sign-ups today", byDevice], ["Latest", email], ["Address", c.ip]], hint: "Someone may be making accounts in bulk. Revoke the referral code if so." });
    }
  } else if (byIp >= 4 && onceEvery(`signup-ip-alert|${c.ip}`, 6 * HOUR)) {
    recordEventFor("signup_burst", { userId, email, ip: c.ip, path: "POST /api/auth/register" }, `${byIp} sign-ups from one address today`);
    notify("minor", { title: "Several sign-ups from one address", fields: [["Sign-ups today", byIp], ["Latest", email], ["Address", c.ip]], hint: "Normal for a school network; worth a look otherwise." });
  }
}

export async function onSignIn(req: Request, userId: string, email: string) {
  const c = clientInfo(req);
  await users.doc(userId).set({ lastLogin: { at: new Date().toISOString(), ip: c.ip, userAgent: c.userAgent, deviceId: c.deviceId } }, { merge: true });
  const dKey = deviceKey(c);
  onceEvery(`track|${userId}|${dKey}|${c.ip}`, 0);
  await saveSighting(userId, email, c, dKey, req);
}

/** A wrong password (or unknown email). The account is the victim here: alerts, no points. */
export function onSignInFailed(req: Request, email: string) {
  const ip = req.ip ?? "?";
  const perAccount = hit(`fail|${email}`, 15 * MINUTE);
  const emailsFromIp = distinct(`fail-ip|${ip}`, email, HOUR);
  if (perAccount >= 8 && onceEvery(`fail-alert|${email}`, HOUR)) {
    recordEventFor("login_attack", { userId: null, email, ip, path: "POST /api/auth/login" }, `${perAccount} failed sign-ins in 15 minutes`);
    notify("major", { title: "Repeated failed sign-ins on one account", fields: [["Account", email], ["Failures (15 min)", perAccount], ["Last address", ip]], hint: "Someone may be guessing the password. Sign-ins from that address are already slowed down." });
  }
  if (emailsFromIp >= 10 && onceEvery(`stuffing-alert|${ip}`, HOUR)) {
    recordEventFor("credential_stuffing", { userId: null, email, ip, path: "POST /api/auth/login" }, `${emailsFromIp} accounts tried from one address in an hour`);
    notify("major", { title: "One address trying many accounts", fields: [["Address", ip], ["Accounts tried (1 h)", emailsFromIp], ["Latest", email]], hint: "Credential stuffing. Consider turning sign-ups off and checking the accounts it reached." });
  }
}

// ---- The admin's view ----

export async function topRisks(limit = 25) {
  const snap = await scores.orderBy("score", "desc").limit(100).get();
  return snap.docs
    .map((d) => {
      const x = d.data();
      return { userId: d.id, email: (x.email as string) ?? null, score: Math.round(decayed(Number(x.score ?? 0), x.updatedAt)), peak: Math.round(Number(x.peak ?? 0)), updatedAt: x.updatedAt as string, reasons: summary((x.reasons ?? []) as RiskReason[]) };
    })
    .filter((r) => r.score >= 5)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

export async function accountRisk(userId: string) {
  const d = (await scores.doc(userId).get()).data();
  return {
    score: Math.round(decayed(Number(d?.score ?? 0), d?.updatedAt)),
    peak: Math.round(Number(d?.peak ?? 0)),
    updatedAt: (d?.updatedAt as string | undefined) ?? null,
    reasons: ((d?.reasons ?? []) as RiskReason[]).slice(0, 40),
  };
}

export async function resetRisk(actorId: string, userId: string) {
  await scores.doc(userId).delete();
  await recordAdminAction(actorId, "user.reset_risk", userId);
}

export async function accountDevices(userId: string) {
  const [d, i] = await Promise.all([devices.where("userId", "==", userId).limit(100).get(), ips.where("userId", "==", userId).limit(200).get()]);
  const byLast = (a: { lastSeen: string }, b: { lastSeen: string }) => String(b.lastSeen).localeCompare(String(a.lastSeen));
  return {
    devices: d.docs.map((x) => ({ key: x.data().deviceKey as string, ...(x.data() as { deviceId: string | null; device: string; userAgent: string | null; timeZone: string | null; screen: string | null; language: string | null; firstSeen: string; lastSeen: string; lastIp: string | null; seen: number }) })).sort(byLast),
    ips: i.docs.map((x) => x.data() as { ip: string; firstSeen: string; lastSeen: string; seen: number; lastDevice: string }).sort(byLast),
  };
}

/**
 * Accounts linked to this one: the same device or the same address. (Not the referral code or class
 * link: a whole class signs up through the same one.)
 */
export async function relatedAccounts(userId: string, own: { deviceIds: string[]; ips: string[] }) {
  const found = new Map<string, { userId: string; email: string; links: Set<string> }>();
  const add = (id: string, email: string, link: string) => {
    if (id === userId) return;
    const e = found.get(id) ?? { userId: id, email, links: new Set<string>() };
    e.links.add(link);
    found.set(id, e);
  };
  const queries: Promise<void>[] = [];
  for (const deviceId of own.deviceIds.slice(0, 10)) {
    queries.push(devices.where("deviceId", "==", deviceId).limit(30).get().then((s) => s.docs.forEach((d) => add(d.data().userId, d.data().email, "device"))));
  }
  for (const ip of own.ips.slice(0, 15)) {
    queries.push(ips.where("ip", "==", ip).limit(30).get().then((s) => s.docs.forEach((d) => add(d.data().userId, d.data().email, `ip:${ip}`))));
  }
  await Promise.all(queries);
  // Links: "device", "ip:<address>".
  const strength = (links: Set<string>) => (links.has("device") ? 0 : 1);
  return [...found.values()]
    .map((e) => ({ userId: e.userId, email: e.email, links: [...e.links] }))
    .sort((a, b) => strength(new Set(a.links)) - strength(new Set(b.links)) || b.links.length - a.links.length)
    .slice(0, 50);
}

/** Devices and addresses not seen for 90 days (from the scheduler). */
export async function pruneTracking() {
  const before = new Date(Date.now() - 90 * DAY).toISOString();
  for (const col of [devices, ips]) {
    const snap = await col.where("lastSeen", "<", before).limit(400).get();
    if (snap.empty) continue;
    const batch = db.batch();
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  }
}
