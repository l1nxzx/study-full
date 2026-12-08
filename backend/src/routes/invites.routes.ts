import { Router } from "express";
import * as controller from "../controllers/classGroups.controller";
import { optionalAuth, requireAuth } from "../middleware/auth";

// A class's invite link (/join/<code>): anyone may see which class it is; joining needs an account.
const router = Router();

router.get("/:code", optionalAuth, controller.invite);
router.post("/:code/join", requireAuth, controller.join);

export default router;
