import { Router } from "express";
import { unlessSwitchedOff } from "../services/security.service";
import * as controller from "../controllers/classGroups.controller";
import { optionalAuth, requireAuth } from "../middleware/auth";

// A class's invite link (/join/<code>): anyone may see which class it is; joining needs an account.
const router = Router();

router.get("/:code", optionalAuth, controller.invite);
router.post("/:code/join", requireAuth, unlessSwitchedOff("classes"), controller.join);

export default router;
