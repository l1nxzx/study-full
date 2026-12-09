import { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import { AppError } from "../utils/AppError";
import * as sharingService from "../services/sharing.service";

export const getSharing = asyncHandler(async (req: Request, res: Response) => {
  res.json(await sharingService.getSharing(req.user!.userId, String(req.params.id)));
});

export const updateSharing = asyncHandler(async (req: Request, res: Response) => {
  res.json(await sharingService.updateSharing(req.user!, String(req.params.id), req.body));
});

export const publish = asyncHandler(async (req: Request, res: Response) => {
  res.json(await sharingService.publishVersion(req.user!, String(req.params.id)));
});

export const block = asyncHandler(async (req: Request, res: Response) => {
  res.json(await sharingService.blockPerson(req.user!, String(req.params.id), req.body.email));
});

export const listSaved = asyncHandler(async (req: Request, res: Response) => {
  res.json(await sharingService.listSavedSharedNotes(req.user!));
});

export const save = asyncHandler(async (req: Request, res: Response) => {
  await sharingService.saveSharedNote(req.user!, String(req.params.token));
  res.status(204).send();
});

export const unsave = asyncHandler(async (req: Request, res: Response) => {
  await sharingService.unsaveSharedNote(req.user!, String(req.params.noteId));
  res.status(204).send();
});

export const listSharedWithMe = asyncHandler(async (req: Request, res: Response) => {
  res.json(await sharingService.listSharedWithMe(req.user!));
});

export const open = asyncHandler(async (req: Request, res: Response) => {
  res.json(await sharingService.openSharedNote(String(req.params.token), req.user));
});

export const update = asyncHandler(async (req: Request, res: Response) => {
  // ?autosave=1: a live save from an editor (lean answer); &prune=1 when the editor closes.
  const lean = req.query.autosave === "1";
  res.json(
    await sharingService.updateSharedNote(req.user!, String(req.params.token), req.body, {
      lean,
      prune: lean ? req.query.prune === "1" : undefined,
    })
  );
});

export const addFigure = asyncHandler(async (req: Request, res: Response) => {
  if (!req.file) throw AppError.badRequest("No file uploaded", "NO_FILE");
  res.status(201).json(await sharingService.addSharedFigure(req.user!, String(req.params.token), req.file));
});

export const chooseSubject = asyncHandler(async (req: Request, res: Response) => {
  const subjectId = req.body.subjectId === "auto" ? undefined : req.body.subjectId;
  await sharingService.chooseSharedNoteSubject(req.user!, String(req.params.noteId), subjectId);
  res.status(204).send();
});
