import { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import * as service from "../services/tests.service";
import { translateStoredErrors } from "../i18n/errors";

export const list = asyncHandler(async (req: Request, res: Response) => {
  res.json(translateStoredErrors(await service.listTests(req.user!.userId), req));
});

export const getOne = asyncHandler(async (req: Request, res: Response) => {
  res.json(translateStoredErrors(await service.getTest(req.user!.userId, String(req.params.id)), req));
});

export const create = asyncHandler(async (req: Request, res: Response) => {
  res.status(201).json(translateStoredErrors(await service.createTest(req.user!, req.body), req));
});

export const retry = asyncHandler(async (req: Request, res: Response) => {
  res.json(translateStoredErrors(await service.retryTest(req.user!.userId, String(req.params.id)), req));
});

export const remove = asyncHandler(async (req: Request, res: Response) => {
  await service.deleteTest(req.user!.userId, String(req.params.id));
  res.status(204).send();
});

export const startAttempt = asyncHandler(async (req: Request, res: Response) => {
  res.status(201).json(translateStoredErrors(await service.startAttempt(req.user!.userId, String(req.params.id)), req));
});

export const getAttempt = asyncHandler(async (req: Request, res: Response) => {
  res.json(translateStoredErrors(await service.getAttempt(req.user!.userId, String(req.params.id)), req));
});

export const saveAnswers = asyncHandler(async (req: Request, res: Response) => {
  res.json(translateStoredErrors(await service.saveAnswers(req.user!.userId, String(req.params.id), req.body), req));
});

export const submitAttempt = asyncHandler(async (req: Request, res: Response) => {
  res.json(translateStoredErrors(await service.submitAttempt(req.user!.userId, String(req.params.id), req.body?.answers ? req.body : undefined), req));
});

export const regradeAttempt = asyncHandler(async (req: Request, res: Response) => {
  res.json(translateStoredErrors(await service.submitAttempt(req.user!.userId, String(req.params.id), undefined, { regrade: true }), req));
});

export const removeAttempt = asyncHandler(async (req: Request, res: Response) => {
  await service.deleteAttempt(req.user!.userId, String(req.params.id));
  res.status(204).send();
});

export const share = asyncHandler(async (req: Request, res: Response) => {
  res.json(translateStoredErrors(await service.shareTest(req.user!.userId, String(req.params.id), req.body.classId, req.body.group), req));
});

export const unshare = asyncHandler(async (req: Request, res: Response) => {
  res.json(translateStoredErrors(await service.unshareTest(req.user!.userId, String(req.params.id), String(req.params.classId)), req));
});

// ?noteIds=a,b: class tests on exactly these notes, offered before writing the same test again.
export const classMatches = asyncHandler(async (req: Request, res: Response) => {
  const noteIds = String(req.query.noteIds ?? "").split(",").map((s) => s.trim()).filter(Boolean).slice(0, 15);
  res.json(translateStoredErrors(await service.classTestsOnNotes(req.user!.userId, noteIds), req));
});
