import { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import * as service from "../services/classGroups.service";
import * as sharing from "../services/sharing.service";
import * as tests from "../services/tests.service";
import * as timetable from "../services/classTimetable.service";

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

// ---- Class timetable ----

export const getTimetable = asyncHandler(async (req: Request, res: Response) => {
  res.json(await timetable.timetableView(req.user!.userId, id(req)));
});

export const updateTimetable = asyncHandler(async (req: Request, res: Response) => {
  res.json(await timetable.updateConfig(req.user!, id(req), req.body));
});

export const addTimetableLink = asyncHandler(async (req: Request, res: Response) => {
  res.status(201).json(await timetable.addLink(req.user!, id(req), req.body.icsUrl));
});

export const removeTimetableLink = asyncHandler(async (req: Request, res: Response) => {
  res.json(await timetable.removeLink(req.user!, id(req), String(req.params.linkId)));
});

export const syncTimetable = asyncHandler(async (req: Request, res: Response) => {
  res.json(await timetable.syncNow(req.user!, id(req)));
});

export const setMyAnswers = asyncHandler(async (req: Request, res: Response) => {
  res.json(await timetable.setAnswers(req.user!, id(req), req.body.answers));
});

export const setMemberAnswers = asyncHandler(async (req: Request, res: Response) => {
  res.json(await timetable.setAnswers(req.user!, id(req), req.body.answers, String(req.params.userId)));
});
