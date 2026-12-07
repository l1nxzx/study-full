import { Router } from "express";
import * as controller from "../controllers/tests.controller";
import { aiLimit } from "../middleware/aiLimit";
import { validateBody } from "../middleware/validate";
import { createTestSchema } from "../models/test.model";

const router = Router();

router.get("/", controller.list);
// Writing a test is the heaviest AI request: it costs 5 units of the daily allowance.
router.post("/", validateBody(createTestSchema), aiLimit(5), controller.create);
router.get("/:id", controller.getOne);
router.post("/:id/retry", aiLimit(5), controller.retry);
router.delete("/:id", controller.remove);
router.post("/:id/attempts", controller.startAttempt);

export default router;
