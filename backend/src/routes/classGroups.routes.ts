import { Router } from "express";
import * as controller from "../controllers/classGroups.controller";
import { validateBody } from "../middleware/validate";
import { createClassGroupSchema, transferAdminSchema, updateClassGroupSchema } from "../models/classGroup.model";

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

export default router;
