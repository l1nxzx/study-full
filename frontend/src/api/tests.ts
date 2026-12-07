import { apiClient } from "./client";

export type TestDifficulty = "easy" | "medium" | "hard" | "very_hard";
export type TestThinking = "recall" | "understanding" | "deep";
export type TestLogic = "low" | "medium" | "high";

export interface TestSettings {
  difficulty: TestDifficulty;
  thinking: TestThinking;
  logic: TestLogic;
  durationMinutes: number;
  instructions?: string;
  /** The student's own number of questions; null or absent means it's worked out from the settings. */
  questionCount?: number | null;
  /** How many of the questions are multiple choice (A-D); the rest are written. */
  choiceQuestions?: number;
}

export type QuestionFormat = "written" | "choice";

export interface TestQuestion {
  id: string;
  prompt: string;
  points: number;
  estimatedMinutes: number;
  topic: string;
  /** The kind of thinking the question was planned for; null on older tests. */
  kind?: "recall" | "understanding" | "deep" | null;
  /** A problem to reason through rather than a plain written answer. */
  problem?: boolean;
  /** "written" on tests made before multiple choice existed. */
  format?: QuestionFormat;
  /** Multiple choice: the four options, A to D. The answer is stored as the letter. */
  options?: string[];
  /** Only present once the attempt has been graded. */
  modelAnswer?: string;
  criteria?: string[];
  /** Multiple choice, once graded: the index of the correct option. */
  correctOption?: number;
}

export type AttemptStatus = "in_progress" | "grading" | "submitted" | "graded";

export interface TestAttemptSummary {
  id: string;
  testId: string;
  status: AttemptStatus;
  startedAt: string;
  updatedAt: string;
  submittedAt: string | null;
  gradedAt: string | null;
  elapsedSeconds: number;
  answeredCount: number;
  totalPoints: number;
  awardedPoints: number | null;
  percent: number | null;
  gradingError: string | null;
}

export type TestStatus = "generating" | "ready" | "failed";

export interface TestSummary {
  id: string;
  /** Tests are written in the background: "generating" until the questions are in. */
  status: TestStatus;
  generationError: string | null;
  generationStartedAt: string | null;
  plannedQuestionCount: number;
  /** Empty while the AI hasn't named a test that was given no title. */
  title: string;
  subjectId: string | null;
  noteIds: string[];
  noteTitles: string[];
  settings: TestSettings;
  questionCount: number;
  totalPoints: number;
  estimatedMinutes: number;
  createdAt: string;
}

export interface TestListItem extends TestSummary {
  attemptCount: number;
  gradedCount: number;
  bestPercent: number | null;
  lastPercent: number | null;
  openAttemptId: string | null;
  lastActivityAt: string;
}

export interface TestDetail extends TestSummary {
  questions: TestQuestion[];
  attempts: TestAttemptSummary[];
}

export interface QuestionGrade {
  id: string;
  awarded: number;
  max: number;
  feedback: string;
  correctAnswer: string;
  toLearn: string;
}

export interface TestAttempt extends TestAttemptSummary {
  answers: Record<string, string>;
  grading: { results: QuestionGrade[]; summary: string; strengths: string[]; toReview: string[] } | null;
  test: TestSummary & { questions: TestQuestion[] };
}

export function listTests() {
  return apiClient.get<TestListItem[]>("/tests").then((r) => r.data);
}

export function getTest(id: string) {
  return apiClient.get<TestDetail>(`/tests/${id}`).then((r) => r.data);
}

// Returns at once with status "generating"; the questions are written in the background.
export function createTest(input: { noteIds: string[]; title?: string; settings: TestSettings }) {
  return apiClient.post<TestDetail>("/tests", input).then((r) => r.data);
}

// Writes a test that failed (or was cut off) again with the same notes and settings.
export function retryTest(id: string) {
  return apiClient.post<TestDetail>(`/tests/${id}/retry`).then((r) => r.data);
}

export function deleteTest(id: string) {
  return apiClient.delete(`/tests/${id}`);
}

export function startAttempt(testId: string) {
  return apiClient.post<TestAttempt>(`/tests/${testId}/attempts`).then((r) => r.data);
}

export function getAttempt(id: string) {
  return apiClient.get<TestAttempt>(`/test-attempts/${id}`).then((r) => r.data);
}

export function saveAnswers(id: string, answers: Record<string, string>, elapsedSeconds?: number) {
  return apiClient.patch<TestAttemptSummary>(`/test-attempts/${id}`, { answers, elapsedSeconds }).then((r) => r.data);
}

export function submitAttempt(id: string, answers?: Record<string, string>, elapsedSeconds?: number) {
  return apiClient
    .post<TestAttempt>(`/test-attempts/${id}/submit`, answers ? { answers, elapsedSeconds } : {}, { timeout: 300_000 })
    .then((r) => r.data);
}

// Grades a graded attempt again from the same answers; the new result replaces the old one.
export function regradeAttempt(id: string) {
  return apiClient.post<TestAttempt>(`/test-attempts/${id}/regrade`, {}, { timeout: 300_000 }).then((r) => r.data);
}

export function deleteAttempt(id: string) {
  return apiClient.delete(`/test-attempts/${id}`);
}
