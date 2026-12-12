import { Router } from "express";
import { unlessSwitchedOff } from "../services/security.service";
import * as authController from "../controllers/auth.controller";
import { requireAuth } from "../middleware/auth";
import { authIpRateLimiter, authRateLimiter } from "../middleware/rateLimit";
import { validateBody } from "../middleware/validate";
import { acceptTermsSchema, deleteAccountSchema, loginSchema, registerSchema } from "../models/auth.model";

const router = Router();

router.post("/register", unlessSwitchedOff("signups"), authIpRateLimiter, authRateLimiter, validateBody(registerSchema), authController.register);
router.post("/login", authIpRateLimiter, authRateLimiter, validateBody(loginSchema), authController.login);
router.post("/logout", requireAuth, authController.logout);
router.get("/me", requireAuth, authController.me);
router.patch("/me", requireAuth, authController.updateProfile);
router.post("/change-password", requireAuth, authController.changePassword);
router.post("/accept-terms", requireAuth, validateBody(acceptTermsSchema), authController.acceptTerms);
// Your own data (GDPR): all of it as a file, and deleting the account. Rate limited like sign-in:
// deleting checks the password.
router.get("/export", requireAuth, authController.exportData);
router.post("/delete-account", requireAuth, authRateLimiter, validateBody(deleteAccountSchema), authController.deleteAccount);

export default router;
