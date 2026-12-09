import { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import * as scheduleEventsService from "../services/scheduleEvents.service";
import * as classTimetable from "../services/classTimetable.service";

export const list = asyncHandler(async (req: Request, res: Response) => {
  const from = typeof req.query.from === "string" ? req.query.from : undefined;
  const to = typeof req.query.to === "string" ? req.query.to : undefined;
  // In a class with a shared timetable (and not set to your own link), the class's lessons for your groups.
  const classId = await classTimetable.timetableClassFor(req.user!.userId);
  if (classId) return res.json(await classTimetable.classEventsFor(req.user!.userId, classId, from, to));
  res.json(await scheduleEventsService.listScheduleEvents(req.user!.userId, from, to));
});
