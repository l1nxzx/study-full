import { Router } from "express";
import * as controller from "../controllers/scheduleIntegration.controller";
import { validateBody } from "../middleware/validate";
import { connectScheduleSchema } from "../models/scheduleIntegration.model";
import { timetableSourceSchema } from "../models/classGroup.model";

const router = Router();

router.get("/status", controller.getStatus);
router.post("/connect", validateBody(connectScheduleSchema), controller.connect);
router.post("/sync", controller.syncNow);
router.delete("/", controller.disconnect);
router.put("/source", validateBody(timetableSourceSchema), controller.setSource);

export default router;
