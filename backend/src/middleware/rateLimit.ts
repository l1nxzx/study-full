import type { Request } from "express";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import { verifyToken } from "../utils/jwt";

// Many students can share one address (a school's Wi-Fi), so limits are counted per account where
// there is one, and per address only for requests without a session. AI requests have their own,
// much stricter allowance per account (middleware/aiLimit.ts).

function ipKey(req: Request): string {
  return `ip:${ipKeyGenerator(req.ip ?? "")}`;
}

// The account in a valid token (only its signature is checked here; requireAuth does the rest).
function accountKey(req: Request): string {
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

// General API traffic: generous per account (live saving and study-time updates are frequent).
export const apiRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: (req: Request) => (accountKey(req).startsWith("user:") ? 900 : 300),
  keyGenerator: accountKey,
  standardHeaders: true,
  legacyHeaders: false,
});

// Login/register: slow down password guessing for one email, from any address...
export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  keyGenerator: (req: Request) => `email:${String(req.body?.email ?? "").trim().toLowerCase()}|${ipKey(req)}`,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: { code: "AUTH_RATE_LIMITED", message: "Too many attempts, please try again later." } },
});

// ...and from one address overall, loose enough for a classroom signing in together.
export const authIpRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 100,
  keyGenerator: ipKey,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: { code: "AUTH_RATE_LIMITED", message: "Too many attempts, please try again later." } },
});
