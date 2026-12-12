import { Router } from "express";
import * as controller from "../controllers/notes.controller";
import * as sharing from "../controllers/sharing.controller";
import { blockPersonSchema, updateSharingSchema } from "../models/sharing.model";
import { validateBody } from "../middleware/validate";
import { createNoteSchema, replaceNoteTextSchema, updateNoteSchema } from "../models/note.model";
import { upload } from "../middleware/upload";
import { uploadGuard } from "../middleware/uploadGuard";
import { noteCreateRateLimiter } from "../middleware/rateLimit";
import { unlessSwitchedOff } from "../services/security.service";

const router = Router();

router.get("/", controller.list);
router.post("/", unlessSwitchedOff("notes"), noteCreateRateLimiter, validateBody(createNoteSchema), controller.create);
router.get("/:id", controller.getOne);
router.patch("/:id", validateBody(updateNoteSchema), controller.update);
router.delete("/:id", controller.remove);
router.get("/:id/versions", controller.versions);
router.get("/:id/versions/:versionId", controller.version);
router.post("/:id/versions/:versionId/restore", controller.restoreVersion);
router.post("/:id/undo-changes", validateBody(replaceNoteTextSchema), controller.undoChanges);
router.get("/:id/sharing", sharing.getSharing);
router.put("/:id/sharing", unlessSwitchedOff("sharing"), validateBody(updateSharingSchema), sharing.updateSharing);
router.post("/:id/sharing/publish", sharing.publish);
router.post("/:id/sharing/block", validateBody(blockPersonSchema), sharing.block);
router.post("/:id/attachments", ...uploadGuard, upload.single("file"), controller.addAttachment);
router.delete("/:id/attachments/:attachmentId", controller.removeAttachment);

export default router;
