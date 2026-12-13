import * as classGroups from "../services/classGroups.service";
import { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import * as adminService from "../services/admin.service";
import * as referralService from "../services/referralCodes.service";
import * as auditService from "../services/adminAudit.service";
import * as securityService from "../services/security.service";
import * as passwordReset from "../services/passwordReset.service";
import * as supportService from "../services/support.service";
import { createReferralCodeSchema, setDisabledSchema, setPasswordSchema } from "../models/admin.model";
import * as detection from "../services/detection.service";
import * as accountService from "../services/account.service";

export const listUsers = asyncHandler(async (_req: Request, res: Response) => {
  res.json(await adminService.listUsers());
});

export const setPassword = asyncHandler(async (req: Request, res: Response) => {
  const input = setPasswordSchema.parse(req.body);
  await adminService.setUserPassword(req.user!.userId, String(req.params.id), input.password);
  res.status(204).send();
});

export const createResetLink = asyncHandler(async (req: Request, res: Response) => {
  res.status(201).json(await passwordReset.createResetLink(req.user!.userId, String(req.params.id)));
});

export const setDisabled = asyncHandler(async (req: Request, res: Response) => {
  const input = setDisabledSchema.parse(req.body);
  await adminService.setUserDisabled(req.user!.userId, String(req.params.id), input.disabled, input.reason ?? null);
  res.status(204).send();
});

export const listCodes = asyncHandler(async (_req: Request, res: Response) => {
  res.json(await referralService.listReferralCodes());
});

export const createCode = asyncHandler(async (req: Request, res: Response) => {
  const input = createReferralCodeSchema.parse(req.body);
  res.status(201).json(await referralService.createReferralCode(req.user!.userId, input));
});

export const revokeCode = asyncHandler(async (req: Request, res: Response) => {
  res.json(await referralService.revokeReferralCode(req.user!.userId, String(req.params.code)));
});

export const audit = asyncHandler(async (_req: Request, res: Response) => {
  res.json(await auditService.recentAdminActions());
});

// ---- Classes ----

export const listClasses = asyncHandler(async (_req: Request, res: Response) => {
  res.json(await classGroups.adminListClasses());
});

export const classDetail = asyncHandler(async (req: Request, res: Response) => {
  res.json(await classGroups.adminClassDetail(String(req.params.id)));
});

export const suspendClass = asyncHandler(async (req: Request, res: Response) => {
  await classGroups.adminSuspendClass(req.user!.userId, String(req.params.id), req.body.suspended, req.body.reason ?? null);
  res.status(204).send();
});

export const deleteClass = asyncHandler(async (req: Request, res: Response) => {
  await classGroups.adminDeleteClass(req.user!.userId, String(req.params.id));
  res.status(204).send();
});

export const allowClasses = asyncHandler(async (req: Request, res: Response) => {
  await classGroups.adminSetCanCreateClasses(req.user!.userId, String(req.params.id), req.body.enabled);
  res.status(204).send();
});

export const classActivity = asyncHandler(async (_req: Request, res: Response) => {
  res.json(await classGroups.adminRecentClassActivity());
});

export const security = asyncHandler(async (_req: Request, res: Response) => {
  const [overview, risks, settings] = await Promise.all([securityService.securityOverview(), detection.topRisks(), detection.detectionSettings()]);
  res.json({ ...overview, risks, autoSuspend: settings.autoSuspend, thresholds: { watch: detection.WATCH_AT, suspend: detection.SUSPEND_AT } });
});

export const setAnnouncement = asyncHandler(async (req: Request, res: Response) => {
  await securityService.setAnnouncement(req.user!.userId, req.body.message);
  res.status(204).send();
});

export const setDetection = asyncHandler(async (req: Request, res: Response) => {
  await detection.setAutoSuspend(req.user!.userId, req.body.autoSuspend);
  res.status(204).send();
});

// ---- One account ----

export const accountDetail = asyncHandler(async (req: Request, res: Response) => {
  res.json(await adminService.accountDetail(String(req.params.id)));
});

export const endSessions = asyncHandler(async (req: Request, res: Response) => {
  await adminService.endSessions(req.user!.userId, String(req.params.id));
  res.status(204).send();
});

export const setTrusted = asyncHandler(async (req: Request, res: Response) => {
  await adminService.setTrusted(req.user!.userId, String(req.params.id), req.body.trusted);
  res.status(204).send();
});

export const resetRisk = asyncHandler(async (req: Request, res: Response) => {
  await detection.resetRisk(req.user!.userId, String(req.params.id));
  res.status(204).send();
});

export const cancelDeletion = asyncHandler(async (req: Request, res: Response) => {
  await accountService.cancelDeletion(String(req.params.id), req.user!.userId);
  res.status(204).send();
});

export const setSwitch = asyncHandler(async (req: Request, res: Response) => {
  await securityService.setSwitch(req.body.name, req.body.on, req.user!.email, req.user!.userId, { reason: req.body.reason, message: req.body.message });
  res.json(await securityService.securityOverview());
});

export const securitySeen = asyncHandler(async (_req: Request, res: Response) => {
  await securityService.markSeen();
  res.status(204).send();
});

export const alerts = asyncHandler(async (_req: Request, res: Response) => {
  const [security, support] = await Promise.all([securityService.unseenAlerts(), supportService.countNew()]);
  res.json({ ...security, support });
});
