import type { ComponentType } from "react";
import { createBrowserRouter, Navigate } from "react-router-dom";
import { setNavigationPendingCheck } from "@/lib/closeOnBack";
import { AppLayout } from "@/components/layout/AppLayout";
import { DashboardPage } from "@/pages/DashboardPage";
import { LoginPage } from "@/pages/LoginPage";
import { NotesListPage } from "@/pages/NotesListPage";
import { RegisterPage } from "@/pages/RegisterPage";
import { SchedulePage } from "@/pages/SchedulePage";
import { TasksPage } from "@/pages/TasksPage";
import { TestsPage } from "@/pages/TestsPage";
import { ProtectedRoute } from "./ProtectedRoute";

// The bottom-bar sections load with the app; every other page is its own chunk, so launching
// doesn't parse the whole app. The service worker keeps the chunks on the device, and they are
// all loaded once the app is idle, so opening a page never waits on them.
const pages = {
  notebook: () => import("@/pages/NotebookPage").then((m) => m.NotebookPage),
  noteNew: () => import("@/pages/NoteNewPage").then((m) => m.NoteNewPage),
  note: () => import("@/pages/NotePage").then((m) => m.NotePage),
  noteHistory: () => import("@/pages/NoteHistoryPage").then((m) => m.NoteHistoryPage),
  subject: () => import("@/pages/SubjectPage").then((m) => m.SubjectPage),
  classSession: () => import("@/pages/ClassSessionPage").then((m) => m.ClassSessionPage),
  settings: () => import("@/pages/SettingsPage").then((m) => m.SettingsPage),
  profile: () => import("@/pages/ProfilePage").then((m) => m.ProfilePage),
  newTest: () => import("@/pages/NewTestPage").then((m) => m.NewTestPage),
  test: () => import("@/pages/TestPage").then((m) => m.TestPage),
  testAttempt: () => import("@/pages/TestAttemptPage").then((m) => m.TestAttemptPage),
  admin: () => import("@/pages/AdminPage").then((m) => m.AdminPage),
  classes: () => import("@/pages/ClassesPage").then((m) => m.ClassesPage),
  classPage: () => import("@/pages/ClassPage").then((m) => m.ClassPage),
  joinClass: () => import("@/pages/JoinClassPage").then((m) => m.JoinClassPage),
  timetableSetup: () => import("@/pages/TimetableSetupPage").then((m) => m.TimetableSetupPage),
  welcome: () => import("@/pages/WelcomePage").then((m) => m.WelcomePage),
  sharedLink: () => import("@/pages/SharedNotePage").then((m) => m.SharedLinkPage),
  shared: () => import("@/pages/SharedNotePage").then((m) => m.SharedNotePage),
  privacy: () => import("@/pages/LegalPage").then((m) => m.PrivacyPage),
  terms: () => import("@/pages/LegalPage").then((m) => m.TermsPage),
  resetPassword: () => import("@/pages/ResetPasswordPage").then((m) => m.ResetPasswordPage),
  support: () => import("@/pages/SupportPage").then((m) => m.SupportPage),
};

function page(load: () => Promise<ComponentType>) {
  return async () => ({ Component: await load() });
}

export function preloadPages() {
  for (const load of Object.values(pages)) void load().catch(() => {});
}

export const router = createBrowserRouter([
  { path: "/login", element: <LoginPage /> },
  { path: "/register", element: <RegisterPage /> },
  // The Privacy policy and the Terms of use: open to everyone.
  { path: "/privacy", lazy: page(pages.privacy), hydrateFallbackElement: null },
  { path: "/terms", lazy: page(pages.terms), hydrateFallbackElement: null },
  // The support form: open to everyone, also when signed out (sign-in problems, account recovery).
  // A password reset link from the superadmin (see pages/ResetPasswordPage.tsx).
  { path: "/reset-password/:token", lazy: page(pages.resetPassword), hydrateFallbackElement: null },
  { path: "/support", lazy: page(pages.support), hydrateFallbackElement: null },
  // A shared note's link: open to anyone the owner allowed, with or without an account.
  { path: "/s/:token", lazy: page(pages.sharedLink), hydrateFallbackElement: null },
  // A class's invite link: open to anyone; joining needs an account (made there if needed).
  { path: "/join/:code", lazy: page(pages.joinClass), hydrateFallbackElement: null },
  // After signing up or joining a class: adding your own EduPage timetable link (skippable).
  { path: "/welcome/timetable", lazy: page(pages.timetableSetup), hydrateFallbackElement: null },
  // Right after signing up: the language, then your name.
  { path: "/welcome", lazy: page(pages.welcome), hydrateFallbackElement: null },
  {
    element: <ProtectedRoute />,
    // Only shown for the moment a page chunk is read from the device on a cold launch.
    hydrateFallbackElement: null,
    children: [
      { path: "notes/:id/read", lazy: page(pages.notebook) },
      {
        element: <AppLayout />,
        children: [
          { index: true, element: <Navigate to="/dashboard" replace /> },
          { path: "dashboard", element: <DashboardPage /> },
          { path: "schedule", element: <SchedulePage /> },
          { path: "notes", element: <NotesListPage /> },
          { path: "notes/new", lazy: page(pages.noteNew) },
          { path: "notes/:id", lazy: page(pages.note) },
          { path: "notes/:id/history", lazy: page(pages.noteHistory) },
          { path: "shared/:token", lazy: page(pages.shared) },
          { path: "tasks", element: <TasksPage /> },
          { path: "subjects/:id", lazy: page(pages.subject) },
          { path: "class-sessions/:id", lazy: page(pages.classSession) },
          { path: "settings", lazy: page(pages.settings) },
          { path: "admin", lazy: page(pages.admin) },
          { path: "my-classes", lazy: page(pages.classes) },
          { path: "my-classes/:id", lazy: page(pages.classPage) },
          { path: "profile", lazy: page(pages.profile) },
          { path: "tests", element: <TestsPage /> },
          { path: "tests/new", lazy: page(pages.newTest) },
          { path: "tests/:id", lazy: page(pages.test) },
          { path: "tests/attempts/:attemptId", lazy: page(pages.testAttempt) },
        ],
      },
    ],
  },
  { path: "*", element: <Navigate to="/dashboard" replace /> },
]);

// Menus that open a page loaded on first use must not undo that navigation (lib/closeOnBack.ts).
setNavigationPendingCheck(() => router.state.navigation.state !== "idle");
