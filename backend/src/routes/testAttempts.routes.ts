import { Router } from "express";
import * as controller from "../controllers/tests.controller";
import { aiLimit } from "../middleware/aiLimit";
import { validateBody } from "../middleware/validate";
import { saveTestAnswersSchema } from "../models/test.model";
import { creditsToGrade } from "../services/tests.service";

const router = Router();

router.get("/:id", controller.getAttempt);
router.patch("/:id", validateBody(saveTestAnswersSchema), controller.saveAnswers);
// Grading uses the AI for written answers: 1 unit per six of them (at most 6); multiple choice is free.
router.post(
  "/:id/submit",
  validateBody(saveTestAnswersSchema.partial()),
  aiLimit((req, userId) => creditsToGrade(userId, String(req.params.id), req.body?.answers)),
  controller.submitAttempt
);
router.post("/:id/regrade", aiLimit((req, userId) => creditsToGrade(userId, String(req.params.id), undefined, true)), controller.regradeAttempt);
router.delete("/:id", controller.removeAttempt);

export default router;
