import { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import { AppError } from "../utils/AppError";
import * as authService from "../services/auth.service";
import * as accountService from "../services/account.service";
import * as detection from "../services/detection.service";
import { changePasswordSchema, deleteAccountSchema, exportDataSchema, updateProfileSchema } from "../models/auth.model";

export const register = asyncHandler(async (req: Request, res: Response) => {
  const result = await authService.register(req.body);
  await detection.onSignUp(req, result.user.id, result.user.email).catch((err) => console.error("Sign-up tracking failed:", err));
  res.status(201).json(result);
});

export const login = asyncHandler(async (req: Request, res: Response) => {
  let result: Awaited<ReturnType<typeof authService.login>>;
  try {
    result = await authService.login(req.body);
  } catch (err) {
    if (err instanceof AppError && err.statusCode === 401) detection.onSignInFailed(req, String(req.body.email));
    throw err;
  }
  if ("token" in result && result.user) await detection.onSignIn(req, result.user.id, result.user.email).catch((err) => console.error("Sign-in tracking failed:", err));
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
  if ("token" in result && result.user) await detection.onSignIn(req, result.user.id, result.user.email).catch(() => undefined);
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
  res.status(204).send();
});

export const acceptTerms = asyncHandler(async (req: Request, res: Response) => {
  res.json(await authService.acceptTerms(req.user!.userId));
});

export const exportData = asyncHandler(async (req: Request, res: Response) => {
  const data = await accountService.exportData(req.user!.userId, exportDataSchema.parse(req.body).password);
  res.setHeader("Content-Disposition", `attachment; filename="study-data-${new Date().toISOString().slice(0, 10)}.json"`);
  res.json(data);
});

export const deleteAccount = asyncHandler(async (req: Request, res: Response) => {
  const input = deleteAccountSchema.parse(req.body);
  res.json(await accountService.requestDeletion(req.user!.userId, input.password));
});
