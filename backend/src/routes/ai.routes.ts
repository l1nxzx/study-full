import { Router } from "express";
import * as controller from "../controllers/ai.controller";
import { aiLimit } from "../middleware/aiLimit";
import { validateBody } from "../middleware/validate";
import {
  askRequestSchema,
  chatRequestSchema,
  explainRequestSchema,
  flashcardsRequestSchema,
  quizRequestSchema,
  rewriteRequestSchema,
  summaryRequestSchema,
} from "../models/ai.model";

const router = Router();

// How much of the allowance is left (not counted as a use).
router.get("/usage", controller.usage);

// Each request is counted against the account's AI allowance after it is validated (see middleware/aiLimit.ts).
router.post("/summary", validateBody(summaryRequestSchema), aiLimit(1), controller.summary);
router.post("/explain", validateBody(explainRequestSchema), aiLimit(1), controller.explain);
router.post("/quiz", validateBody(quizRequestSchema), aiLimit(1), controller.quiz);
router.post("/flashcards", validateBody(flashcardsRequestSchema), aiLimit(1), controller.flashcards);
router.post("/ask", validateBody(askRequestSchema), aiLimit(1), controller.ask);
router.post("/chat", validateBody(chatRequestSchema), aiLimit(1), controller.chat);
router.post("/rewrite", validateBody(rewriteRequestSchema), aiLimit(2), controller.rewrite);

export default router;
