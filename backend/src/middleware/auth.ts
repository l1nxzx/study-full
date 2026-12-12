import { NextFunction, Request, Response } from "express";
import { AppError } from "../utils/AppError";
import { accountStatus } from "../utils/accountStatus";
import { verifyToken } from "../utils/jwt";
import type { AuthPayload } from "../types";
import { trackRequest } from "../services/detection.service";

export function disabledError(reason: string | null) {
  return reason === "auto"
    ? new AppError(403, "ACCOUNT_DISABLED", "This account was suspended because of unusual activity. If this is a mistake, write to the operator (see the Privacy policy).")
    : new AppError(403, "ACCOUNT_DISABLED", "This account has been disabled.");
}

// Every request must come from a token for an account that exists, is not disabled, and whose
// sessions haven't been ended since the token was issued. Returns the reason when it isn't.
async function authenticate(req: Request): Promise<AuthPayload | AppError> {
  const header = req.headers.authorization;

  if (!header || !header.startsWith("Bearer ")) {
    return AppError.unauthorized();
  }

  const token = header.slice("Bearer ".length);

  let payload;
  try {
    payload = verifyToken(token);
  } catch {
    return AppError.unauthorized("Invalid or expired session");
  }

  const status = await accountStatus(payload.userId);
  if (!status) return AppError.unauthorized("Account not found");
  if (status.disabled) return disabledError(status.disabledReason);
  if (status.pendingDeletion) return new AppError(401, "ACCOUNT_PENDING_DELETION", "This account is scheduled for deletion. Sign in to restore it.");
  // Tokens issued at or before the cut-off are ended (tokens without the exact time use the second).
  const issuedAt = payload.issuedMs ?? Number((payload as { iat?: number }).iat ?? 0) * 1000;
  if (issuedAt <= status.sessionsValidFrom) {
    return new AppError(401, "SESSION_ENDED", "Your session has ended. Please sign in again.");
  }
  return payload;
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    const result = await authenticate(req);
    if (result instanceof AppError) return next(result);
    req.user = result;
    // Device and address, and the detection rules (services/detection.service.ts); never waits.
    trackRequest(req, result.userId, result.email);
    next();
  } catch (err) {
    next(err);
  }
}

// For pages anyone may open (a note shared by link): a valid session sets req.user, anything
// else (no token, an expired one) is treated as a visitor without an account.
export async function optionalAuth(req: Request, _res: Response, next: NextFunction) {
  if (!req.headers.authorization) return next();
  try {
    const result = await authenticate(req);
    if (!(result instanceof AppError)) req.user = result;
    next();
  } catch (err) {
    next(err);
  }
}
