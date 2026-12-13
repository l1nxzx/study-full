import { randomBytes } from "node:crypto";
import type { Request } from "express";
import { db } from "../config/firebase";
import { AppError } from "../utils/AppError";
import { requestLanguage } from "../i18n/errors";
import type { SupportRequestInput, SupportUpdateInput } from "../models/support.model";
import { recordAdminAction } from "./adminAudit.service";
import { clientInfo, countryOf, describeAgent } from "./detection.service";
import { notify } from "./notify.service";

// The support form (frontend/src/pages/SupportPage.tsx), open to people who are not signed in.
// A request is saved to supportRequests and the superadmin is alerted; the answer is written by
// hand to the email address given (there is no outgoing mail). Kept 12 months after it was closed
// (pruned by the scheduler), and deleted with the account when it was sent while signed in.
//
// Account recovery asks what the person remembers of signing up (the email, the device, the
// country, the month and year). Nothing is decided here: the superadmin compares it with what was
// recorded at sign-up (verification below), and the person is told nothing about whether it fits.

const requests = db.collection("supportRequests");
const users = db.collection("users");
const devices = db.collection("accountDevices");
const ips = db.collection("accountIps");
const DAY_MS = 24 * 60 * 60 * 1000;

// No 0, 1, I or O: a code read out or typed from a screenshot.
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function reference(): string {
  const bytes = randomBytes(8);
  let out = "";
  for (const b of bytes) out += ALPHABET[b % ALPHABET.length];
  return `${out.slice(0, 4)}-${out.slice(4)}`;
}

async function accountByEmail(email: string): Promise<{ id: string; data: FirebaseFirestore.DocumentData } | null> {
  const snap = await users.where("email", "==", email).limit(1).get();
  const doc = snap.docs[0];
  return doc ? { id: doc.id, data: doc.data() } : null;
}

export async function createRequest(req: Request, input: SupportRequestInput): Promise<{ reference: string }> {
  // A script filled the hidden field: look successful, save nothing.
  if (input.website) return { reference: reference() };

  const ref = reference();
  // Which account it is about, for the superadmin's link: the one named, or the one with the reply address.
  const account = await accountByEmail(input.recovery?.accountEmail ?? input.replyEmail);
  // Where the request came from, for the superadmin to compare with what sign-up recorded.
  const c = clientInfo(req);
  await requests.doc().set({
    reference: ref,
    userId: req.user?.userId ?? null,
    accountId: account?.id ?? null,
    category: input.category,
    replyEmail: input.replyEmail,
    message: input.message,
    recovery: input.recovery ?? null,
    language: requestLanguage(req),
    client: { ip: c.ip, country: countryOf(req), userAgent: c.userAgent, deviceId: c.deviceId, timeZone: c.timeZone, screen: c.screen, language: c.language },
    status: "new",
    note: null,
    createdAt: new Date().toISOString(),
    updatedAt: null,
  });
  notify("minor", {
    title: "New support request",
    accountId: account?.id ?? null,
    tab: "support",
    fields: [
      ["Category", input.category],
      ["Reference", ref],
      ["Reply to", input.replyEmail],
      ["Signed in", req.user ? "yes" : "no"],
    ],
    hint: "Open the Support tab in the admin panel, then answer by email.",
  });
  return { reference: ref };
}

// ---- The superadmin's view ----

interface RequestRow {
  id: string;
  reference: string;
  category: string;
  status: string;
  replyEmail: string;
  message: string;
  accountId: string | null;
  signedIn: boolean;
  createdAt: string;
  updatedAt: string | null;
}

function row(d: FirebaseFirestore.QueryDocumentSnapshot | FirebaseFirestore.DocumentSnapshot): RequestRow {
  const x = d.data()!;
  return {
    id: d.id,
    reference: x.reference as string,
    category: x.category as string,
    status: x.status as string,
    replyEmail: x.replyEmail as string,
    message: x.message as string,
    accountId: (x.accountId ?? null) as string | null,
    signedIn: Boolean(x.userId),
    createdAt: x.createdAt as string,
    updatedAt: (x.updatedAt ?? null) as string | null,
  };
}

/** Newest first. Filtered here, so no composite index is needed. */
export async function listRequests() {
  const snap = await requests.orderBy("createdAt", "desc").limit(300).get();
  const all = snap.docs.map(row);
  return { requests: all, open: all.filter((r) => r.status === "new").length };
}

/** How many are waiting for an answer, for the badge on the tab. */
export async function countNew(): Promise<number> {
  const snap = await requests.where("status", "==", "new").count().get();
  return snap.data().count;
}

/** "seen": not the sign-up's, but used with this account before. */
type Verdict = "match" | "seen" | "differs" | "unknown";

function regionName(code: string): string {
  try {
    return new Intl.DisplayNames(["en"], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}

interface Where {
  device: string | null;
  ip: string | null;
  country: string | null;
  countryName: string | null;
  timeZone: string | null;
}

const same = (a: string | null | undefined, b: string | null | undefined): Verdict => (!a || !b ? "unknown" : a === b ? "match" : "differs");

export async function getRequest(id: string) {
  const doc = await requests.doc(id).get();
  if (!doc.exists) throw AppError.notFound("support request");
  const d = doc.data()!;
  const recovery = (d.recovery ?? null) as { accountEmail: string; device: string; country: string; signupMonth: number; signupYear: number } | null;
  // Older requests kept only the address and the browser.
  const client = (d.client ?? { ip: d.ip ?? null, userAgent: d.userAgent ?? null }) as { ip?: string | null; country?: string | null; userAgent?: string | null; deviceId?: string | null; timeZone?: string | null; screen?: string | null; language?: string | null };

  const sentFrom: Where & { screen: string | null; language: string | null } = {
    device: client.userAgent ? describeAgent(client.userAgent) : null,
    ip: client.ip ?? null,
    country: client.country ?? null,
    countryName: client.country ? regionName(client.country) : null,
    timeZone: client.timeZone ?? null,
    screen: client.screen ?? null,
    language: client.language ?? null,
  };

  // The account the request is about: the one the person named, else the one with the reply email.
  const account = await accountByEmail(recovery?.accountEmail ?? (d.replyEmail as string));
  let atSignup: Where | null = null;
  let signedUpAt: string | null = null;
  let checks: null | { ip: Verdict; country: Verdict; device: Verdict; browser: Verdict; timeZone: Verdict } = null;
  if (account) {
    const created = account.data.createdAt?.toDate?.() as Date | undefined;
    signedUpAt = created ? created.toISOString() : null;
    const signup = account.data.signup as { ip?: string | null; userAgent?: string | null; deviceId?: string | null; timeZone?: string | null; country?: string | null } | undefined;
    if (signup) {
      atSignup = {
        device: signup.userAgent ? describeAgent(signup.userAgent) : null,
        ip: signup.ip ?? null,
        country: signup.country ?? null,
        countryName: signup.country ? regionName(signup.country.toUpperCase()) : null,
        timeZone: signup.timeZone ?? null,
      };
    }
    // Every device and address seen on the account (collected by the detection rules, kept 90 days).
    const [seenDevices, seenIps] = await Promise.all([devices.where("userId", "==", account.id).get(), ips.where("userId", "==", account.id).get()]);
    const knownDevice = (x: string | null | undefined) => Boolean(x) && seenDevices.docs.some((v) => v.data().deviceId === x);
    const knownIp = (x: string | null | undefined) => Boolean(x) && seenIps.docs.some((v) => v.data().ip === x);
    const device: Verdict = !client.deviceId ? "unknown" : client.deviceId === signup?.deviceId ? "match" : knownDevice(client.deviceId) ? "seen" : "differs";
    const ip: Verdict = !client.ip ? "unknown" : client.ip === signup?.ip ? "match" : knownIp(client.ip) ? "seen" : atSignup || seenIps.size ? "differs" : "unknown";
    checks = {
      ip,
      country: same(sentFrom.country, atSignup?.country?.toUpperCase()),
      device,
      browser: same(sentFrom.device, atSignup?.device),
      timeZone: same(sentFrom.timeZone, atSignup?.timeZone),
    };
  }

  // What the person said about signing up, against what is recorded.
  const claimed = recovery
    ? {
        device: recovery.device,
        country: recovery.country,
        countryName: regionName(recovery.country),
        month: recovery.signupMonth,
        year: recovery.signupYear,
        // Compared in UTC; a sign-up in the last hours of a month can fall on either side of it.
        monthAndYear: (!signedUpAt ? "unknown" : new Date(signedUpAt).getUTCFullYear() === recovery.signupYear && new Date(signedUpAt).getUTCMonth() + 1 === recovery.signupMonth ? "match" : "differs") as Verdict,
        countryCheck: same(recovery.country, atSignup?.country?.toUpperCase()),
      }
    : null;

  return {
    ...row(doc),
    language: (d.language ?? "en") as string,
    note: (d.note ?? null) as string | null,
    recovery,
    account: account ? { id: account.id, email: account.data.email as string, signedUpAt } : null,
    atSignup,
    sentFrom,
    checks,
    claimed,
  };
}

export async function updateRequest(adminId: string, id: string, input: SupportUpdateInput) {
  const ref = requests.doc(id);
  const doc = await ref.get();
  if (!doc.exists) throw AppError.notFound("support request");
  const patch: Record<string, unknown> = { status: input.status, updatedAt: new Date().toISOString() };
  if (input.note !== undefined) patch.note = input.note || null;
  await ref.update(patch);
  await recordAdminAction(adminId, "support.update", doc.data()!.reference as string, { status: input.status });
  return getRequest(id);
}

/** Closed more than a year ago (from the scheduler). Open ones are never removed here. */
export async function pruneSupportRequests() {
  const before = new Date(Date.now() - 365 * DAY_MS).toISOString();
  const snap = await requests.where("updatedAt", "<", before).limit(400).get();
  const old = snap.docs.filter((d) => d.data().status === "closed");
  if (!old.length) return;
  const batch = db.batch();
  old.forEach((d) => batch.delete(d.ref));
  await batch.commit();
}
