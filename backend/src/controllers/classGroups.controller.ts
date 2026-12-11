import { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import * as service from "../services/classGroups.service";
import * as sharing from "../services/sharing.service";
import * as tests from "../services/tests.service";
import * as questions from "../services/classQuestions.service";
import { classFeed } from "../services/classFeed.service";
import * as shelf from "../services/classShelf.service";

const id = (req: Request) => String(req.params.id);

export const listMine = asyncHandler(async (req: Request, res: Response) => {
  const [classes, canCreate] = await Promise.all([service.listMyClasses(req.user!.userId), service.canCreateClasses(req.user!.userId)]);
  res.json({ classes, canCreate });
});

export const create = asyncHandler(async (req: Request, res: Response) => {
  res.status(201).json(await service.createClass(req.user!, req.body.name));
});

export const getOne = asyncHandler(async (req: Request, res: Response) => {
  res.json(await service.getClass(req.user!.userId, id(req)));
});

export const update = asyncHandler(async (req: Request, res: Response) => {
  res.json(await service.updateClass(req.user!, id(req), req.body));
});

export const remove = asyncHandler(async (req: Request, res: Response) => {
  await service.deleteClass(req.user!, id(req));
  res.status(204).send();
});

export const leave = asyncHandler(async (req: Request, res: Response) => {
  await service.leaveClass(req.user!, id(req));
  res.status(204).send();
});

export const removeMember = asyncHandler(async (req: Request, res: Response) => {
  res.json(await service.removeMember(req.user!, id(req), String(req.params.userId)));
});

export const transferAdmin = asyncHandler(async (req: Request, res: Response) => {
  res.json(await service.transferAdmin(req.user!, id(req), req.body.userId));
});

export const notes = asyncHandler(async (req: Request, res: Response) => {
  res.json(await sharing.listClassNotes(req.user!, id(req)));
});

export const classTests = asyncHandler(async (req: Request, res: Response) => {
  res.json(await tests.listClassTests(req.user!, id(req)));
});

export const invite = asyncHandler(async (req: Request, res: Response) => {
  res.json(await service.invitePreview(String(req.params.code), req.user));
});

export const join = asyncHandler(async (req: Request, res: Response) => {
  res.json(await service.joinByInvite(req.user!, String(req.params.code)));
});

// ---- The class's groups (questions members answer) ----

export const getGroups = asyncHandler(async (req: Request, res: Response) => {
  res.json(await questions.questionsView(req.user!.userId, id(req)));
});

export const updateGroups = asyncHandler(async (req: Request, res: Response) => {
  res.json(await questions.updateConfig(req.user!, id(req), req.body));
});

export const setMyAnswers = asyncHandler(async (req: Request, res: Response) => {
  res.json(await questions.setAnswers(req.user!, id(req), req.body.answers));
});

export const setMemberAnswers = asyncHandler(async (req: Request, res: Response) => {
  res.json(await questions.setAnswers(req.user!, id(req), req.body.answers, String(req.params.userId)));
});

export const feed = asyncHandler(async (req: Request, res: Response) => {
  res.json(await classFeed(req.user!));
});

export const shelfView = asyncHandler(async (req: Request, res: Response) => {
  res.json(await shelf.getShelf(req.user!, id(req)));
});

export const setSubjects = asyncHandler(async (req: Request, res: Response) => {
  res.json(await shelf.setSubjects(req.user!, id(req), req.body.subjects));
});

export const place = asyncHandler(async (req: Request, res: Response) => {
  res.json(await shelf.placeItem(req.user!, id(req), req.body));
});

export const seen = asyncHandler(async (req: Request, res: Response) => {
  await shelf.markSeen(req.user!, id(req));
  res.status(204).send();
});
