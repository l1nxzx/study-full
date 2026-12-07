import { NextFunction, Request, Response } from "express";
import { db } from "../config/firebase";
import { AppError } from "../utils/AppError";
import { accountStatus } from "../utils/accountStatus";

// AI is paid per use, so every AI request is counted against the signed-in account, on the server:
// - a short-term limit (requests in the last 10 minutes), kept in memory, against bursts;
// - a daily allowance, kept in Firestore (`aiUsage/<userId>_<day>`), so restarts, other devices and
//   other IP addresses don't reset it. The day is the school's (Europe/Bratislava).
// The superadmin (role "superadmin" on the user document, read from the database, never from the
// token) gets far higher limits. Heavier requests cost more units: writing a test costs 5, grading 3.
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

export function aiLimit(units = 1) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      const userId = req.user?.userId;
      if (!userId) return next(AppError.unauthorized());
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

// What the account has left, for the app to show. Read-only: it never counts as a use.
export async function aiUsageFor(userId: string) {
  const status = await accountStatus(userId);
  const limits = status?.superadmin ? AI_LIMITS.superadmin : AI_LIMITS.user;
  const doc = await usage.doc(`${userId}_${schoolDay()}`).get();
  const usedToday = Number(doc.data()?.units ?? 0);
  const now = Date.now();
  const usedRecently = (recent.get(userId) ?? []).filter(([at]) => now - at < BURST_WINDOW_MS).reduce((sum, [, u]) => sum + u, 0);
  return {
    perDay: limits.perDayUnits,
    usedToday,
    remainingToday: Math.max(0, limits.perDayUnits - usedToday),
    burst: limits.burstUnits,
    remainingNow: Math.max(0, limits.burstUnits - usedRecently),
    costs: { test: 5, grading: 3, rewrite: 2, other: 1 },
  };
}
