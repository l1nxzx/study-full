import { Router } from "express";
import * as controller from "../controllers/sharing.controller";
import { optionalAuth, requireAuth } from "../middleware/auth";
import { upload } from "../middleware/upload";
import { validateBody } from "../middleware/validate";
import { updateSharedNoteSchema } from "../models/sharing.model";

// Notes opened by their share link. Reading works without an account when the link is open to
// anyone; everything else needs a session.
const router = Router();

router.get("/", requireAuth, controller.listSharedWithMe);
router.get("/:token", optionalAuth, controller.open);
router.patch("/:token", requireAuth, validateBody(updateSharedNoteSchema), controller.update);
router.post("/:token/attachments", requireAuth, upload.single("file"), controller.addFigure);

export default router;
