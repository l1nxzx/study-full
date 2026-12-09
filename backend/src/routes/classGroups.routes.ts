import { Router } from "express";
import * as controller from "../controllers/classGroups.controller";
import { validateBody } from "../middleware/validate";
import { answersSchema, createClassGroupSchema, timetableConfigSchema, timetableLinkSchema, transferAdminSchema, updateClassGroupSchema } from "../models/classGroup.model";
import { connectScheduleSchema } from "../models/scheduleIntegration.model";

// Classes (services/classGroups.service.ts). Mounted behind requireAuth.
const router = Router();

router.get("/", controller.listMine);
router.post("/", validateBody(createClassGroupSchema), controller.create);
router.get("/:id", controller.getOne);
router.patch("/:id", validateBody(updateClassGroupSchema), controller.update);
router.delete("/:id", controller.remove);
router.post("/:id/leave", controller.leave);
router.delete("/:id/members/:userId", controller.removeMember);
router.post("/:id/admin", validateBody(transferAdminSchema), controller.transferAdmin);
router.get("/:id/notes", controller.notes);
router.get("/:id/tests", controller.classTests);
// The class timetable: settings and questions (admin), links (members add their own), answers.
router.get("/:id/timetable", controller.getTimetable);
router.put("/:id/timetable", validateBody(timetableConfigSchema), controller.updateTimetable);
router.post("/:id/timetable/links", validateBody(timetableLinkSchema), controller.addTimetableLink);
router.delete("/:id/timetable/links/:linkId", controller.removeTimetableLink);
router.post("/:id/timetable/sync", controller.syncTimetable);
router.put("/:id/answers", validateBody(answersSchema), controller.setMyAnswers);
router.put("/:id/members/:userId/answers", validateBody(answersSchema), controller.setMemberAnswers);

export default router;
