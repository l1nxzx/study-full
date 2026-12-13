import { Router } from "express";
import * as controller from "../controllers/admin.controller";
import { requireSuperAdmin } from "../middleware/requireSuperAdmin";
import { validateBody } from "../middleware/validate";
import { allowClassesSchema, suspendClassSchema } from "../models/classGroup.model";
import { supportUpdateSchema } from "../models/support.model";
import * as supportController from "../controllers/support.controller";
import { announcementSchema, detectionSchema, setDisabledSchema, switchSchema, trustedSchema } from "../models/admin.model";

// Every route here: requireAuth (applied where this router is mounted), then the superadmin check
// on the account's record, on every single request.
const router = Router();
router.use(requireSuperAdmin);

router.get("/users", controller.listUsers);
router.post("/users/:id/password", controller.setPassword);
router.post("/users/:id/reset-link", controller.createResetLink);
router.post("/users/:id/disabled", validateBody(setDisabledSchema), controller.setDisabled);
// One account: everything about it, and what can be done to it.
router.get("/users/:id", controller.accountDetail);
router.post("/users/:id/end-sessions", controller.endSessions);
router.post("/users/:id/trusted", validateBody(trustedSchema), controller.setTrusted);
router.post("/users/:id/reset-risk", controller.resetRisk);
router.post("/users/:id/cancel-deletion", controller.cancelDeletion);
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
router.put("/security/announcement", validateBody(announcementSchema), controller.setAnnouncement);
router.put("/security/detection", validateBody(detectionSchema), controller.setDetection);
router.post("/security/seen", controller.securitySeen);
router.get("/alerts", controller.alerts);
// Support requests from the form (services/support.service.ts).
router.get("/support", supportController.list);
router.get("/support/:id", supportController.detail);
router.post("/support/:id", validateBody(supportUpdateSchema), supportController.update);

export default router;
