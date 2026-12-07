import { Router } from "express";
import * as controller from "../controllers/tests.controller";
import { aiLimit } from "../middleware/aiLimit";
import { validateBody } from "../middleware/validate";
import { saveTestAnswersSchema } from "../models/test.model";

const router = Router();

router.get("/:id", controller.getAttempt);
router.patch("/:id", validateBody(saveTestAnswersSchema), controller.saveAnswers);
// Grading uses the AI: 3 units of the daily allowance.
router.post("/:id/submit", validateBody(saveTestAnswersSchema.partial()), aiLimit(3), controller.submitAttempt);
router.post("/:id/regrade", aiLimit(3), controller.regradeAttempt);
router.delete("/:id", controller.removeAttempt);

export default router;
