import { Router } from "express";
import { unlessSwitchedOff } from "../services/security.service";
import * as controller from "../controllers/tests.controller";
import { aiLimit } from "../middleware/aiLimit";
import { validateBody } from "../middleware/validate";
import { createTestSchema, shareTestSchema } from "../models/test.model";
import { creditsToRetry, creditsToWrite } from "../services/tests.service";

const router = Router();

router.get("/", controller.list);
router.get("/class-matches", controller.classMatches);
// Writing a test is the heaviest AI request: it costs 2 to 15 units of the daily allowance, by the
// number of questions, their format, the difficulty and how many notes it reads (testPlan.ts).
router.post("/", validateBody(createTestSchema), aiLimit((req) => creditsToWrite(req.body)), controller.create);
router.get("/:id", controller.getOne);
router.post("/:id/retry", aiLimit((req, userId) => creditsToRetry(userId, String(req.params.id))), controller.retry);
router.delete("/:id", controller.remove);
router.post("/:id/share", unlessSwitchedOff("sharing"), validateBody(shareTestSchema), controller.share);
router.delete("/:id/share/:classId", controller.unshare);
router.post("/:id/attempts", controller.startAttempt);

export default router;
