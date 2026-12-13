import type { ServerTime } from "@/lib/date";
import type { Locale } from "@/i18n";
export type ReadingFont = "literata" | "instrument" | "system-serif" | "system-sans";
export type UiFont = "instrument" | "system";

export interface Preferences {
  /** Interface language; unset means the device decides (country, then browser). */
  language?: Locale;
  readingFont?: ReadingFont;
  uiFont?: UiFont;
  notebookPaper?: "light" | "dark";
  notebookTextSize?: "small" | "medium" | "large";
  dismissedTips?: string[];
  /** Subjects pinned to the top of the sidebar, in order. */
  pinnedSubjects?: string[];
  /** How many subjects the sidebar shows before "Show more"; 0 shows all. */
  sidebarSubjectCount?: number;
  /** Notes classmates share with your classes or groups show in Notes (default true). */
  showClassNotes?: boolean;
  /** Class notes you hid from Notes one by one (note ids). */
  hiddenClassNotes?: string[];
  /** "Add your timetable" put off until then (ISO time). */
  timetablePromptAfter?: string;
}

export interface User {
  id: string;
  email: string;
  name: string | null;
  /** Only "superadmin" can open the admin panel (the server checks it on every request too). */
  role?: "user" | "superadmin";
  /** The superadmin allowed this account to create classes. */
  canCreateClasses?: boolean;
  preferences?: Preferences;
  /** False until the current Terms of use are agreed to (components/legal/TermsGate.tsx). */
  termsAccepted?: boolean;
  /** True when they had agreed to an older version, so the popup says the terms changed rather than that they are new. */
  termsAgreedBefore?: boolean;
}

export interface Subject {
  id: string;
  userId: string;
  name: string;
  icon: string | null;
  color: string | null;
  /** Its EduPage code ("MAT"), kept after a rename; classmates' notes and tests are matched by it (or the name). */
  code?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SubjectDetail extends Subject {
  recentNotes: Note[];
  upcomingTasks: Task[];
  recentSessions: ClassSession[];
  schedule: ClassEntity[];
  noteCount: number;
}

export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export interface ClassEntity {
  id: string;
  userId: string;
  subjectId: string;
  weekday: Weekday;
  startTime: string;
  endTime: string;
  room: string | null;
  teacher: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ClassSession {
  id: string;
  userId: string;
  classId: string | null;
  subjectId: string;
  date: string;
  title: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ClassSessionDetail extends ClassSession {
  notes: Note[];
  tasks: Task[];
}

export interface Note {
  id: string;
  userId: string;
  /** null once the note's subject was deleted and the note kept. */
  subjectId: string | null;
  sessionId: string | null;
  title: string;
  date: string;
  contentMarkdown: string;
  /** A Firestore Timestamp as JSON, not a string: read with `toDate` (lib/date.ts). */
  createdAt: ServerTime;
  updatedAt: ServerTime;
  /** Shared notes: who last changed the text (the owner or an editor), and when (ms). */
  lastEditedBy?: { userId: string; email: string | null } | null;
  lastEditedAt?: number;
}

export interface NoteDetail extends Note {
  attachments: Attachment[];
}

export interface Attachment {
  id: string;
  userId: string;
  noteId: string;
  storagePath: string;
  fileName: string;
  fileType: string;
  fileSize: number;
  url: string;
  /** "source": an original photo or PDF the note was made from. "figure": a picture used in the note. Missing on older files (= "source"). */
  purpose?: "source" | "figure";
  /** Pixel size of a figure picture. */
  width?: number;
  height?: number;
  createdAt: string;
}

export type TaskType = "homework" | "exam";
export type ExamKind = "oral" | "quiz" | "major";

export interface Task {
  id: string;
  userId: string;
  subjectId: string | null;
  sessionId: string | null;
  type: TaskType;
  examKind: ExamKind | null;
  title: string;
  description: string | null;
  dueDate: string | null;
  completed: boolean;
  createdAt: string;
  updatedAt: string;
}

export type ScheduleEventStatus = "scheduled" | "cancelled" | "changed";

export interface ScheduleEvent {
  id: string;
  userId: string;
  externalUid: string;
  source: "edupage";
  subjectId: string | null;
  title: string;
  date: string;
  startTime: string;
  endTime: string;
  room: string | null;
  teacher: string | null;
  status: ScheduleEventStatus;
  changeNote: string | null;
  /** The group the lesson is for (EduPage's "J1 1. skupina"), or null for the whole class. */
  group?: string | null;
  /** What EduPage says changed, with what it was before; null when nothing did. */
  changes?: LessonChanges | null;
  /** Missing from EduPage's export but one of your regular classes or part of your usual week. */
  probablyCancelled?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SearchResult {
  type: "subject" | "note" | "class_session" | "task";
  id: string;
  title: string;
  subtitle?: string;
  snippet?: string;
}

export interface ApiError {
  error: {
    code: string;
    message: string;
    details?: Record<string, unknown>;
  };
}

// Sharing a note (backend: services/sharing.service.ts).
export type ShareRole = "viewer" | "editor";
export type LinkAccess = "restricted" | "anyone";
/** What the link shows viewers: the note as it is now, or the version the owner last published. */
export type LinkVersion = "live" | "published";

export interface SharedPerson {
  email: string;
  role: ShareRole;
}

export interface NoteSharing {
  /** The link's id (/s/<token>); null until the note is shared for the first time. */
  token: string | null;
  linkAccess: LinkAccess;
  linkVersion: LinkVersion;
  /** Whether viewers may select, copy and print the text. */
  allowCopy: boolean;
  /** People who may never open the note (not even with an open link) and can't be added. */
  blocked: string[];
  /** People it's shared with see it under their subject with the same code (EduPage code or name). */
  shareSubject: boolean;
  /** Classes, or one group of a class (`group`, named `groupName`), the note is shared with. */
  classes: { classId: string; role: ShareRole; name: string; group?: { questionId: string; answerId: string } | null; groupName?: string | null }[];
  people: SharedPerson[];
  /** The last published version (counted from 1); null until the note is first published. */
  published: { version: number; publishedAt: string; hasChanges: boolean } | null;
}

export interface SharedNote {
  role: "owner" | ShareRole;
  signedIn: boolean;
  owner: { name: string | null; email: string | null };
  /** False: selecting, copying and printing the text are turned off for this person. */
  allowCopy: boolean;
  /** In this account's own notes list (signed in only). */
  saved: boolean;
  /** Reaching you through a class (or one group of it). */
  viaClass: { classId: string; name: string; groupName: string | null } | null;
  /** Your subject it goes under, if any. */
  subjectId: string | null;
  /** "published": the page shows the version the owner published; "live": the note as it is now. */
  showing: LinkVersion;
  /** The version viewers see when the link shows a published one (editors still edit the live note). */
  published: { version: number; publishedAt: string } | null;
  note: {
    id: string;
    title: string;
    date: string;
    contentMarkdown: string;
    updatedAt: string | null;
    attachments: Attachment[];
  };
}

export interface SharedWithMeNote {
  id: string;
  token: string;
  title: string;
  date: string;
  updatedAt: string | null;
  role: ShareRole;
  owner: { name: string | null; email: string | null };
  /** Your subject it goes under; `subjectChosen` when you picked it (or none) yourself. */
  subjectId: string | null;
  subjectChosen: boolean;
}

/** A shared note added to this account's notes list: a bookmark, opened through the same access check. */
export interface SavedSharedNote {
  noteId: string;
  token: string;
  addedAt: string;
  /** "lost": the owner withdrew access or deleted it; the title is the one it had when added. */
  access: "ok" | "lost";
  title: string;
  date: string | null;
  role: ShareRole | null;
  ownerName: string | null;
  /** Your subject it goes under; `subjectChosen` when you picked it (or none) yourself. */
  subjectId: string | null;
  subjectChosen: boolean;
}

export interface AiUsageDay {
  /** School day, YYYY-MM-DD (Europe/Bratislava). */
  day: string;
  units: number;
  requests: number;
}

/**
 * The account's AI allowance, in credits. A test costs 2 to 15 by its size and difficulty, grading
 * 1 to 6 by its written answers, a rewrite 2, anything else 1.
 */
export interface AiUsage {
  perDay: number;
  usedToday: number;
  remainingToday: number;
  requestsToday: number;
  /** When today's allowance starts again (midnight in Bratislava), ISO. */
  resetsAt: string;
  /** Credits that may be used within any `burstWindowMinutes`. */
  burst: number;
  burstWindowMinutes: number;
  usedRecently: number;
  remainingNow: number;
  /** When the oldest request in the window stops counting; null when the window is empty. */
  burstFreesAt: string | null;
  /** The last 14 school days, oldest first, ending today. */
  history: AiUsageDay[];
  costs: { test: { min: number; max: number }; grading: { min: number; max: number }; rewrite: number; other: number };
}

/** A kept earlier version of a shared note (backend services/noteVersions.service.ts). */
export interface NoteVersionSummary {
  id: string;
  /** "before-sharing": as it was when first shared (kept for good); "edit": before someone's editing session; "before-restore": before a restore. */
  kind: "before-sharing" | "edit" | "before-restore" | "before-undo";
  title: string;
  /** Who made this version's text; null: the owner, before edits were tracked. */
  editedBy: { userId: string; email: string | null } | null;
  at: string;
  length: number | null;
}

export interface NoteVersion extends Omit<NoteVersionSummary, "length"> {
  contentMarkdown: string;
}

// Classes (backend services/classGroups.service.ts; "class groups" in the code).
export type ClassRole = "admin" | "member";

export interface ClassSummary {
  id: string;
  name: string;
  role: ClassRole;
  memberCount: number;
  maxMembers: number;
  suspended: boolean;
}

export interface ClassMember {
  userId: string;
  /** Only the admin (and you, for yourself) sees addresses. */
  email: string | null;
  name: string | null;
  role: ClassRole;
  joinedAt: string;
}

export interface ClassDetail extends ClassSummary {
  adminId: string;
  suspendedReason: string | null;
  members: ClassMember[];
  /** Only for the class admin. */
  invite: { code: string; enabled: boolean; signupsLeft: number } | null;
}

export interface ClassNote {
  id: string;
  token: string;
  title: string;
  date: string;
  updatedAt: string | null;
  role: "owner" | ShareRole;
  mine: boolean;
  owner: { name: string | null; email: string | null };
  /** Shared with one group of the class ("German group: 1") rather than all of it. */
  group?: string | null;
}

export interface InvitePreview {
  classId: string;
  className: string;
  memberCount: number;
  maxMembers: number;
  /** Why it can't be used now, if it can't. */
  unavailable: "off" | "full" | null;
  canSignUp: boolean;
  alreadyMember: boolean;
}

/** A lesson's changes as EduPage lists them: what the subject, room or teacher was before. */
export interface LessonChanges {
  title?: string;
  room?: string;
  teacher?: string;
}

// A class's groups: questions members answer (backend services/classQuestions.service.ts).
export interface ClassAnswer {
  id: string;
  label: string;
}
/** A question of a class's groups ("Second language"); each answer is a group of the class. */
export interface ClassQuestion {
  id: string;
  label: string;
  answers: ClassAnswer[];
  /** A follow-up, asked only when an earlier question got this answer. */
  showIf?: { questionId: string; answerId: string } | null;
}
/** A class's groups: its questions and your answers; for the admin also everyone's. */
export interface ClassGroups {
  allowSkip: boolean;
  welcome: string | null;
  questions: ClassQuestion[];
  myAnswers: Record<string, string>;
  /** Questions you haven't answered yet. */
  unanswered: string[];
  /** For the admin: everyone's answers. */
  memberAnswers: { userId: string; email: string; name: string | null; answers: Record<string, string> }[] | null;
  /** For the admin: how many members haven't answered every question they're asked. */
  unansweredMembers: number | null;
  /** Names of the people in each group ("questionId:answerId"). */
  groupMembers: Record<string, string[]>;
}
