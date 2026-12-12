import { Router } from "express";
import * as controller from "../controllers/sharing.controller";
import { optionalAuth, requireAuth } from "../middleware/auth";
import { upload } from "../middleware/upload";
import { uploadGuard } from "../middleware/uploadGuard";
import { validateBody } from "../middleware/validate";
import { sharedNoteSubjectSchema, updateSharedNoteSchema } from "../models/sharing.model";

// Notes opened by their share link. Reading works without an account when the link is open to
// anyone; everything else needs a session.
const router = Router();

router.get("/", requireAuth, controller.listSharedWithMe);
// Shared notes added to the account's own list (before /:token, which would match "saved").
router.get("/saved", requireAuth, controller.listSaved);
router.delete("/saved/:noteId", requireAuth, controller.unsave);
// Which of your subjects a shared note goes under (sharedSubjects.service.ts).
router.put("/subject/:noteId", requireAuth, validateBody(sharedNoteSubjectSchema), controller.chooseSubject);
router.put("/:token/saved", requireAuth, controller.save);
router.get("/:token", optionalAuth, controller.open);
router.patch("/:token", requireAuth, validateBody(updateSharedNoteSchema), controller.update);
router.post("/:token/attachments", requireAuth, ...uploadGuard, upload.single("file"), controller.addFigure);

export default router;
