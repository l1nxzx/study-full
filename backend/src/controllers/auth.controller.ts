import { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import { AppError } from "../utils/AppError";
import * as authService from "../services/auth.service";
import * as accountService from "../services/account.service";
import * as detection from "../services/detection.service";
import { logAccount } from "../services/accountLog.service";
import * as passwordReset from "../services/passwordReset.service";
import { resetPasswordSchema, changePasswordSchema, deleteAccountSchema, exportDataSchema, updateProfileSchema } from "../models/auth.model";

export const register = asyncHandler(async (req: Request, res: Response) => {
  const result = await authService.register(req.body);
  await detection.onSignUp(req, result.user.id, result.user.email).catch((err) => console.error("Sign-up tracking failed:", err));
  logAccount(result.user.id, "signed_up", req);
  res.status(201).json(result);
});

export const login = asyncHandler(async (req: Request, res: Response) => {
  let result: Awaited<ReturnType<typeof authService.login>>;
  try {
    result = await authService.login(req.body, (userId) => logAccount(userId, "sign_in_failed", req, null, 5 * 60_000));
  } catch (err) {
    if (err instanceof AppError && err.statusCode === 401) detection.onSignInFailed(req, String(req.body.email));
    throw err;
  }
  if ("token" in result && result.user) {
    await detection.onSignIn(req, result.user.id, result.user.email).catch((err) => console.error("Sign-in tracking failed:", err));
    logAccount(result.user.id, "signed_in", req);
  }
  res.json(result);
});

export const restore = asyncHandler(async (req: Request, res: Response) => {
  let result: Awaited<ReturnType<typeof authService.restore>>;
  try {
    result = await authService.restore(req.body);
  } catch (err) {
    if (err instanceof AppError && err.statusCode === 401) detection.onSignInFailed(req, String(req.body.email));
    throw err;
  }
  if ("token" in result && result.user) {
    await detection.onSignIn(req, result.user.id, result.user.email).catch(() => undefined);
    logAccount(result.user.id, "deletion_cancelled", req);
    logAccount(result.user.id, "signed_in", req);
  }
  res.json(result);
});

export const logout = asyncHandler(async (_req: Request, res: Response) => {
  // Stateless JWTs - logout is a client-side token discard. Endpoint kept for API symmetry.
  res.status(204).send();
});

export const me = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const user = await authService.getById(req.user.userId);
  res.json(user);
});

export const updateProfile = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const input = updateProfileSchema.parse(req.body);
  const user = await authService.updateProfile(req.user.userId, input);
  res.json(user);
});

export const changePassword = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const input = changePasswordSchema.parse(req.body);
  await authService.changePassword(req.user.userId, input.currentPassword, input.newPassword);
  logAccount(req.user.userId, "password_changed", req);
  res.status(204).send();
});

// A password reset link (made by the superadmin): open to anyone holding it.
export const inspectReset = asyncHandler(async (req: Request, res: Response) => {
  res.json(await passwordReset.inspectResetLink(String(req.params.token)));
});

export const resetPassword = asyncHandler(async (req: Request, res: Response) => {
  const input = resetPasswordSchema.parse(req.body);
  await passwordReset.useResetLink(input.token, input.password, req);
  res.status(204).send();
});

export const acceptTerms = asyncHandler(async (req: Request, res: Response) => {
  const user = await authService.acceptTerms(req.user!.userId);
  logAccount(req.user!.userId, "terms_accepted", req);
  res.json(user);
});

export const exportData = asyncHandler(async (req: Request, res: Response) => {
  const data = await accountService.exportData(req.user!.userId, exportDataSchema.parse(req.body).password);
  logAccount(req.user!.userId, "data_downloaded", req);
  res.setHeader("Content-Disposition", `attachment; filename="study-data-${new Date().toISOString().slice(0, 10)}.json"`);
  res.json(data);
});

export const deleteAccount = asyncHandler(async (req: Request, res: Response) => {
  const input = deleteAccountSchema.parse(req.body);
  const result = await accountService.requestDeletion(req.user!.userId, input.password);
  logAccount(req.user!.userId, "deletion_requested", req, result.purgeAt);
  res.json(result);
});
