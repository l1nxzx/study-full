import { randomBytes } from "node:crypto";
import type { Request } from "express";
import { db } from "../config/firebase";
import { AppError } from "../utils/AppError";
import { requestLanguage } from "../i18n/errors";
import type { SupportRequestInput, SupportUpdateInput } from "../models/support.model";
import { recordAdminAction } from "./adminAudit.service";
import { describeAgent } from "./detection.service";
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
  const ua = req.headers["user-agent"];
  await requests.doc().set({
    reference: ref,
    userId: req.user?.userId ?? null,
    accountId: account?.id ?? null,
    category: input.category,
    replyEmail: input.replyEmail,
    message: input.message,
    recovery: input.recovery ?? null,
    language: requestLanguage(req),
    ip: req.ip ?? null,
    userAgent: (Array.isArray(ua) ? ua[0] : ua)?.slice(0, 300) ?? null,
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

type Verdict = "match" | "differs" | "unknown";

function regionName(code: string): string {
  try {
    return new Intl.DisplayNames(["en"], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}

export async function getRequest(id: string) {
  const doc = await requests.doc(id).get();
  if (!doc.exists) throw AppError.notFound("support request");
  const d = doc.data()!;
  const recovery = (d.recovery ?? null) as { accountEmail: string; device: string; country: string; signupMonth: number; signupYear: number } | null;

  // What Study recorded when the account was made, next to what the person said.
  let verification: null | {
    accountFound: boolean;
    accountId: string | null;
    signedUpAt: string | null;
    signedUpFrom: { device: string | null; timeZone: string | null; ip: string | null; country: string | null; countryName: string | null } | null;
    claimed: { device: string; country: string; countryName: string; month: number; year: number };
    monthAndYear: Verdict;
    country: Verdict;
  } = null;
  if (recovery) {
    const account = await accountByEmail(recovery.accountEmail);
    const created = account?.data.createdAt?.toDate?.() as Date | undefined;
    const signup = account?.data.signup as { at?: string; ip?: string | null; userAgent?: string | null; timeZone?: string | null; country?: string | null } | undefined;
    // Compared in UTC; a sign-up in the last hours of a month can fall on either side of it.
    const monthAndYear: Verdict = !created ? "unknown" : created.getUTCFullYear() === recovery.signupYear && created.getUTCMonth() + 1 === recovery.signupMonth ? "match" : "differs";
    const country: Verdict = !signup?.country ? "unknown" : signup.country.toUpperCase() === recovery.country ? "match" : "differs";
    verification = {
      accountFound: Boolean(account),
      accountId: account?.id ?? null,
      signedUpAt: created ? created.toISOString() : null,
      signedUpFrom: signup ? { device: signup.userAgent ? describeAgent(signup.userAgent) : null, timeZone: signup.timeZone ?? null, ip: signup.ip ?? null, country: signup.country ?? null, countryName: signup.country ? regionName(signup.country.toUpperCase()) : null } : null,
      claimed: { device: recovery.device, country: recovery.country, countryName: regionName(recovery.country), month: recovery.signupMonth, year: recovery.signupYear },
      monthAndYear,
      country,
    };
  }
  return {
    ...row(doc),
    language: (d.language ?? "en") as string,
    note: (d.note ?? null) as string | null,
    ip: (d.ip ?? null) as string | null,
    device: d.userAgent ? describeAgent(d.userAgent as string) : null,
    recovery,
    verification,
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
