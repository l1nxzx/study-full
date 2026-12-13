import { Router } from "express";
import { requireAuth } from "../middleware/auth";
import authRoutes from "./auth.routes";
import adminRoutes from "./admin.routes";
import subjectsRoutes from "./subjects.routes";
import classesRoutes from "./classes.routes";
import classSessionsRoutes from "./classSessions.routes";
import notesRoutes from "./notes.routes";
import tasksRoutes from "./tasks.routes";
import searchRoutes from "./search.routes";
import aiRoutes from "./ai.routes";
import scheduleIntegrationRoutes from "./scheduleIntegration.routes";
import scheduleEventsRoutes from "./scheduleEvents.routes";
import conversationsRoutes from "./conversations.routes";
import testTemplatesRoutes from "./testTemplates.routes";
import quizAttemptsRoutes from "./quizAttempts.routes";
import testsRoutes from "./tests.routes";
import testAttemptsRoutes from "./testAttempts.routes";
import activityRoutes from "./activity.routes";
import statsRoutes from "./stats.routes";
import sharedRoutes from "./shared.routes";
import classGroupsRoutes from "./classGroups.routes";
import invitesRoutes from "./invites.routes";
import supportRoutes from "./support.routes";

const router = Router();

router.use("/auth", authRoutes);

// Shared notes: open to visitors without an account where the owner allowed it (see the routes).
router.use("/shared", sharedRoutes);
// A class invite link: open to visitors (see the routes).
router.use("/invites", invitesRoutes);
// The support form: open to visitors, also when signed out (see the routes).
router.use("/support", supportRoutes);

// Everything below requires a valid session.
router.use("/subjects", requireAuth, subjectsRoutes);
router.use("/classes", requireAuth, classesRoutes);
router.use("/class-sessions", requireAuth, classSessionsRoutes);
router.use("/notes", requireAuth, notesRoutes);
router.use("/tasks", requireAuth, tasksRoutes);
router.use("/search", requireAuth, searchRoutes);
router.use("/ai", requireAuth, aiRoutes);
router.use("/schedule-integration", requireAuth, scheduleIntegrationRoutes);
router.use("/schedule-events", requireAuth, scheduleEventsRoutes);
router.use("/conversations", requireAuth, conversationsRoutes);
router.use("/test-templates", requireAuth, testTemplatesRoutes);
router.use("/quizzes", requireAuth, quizAttemptsRoutes);
router.use("/tests", requireAuth, testsRoutes);
router.use("/test-attempts", requireAuth, testAttemptsRoutes);
router.use("/activity", requireAuth, activityRoutes);
router.use("/stats", requireAuth, statsRoutes);
router.use("/class-groups", requireAuth, classGroupsRoutes);
router.use("/admin", requireAuth, adminRoutes);

export default router;
