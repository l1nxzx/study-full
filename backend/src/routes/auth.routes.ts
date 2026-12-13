import { Router } from "express";
import { unlessSwitchedOff } from "../services/security.service";
import * as authController from "../controllers/auth.controller";
import { requireAuth } from "../middleware/auth";
import { authIpRateLimiter, authRateLimiter } from "../middleware/rateLimit";
import { validateBody } from "../middleware/validate";
import { acceptTermsSchema, deleteAccountSchema, exportDataSchema, loginSchema, registerSchema } from "../models/auth.model";

const router = Router();

router.post("/register", unlessSwitchedOff("signups"), authIpRateLimiter, authRateLimiter, validateBody(registerSchema), authController.register);
router.post("/login", authIpRateLimiter, authRateLimiter, validateBody(loginSchema), authController.login);
// Keeping an account that was waiting to be deleted (services/account.service.ts).
router.post("/restore", authIpRateLimiter, authRateLimiter, validateBody(loginSchema), authController.restore);
// A password reset link from the superadmin (services/passwordReset.service.ts).
router.get("/reset/:token", authIpRateLimiter, authController.inspectReset);
router.post("/reset", authIpRateLimiter, authController.resetPassword);
router.post("/logout", requireAuth, authController.logout);
router.get("/me", requireAuth, authController.me);
router.patch("/me", requireAuth, authController.updateProfile);
router.post("/change-password", requireAuth, authController.changePassword);
router.post("/accept-terms", requireAuth, validateBody(acceptTermsSchema), authController.acceptTerms);
// Your own data (GDPR): all of it as a file, and deleting the account. Rate limited like sign-in:
// deleting checks the password.
router.post("/export", requireAuth, authRateLimiter, validateBody(exportDataSchema), authController.exportData);
router.post("/delete-account", requireAuth, authRateLimiter, validateBody(deleteAccountSchema), authController.deleteAccount);

export default router;
