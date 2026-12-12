import type { NextFunction, Request, Response } from "express";
import rateLimit from "express-rate-limit";
import { translateMessage } from "../i18n/errors";
import { accountKey, recordingHandler } from "./rateLimit";
import { unlessSwitchedOff } from "../services/security.service";

// Before an upload is read into memory (middleware/upload.ts holds each file in memory while it
// is processed): at most UPLOADS_PER_HOUR per account, and only MAX_AT_ONCE being received and
// processed at a time on the whole server, so a burst of large files can't use up its memory.
// Totals per account and per note are checked in attachments.service.ts.

const UPLOADS_PER_HOUR = 30;
const MAX_AT_ONCE = 2;

export const uploadRateLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: UPLOADS_PER_HOUR,
  keyGenerator: accountKey,
  standardHeaders: true,
  legacyHeaders: false,
  message: (req: Request) => ({ error: { code: "UPLOAD_RATE_LIMITED", message: translateMessage("Too many uploads. Try again in an hour.", req) } }),
  handler: recordingHandler("upload_rate_limited"),
});

let inFlight = 0;

export function uploadSlot(req: Request, res: Response, next: NextFunction) {
  if (inFlight >= MAX_AT_ONCE) {
    res.status(503).json({ error: { code: "UPLOADS_BUSY", message: translateMessage("Too many uploads right now. Try again in a moment.", req) } });
    return;
  }
  inFlight++;
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    inFlight--;
  };
  res.on("finish", release);
  res.on("close", release);
  next();
}

/** Both, in order: the account's allowance, then a free slot. */
export const uploadGuard = [unlessSwitchedOff("uploads"), uploadRateLimiter, uploadSlot];
