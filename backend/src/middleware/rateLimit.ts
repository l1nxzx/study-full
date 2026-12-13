import type { NextFunction, Request, Response } from "express";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import { verifyToken } from "../utils/jwt";
import { translateMessage } from "../i18n/errors";
import { recordEvent, type SecurityEventType } from "../services/security.service";

// Many students can share one address (a school's Wi-Fi), so limits are counted per account where
// there is one, and per address only for requests without a session. AI requests have their own,
// much stricter allowance per account (middleware/aiLimit.ts).

function ipKey(req: Request): string {
  return `ip:${ipKeyGenerator(req.ip ?? "")}`;
}

// The account in a valid token (only its signature is checked here; requireAuth does the rest).
export function accountKey(req: Request): string {
  const header = req.headers.authorization;
  if (header?.startsWith("Bearer ")) {
    try {
      return `user:${verifyToken(header.slice("Bearer ".length)).userId}`;
    } catch {
      // fall through to the address
    }
  }
  return ipKey(req);
}

/** Sends the limit's message, and notes it for the superadmin (services/security.service.ts). */
export function recordingHandler(type: SecurityEventType) {
  return async (req: Request, res: Response, _next: NextFunction, options: { statusCode: number; message: unknown }) => {
    recordEvent(type, req);
    const message = typeof options.message === "function" ? await options.message(req, res) : options.message;
    res.status(options.statusCode).send(message);
  };
}

// General API traffic: generous per account (live saving and study-time updates are frequent).
export const apiRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: (req: Request) => (accountKey(req).startsWith("user:") ? 900 : 300),
  keyGenerator: accountKey,
  standardHeaders: true,
  legacyHeaders: false,
  // The library's default text, sent the same way (plain text), in the request's language.
  message: (req: Request) => translateMessage("Too many requests, please try again later.", req),
  handler: recordingHandler("rate_limited"),
});

// Read per request, so it follows the request's language.
function authRateLimitedMessage(req: Request) {
  return { error: { code: "AUTH_RATE_LIMITED", message: translateMessage("Too many attempts, please try again later.", req) } };
}

// Login/register: slow down password guessing for one email, from any address...
export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  keyGenerator: (req: Request) => `email:${String(req.body?.email ?? "").trim().toLowerCase()}|${ipKey(req)}`,
  standardHeaders: true,
  legacyHeaders: false,
  message: authRateLimitedMessage,
  handler: recordingHandler("login_rate_limited"),
});

// ...and from one address overall, loose enough for a classroom signing in together.
export const authIpRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 100,
  keyGenerator: ipKey,
  standardHeaders: true,
  legacyHeaders: false,
  message: authRateLimitedMessage,
  handler: recordingHandler("login_rate_limited"),
});

// New notes: at most 60 an hour per account (a note can be 200,000 characters).
export const noteCreateRateLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 60,
  keyGenerator: accountKey,
  standardHeaders: true,
  legacyHeaders: false,
  message: (req: Request) => ({ error: { code: "NOTE_RATE_LIMITED", message: translateMessage("Too many new notes. Try again in an hour.", req) } }),
  handler: recordingHandler("note_rate_limited"),
});

// The support form is open to anyone: a few requests an hour from one address, and a few a day
// for one reply email, so it can't be used to fill the inbox or to pester one person.
export const supportIpRateLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 6,
  keyGenerator: ipKey,
  standardHeaders: true,
  legacyHeaders: false,
  message: authRateLimitedMessage,
  handler: recordingHandler("rate_limited"),
});

export const supportEmailRateLimiter = rateLimit({
  windowMs: 24 * 60 * 60 * 1000,
  limit: 3,
  keyGenerator: (req: Request) => `support-email:${String(req.body?.replyEmail ?? "").trim().toLowerCase()}`,
  standardHeaders: true,
  legacyHeaders: false,
  message: authRateLimitedMessage,
  handler: recordingHandler("rate_limited"),
});
