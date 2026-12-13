import { Router } from "express";
import { optionalAuth } from "../middleware/auth";
import { supportEmailRateLimiter, supportIpRateLimiter } from "../middleware/rateLimit";
import { validateBody } from "../middleware/validate";
import { supportRequestSchema } from "../models/support.model";
import * as controller from "../controllers/support.controller";

// The support form: open to visitors without an account (login problems are the point). A valid
// session only links the request to the account; the limits are per address and per reply email.
const router = Router();
router.post("/", supportIpRateLimiter, optionalAuth, validateBody(supportRequestSchema), supportEmailRateLimiter, controller.create);

export default router;
