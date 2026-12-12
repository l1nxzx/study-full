import { Router } from "express";
import { unlessSwitchedOff } from "../services/security.service";
import * as controller from "../controllers/scheduleIntegration.controller";
import { validateBody } from "../middleware/validate";
import { connectScheduleSchema } from "../models/scheduleIntegration.model";

const router = Router();

router.get("/status", controller.getStatus);
router.post("/connect", unlessSwitchedOff("timetable"), validateBody(connectScheduleSchema), controller.connect);
router.post("/sync", unlessSwitchedOff("timetable"), controller.syncNow);
router.post("/regular-week", unlessSwitchedOff("timetable"), controller.rebuildRegularWeek);
router.delete("/", controller.disconnect);

export default router;
