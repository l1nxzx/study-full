import { NextFunction, Request, Response } from "express";
import { db } from "../config/firebase";
import { AppError } from "../utils/AppError";
import { switchesOff } from "../services/security.service";
import { accountStatus } from "../utils/accountStatus";
import { GRADING_CREDITS, TEST_CREDITS } from "../services/testPlan";

// AI is paid per use, so every AI request is counted against the signed-in account, on the server:
// - a short-term limit (requests in the last 10 minutes), kept in memory, against bursts;
// - a daily allowance, kept in Firestore (`aiUsage/<userId>_<day>`), so restarts, other devices and
//   other IP addresses don't reset it. The day is the school's (Europe/Bratislava).
// The superadmin (role "superadmin" on the user document, read from the database, never from the
// token) gets far higher limits. Heavier requests cost more units: writing a test costs 2 to 15 by its
// size and difficulty, grading 1 to 6 by the written answers (testPlan.ts works both out), a rewrite 2.
// A request whose cost works out to 0 (grading only multiple choice) is not counted at all.
//
// It must run after requireAuth. A request is counted when it is let through, before the AI is
// called, so failed or cached answers count too: the limit is on asking, which is what can be abused.

export const AI_LIMITS = {
  user: { burstUnits: 15, perDayUnits: 60 },
  superadmin: { burstUnits: 300, perDayUnits: 3000 },
} as const;

const BURST_WINDOW_MS = 10 * 60_000;
const usage = db.collection("aiUsage");

// Recent requests per user: [time, units]. Old ones are dropped as they are checked.
const recent = new Map<string, [number, number][]>();

function schoolDay(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Bratislava", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

function takeBurst(userId: string, units: number, limit: number): boolean {
  const now = Date.now();
  const list = (recent.get(userId) ?? []).filter(([at]) => now - at < BURST_WINDOW_MS);
  const used = list.reduce((sum, [, u]) => sum + u, 0);
  if (used + units > limit) {
    recent.set(userId, list);
    return false;
  }
  list.push([now, units]);
  recent.set(userId, list);
  // Keep the map small: forget users with nothing in the window.
  if (recent.size > 5000) for (const [id, l] of recent) if (!l.some(([at]) => now - at < BURST_WINDOW_MS)) recent.delete(id);
  return true;
}

function refundBurst(userId: string, units: number) {
  const list = recent.get(userId);
  if (list?.length) list.pop(); // the entry takeBurst just added
}

// Adds the units to today's count in one transaction, unless that would go over the allowance.
async function takeDaily(userId: string, units: number, limit: number): Promise<boolean> {
  const day = schoolDay();
  const ref = usage.doc(`${userId}_${day}`);
  return db.runTransaction(async (tx) => {
    const doc = await tx.get(ref);
    const used = Number(doc.data()?.units ?? 0);
    if (used + units > limit) return false;
    tx.set(ref, { userId, day, units: used + units, requests: Number(doc.data()?.requests ?? 0) + 1, updatedAt: new Date().toISOString() });
    return true;
  });
}

/** A fixed cost, or one worked out from the (already validated) request. */
type Units = number | ((req: Request, userId: string) => number | Promise<number>);

export function aiLimit(cost: Units = 1) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      const userId = req.user?.userId;
      if (!userId) return next(AppError.unauthorized());
      // The superadmin can turn AI off for everyone at once (services/security.service.ts).
      if ((await switchesOff()).ai) return next(new AppError(503, "SWITCHED_OFF", "This is turned off for a moment. Try again later."));
      const units = Math.max(0, Math.round(typeof cost === "function" ? await cost(req, userId) : cost));
      if (units === 0) return next();
      const status = await accountStatus(userId);
      if (!status) return next(AppError.unauthorized("Account not found"));
      const limits = status.superadmin ? AI_LIMITS.superadmin : AI_LIMITS.user;

      if (!takeBurst(userId, units, limits.burstUnits)) {
        return next(new AppError(429, "AI_RATE_LIMITED", "Too many AI requests in a short time. Wait a few minutes and try again."));
      }
      if (!(await takeDaily(userId, units, limits.perDayUnits))) {
        refundBurst(userId, units);
        return next(new AppError(429, "AI_DAILY_LIMIT", "You've used today's AI allowance. It resets at midnight."));
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}

const HISTORY_DAYS = 14;

// The day `n` days before the given school day (YYYY-MM-DD).
function dayBefore(day: string, n: number) {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}

// When the school day ends: the next midnight in Europe/Bratislava.
function nextSchoolMidnight(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Bratislava",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const elapsed = (get("hour") * 3600 + get("minute") * 60 + get("second")) * 1000 + now.getMilliseconds();
  return new Date(now.getTime() + 86_400_000 - elapsed);
}

// What the account has left, for the app to show. Read-only: it never counts as a use.
export async function aiUsageFor(userId: string) {
  const status = await accountStatus(userId);
  const limits = status?.superadmin ? AI_LIMITS.superadmin : AI_LIMITS.user;
  const today = schoolDay();
  const days = Array.from({ length: HISTORY_DAYS }, (_, i) => dayBefore(today, HISTORY_DAYS - 1 - i));
  // Documents are keyed by user and day, so the last two weeks are a direct read: no query, no index.
  const docs = await db.getAll(...days.map((day) => usage.doc(`${userId}_${day}`)));
  const history = docs.map((doc, i) => ({
    day: days[i],
    units: Number(doc.data()?.units ?? 0),
    requests: Number(doc.data()?.requests ?? 0),
  }));
  const usedToday = history[history.length - 1].units;

  const now = Date.now();
  const inWindow = (recent.get(userId) ?? []).filter(([at]) => now - at < BURST_WINDOW_MS);
  const usedRecently = inWindow.reduce((sum, [, u]) => sum + u, 0);
  const oldest = inWindow.length ? Math.min(...inWindow.map(([at]) => at)) : null;
  return {
    perDay: limits.perDayUnits,
    usedToday,
    remainingToday: Math.max(0, limits.perDayUnits - usedToday),
    requestsToday: history[history.length - 1].requests,
    resetsAt: nextSchoolMidnight().toISOString(),
    burst: limits.burstUnits,
    burstWindowMinutes: BURST_WINDOW_MS / 60_000,
    usedRecently,
    remainingNow: Math.max(0, limits.burstUnits - usedRecently),
    // When the oldest request in the window stops counting, freeing its credits; null when nothing is in it.
    burstFreesAt: oldest === null ? null : new Date(oldest + BURST_WINDOW_MS).toISOString(),
    history,
    costs: {
      test: { min: TEST_CREDITS.min, max: TEST_CREDITS.max },
      grading: { min: GRADING_CREDITS.min, max: GRADING_CREDITS.max },
      rewrite: 2,
      other: 1,
    },
  };
}
