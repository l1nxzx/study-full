import { Router } from "express";
import * as controller from "../controllers/admin.controller";
import { requireSuperAdmin } from "../middleware/requireSuperAdmin";
import { validateBody } from "../middleware/validate";
import { allowClassesSchema, suspendClassSchema } from "../models/classGroup.model";
import { switchSchema } from "../models/admin.model";

// Every route here: requireAuth (applied where this router is mounted), then the superadmin check
// on the account's record, on every single request.
const router = Router();
router.use(requireSuperAdmin);

router.get("/users", controller.listUsers);
router.post("/users/:id/password", controller.setPassword);
router.post("/users/:id/disabled", controller.setDisabled);
router.get("/referral-codes", controller.listCodes);
router.post("/referral-codes", controller.createCode);
router.post("/referral-codes/:code/revoke", controller.revokeCode);
router.get("/audit", controller.audit);
router.post("/users/:id/classes", validateBody(allowClassesSchema), controller.allowClasses);
router.get("/classes", controller.listClasses);
router.get("/classes/:id", controller.classDetail);
router.post("/classes/:id/suspend", validateBody(suspendClassSchema), controller.suspendClass);
router.delete("/classes/:id", controller.deleteClass);
router.get("/class-activity", controller.classActivity);
// Security: suspicious activity, server errors, alerts and emergency switches (security.service.ts).
router.get("/security", controller.security);
router.put("/security/switches", validateBody(switchSchema), controller.setSwitch);
router.post("/security/seen", controller.securitySeen);
router.get("/alerts", controller.alerts);

export default router;
