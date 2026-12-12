import { db } from "../config/firebase";
import { AppError } from "../utils/AppError";
import { stripForTesting } from "../utils/noteMarkup";
import type { CreateTestInput, SaveTestAnswersInput } from "../models/test.model";
import * as aiService from "./openai.service";
import { getReadableNote, noteAccessFor } from "./sharing.service";
import { activeClassIds } from "./classGroups.service";
import { getConfig as getClassQuestions, groupKey, groupLabel, groupsOf } from "./classQuestions.service";
import type { AuthPayload } from "../types";
import { userCache } from "../utils/userCache";
import { invalidateStatsAnswers } from "../utils/statsCache";
import { isHiddenOwner, refreshHiddenOwners } from "../utils/hiddenOwners";
import { gradingCredits, planTest, testWritingCredits } from "./testPlan";

const testsCollection = db.collection("tests");
const groupsCollection = db.collection("classGroups");
const usersCollection = db.collection("users");

// Class tests: a test can be shared with classes its author is in (`sharedClassIds`); everyone in
// such a class (not suspended) can take it, each with their own attempts, grades and credits. Only
// the author can write it again, share it or delete it. `noteKey` (the note ids, sorted) finds a
// class test on the same notes, so nobody writes a second one by accident.
function noteKeyOf(noteIds: string[]) {
  return [...noteIds].sort().join(",");
}
const attemptsCollection = db.collection("testAttempts");

// The list of tests (with their try counts), kept in memory until a test or a try is written.
const testsCache = userCache<any[]>(invalidateStatsAnswers);

export function invalidateTests(userId: string): void {
  testsCache.invalidate(userId);
}

// A grading run that hasn't finished after this long is treated as abandoned (e.g. the
// server restarted mid-request), so the attempt can be graded again.
const GRADING_STALE_MS = 4 * 60 * 1000;
// Writing a test runs in the background after the request returns. One that hasn't finished
// after this long was cut off (e.g. the server restarted) and is reported as failed.
const GENERATION_STALE_MS = 8 * 60 * 1000;

type TestStatus = "generating" | "ready" | "failed";

interface StoredQuestion {
  id: string;
  prompt: string;
  points: number;
  estimatedMinutes: number;
  topic: string;
  modelAnswer: string;
  criteria: string[];
  // From the test plan; missing on tests made before it existed.
  kind?: "recall" | "understanding" | "deep";
  problem?: boolean;
  // Missing on tests made before multiple choice existed: those are all written.
  format?: "written" | "choice";
  // Multiple choice only: the four options (A-D in this order) and the index of the correct one.
  options?: string[];
  correctOption?: number;
}

const LETTERS = ["A", "B", "C", "D"];

const isChoice = (q: StoredQuestion) => q.format === "choice" && Array.isArray(q.options) && typeof q.correctOption === "number";

/** Written questions that have an answer, the only ones the AI grades. */
function writtenAnswered(questions: StoredQuestion[], answers: Record<string, string>) {
  return questions.filter((q) => !isChoice(q) && (answers[q.id] ?? "").trim());
}

export interface QuestionGrade {
  id: string;
  awarded: number;
  max: number;
  feedback: string;
  correctAnswer: string;
  toLearn: string;
}

function nowIso() {
  return new Date().toISOString();
}

// Model answers and criteria stay on the server until the attempt has been graded.
function publicQuestion(q: StoredQuestion, reveal: boolean) {
  const base = {
    id: q.id,
    prompt: q.prompt,
    points: q.points,
    estimatedMinutes: q.estimatedMinutes,
    topic: q.topic,
    kind: q.kind ?? null,
    problem: q.problem ?? false,
    format: isChoice(q) ? ("choice" as const) : ("written" as const),
    ...(isChoice(q) ? { options: q.options } : {}),
  };
  return reveal
    ? { ...base, modelAnswer: q.modelAnswer, criteria: q.criteria, ...(isChoice(q) ? { correctOption: q.correctOption } : {}) }
    : base;
}

function attemptSummary(id: string, data: FirebaseFirestore.DocumentData) {
  return {
    id,
    testId: data.testId,
    status: data.status as "in_progress" | "grading" | "submitted" | "graded",
    startedAt: data.startedAt,
    updatedAt: data.updatedAt,
    submittedAt: data.submittedAt ?? null,
    gradedAt: data.gradedAt ?? null,
    elapsedSeconds: data.elapsedSeconds ?? 0,
    answeredCount: Object.values((data.answers ?? {}) as Record<string, string>).filter((a) => a.trim()).length,
    totalPoints: data.totalPoints ?? 0,
    awardedPoints: data.awardedPoints ?? null,
    percent: data.percent ?? null,
    gradingError: data.gradingError ?? null,
  };
}

// Tests made before background writing existed have no status: they are ready.
function testState(data: FirebaseFirestore.DocumentData): { status: TestStatus; generationError: string | null } {
  const status = (data.status ?? "ready") as TestStatus;
  if (status === "generating" && Date.now() - Date.parse(data.generationStartedAt ?? 0) > GENERATION_STALE_MS) {
    return { status: "failed", generationError: "Writing the test was interrupted." };
  }
  return { status, generationError: status === "failed" ? (data.generationError ?? "Writing the test failed.") : null };
}

function testSummary(id: string, data: FirebaseFirestore.DocumentData) {
  return {
    id,
    ...testState(data),
    generationStartedAt: data.generationStartedAt ?? null,
    plannedQuestionCount: data.plannedQuestionCount ?? (data.questions ?? []).length,
    title: data.title,
    subjectId: data.subjectId ?? null,
    noteIds: data.noteIds,
    noteTitles: data.noteTitles ?? [],
    settings: data.settings,
    questionCount: (data.questions ?? []).length,
    totalPoints: data.totalPoints,
    estimatedMinutes: data.estimatedMinutes,
    createdAt: data.createdAt,
  };
}

async function getOwnedTest(userId: string, id: string) {
  const doc = await testsCollection.doc(id).get();
  if (!doc.exists || doc.data()?.userId !== userId) throw AppError.notFound("test");
  return doc;
}

type ClassGroupRef = { questionId: string; answerId: string };

/**
 * Whether a test shared with this class reaches the person: the whole class, or (`sharedGroups`)
 * only one group of it (an answer to one of the class's questions) they're in.
 */
function groupAllows(data: FirebaseFirestore.DocumentData, classId: string, groups: Map<string, Set<string>>): boolean {
  const group = (data.sharedGroups ?? {})[classId] as ClassGroupRef | undefined;
  return !group || Boolean(groups.get(classId)?.has(groupKey(group.questionId, group.answerId)));
}

async function reachesUser(data: FirebaseFirestore.DocumentData, userId: string): Promise<string[]> {
  const shared = (data.sharedClassIds ?? []) as string[];
  if (!shared.length) return [];
  const [mine, groups] = await Promise.all([activeClassIds(userId), groupsOf(userId)]);
  return shared.filter((c) => mine.includes(c) && groupAllows(data, c, groups));
}

async function checkGroup(classId: string, group: ClassGroupRef | null | undefined) {
  if (!group) return;
  const q = (await getClassQuestions(classId)).questions.find((x) => x.id === group.questionId);
  if (!q || !q.answers.some((a) => a.id === group.answerId)) throw AppError.badRequest("This group isn't in the class anymore.", "NO_GROUP");
}

/** The author's test, or a ready class test shared with a class (or a group of one) this person is in. */
async function getReadableTest(userId: string, id: string) {
  const doc = await testsCollection.doc(id).get();
  const data = doc.data();
  if (!doc.exists || !data) throw AppError.notFound("test");
  if (data.userId === userId) return doc;
  await refreshHiddenOwners();
  if (isHiddenOwner(data.userId)) throw AppError.notFound("test");
  if (testState(data).status === "ready" && (await reachesUser(data, userId)).length) return doc;
  throw AppError.notFound("test");
}

/** A test an attempt belongs to: whoever started an attempt can always finish and read it. */
async function testOfAttempt(testId: string) {
  const doc = await testsCollection.doc(testId).get();
  if (!doc.exists) throw AppError.notFound("test");
  return doc;
}

/** Names of the classes a test is shared with, and its author, for the test pages. */
async function sharingInfo(data: FirebaseFirestore.DocumentData) {
  const ids = (data.sharedClassIds ?? []) as string[];
  const [classDocs, author] = await Promise.all([
    ids.length ? db.getAll(...ids.map((id) => groupsCollection.doc(id))) : Promise.resolve([]),
    usersCollection.doc(data.userId).get(),
  ]);
  const groups = (data.sharedGroups ?? {}) as Record<string, ClassGroupRef>;
  return {
    sharedWith: await Promise.all(
      classDocs
        .filter((d) => d.exists)
        .map(async (d) => ({
          id: d.id,
          name: d.data()!.name as string,
          // Only one group of the class ("German group: 1"), or null for all of it.
          groupName: groups[d.id] ? await groupLabel(d.id, groups[d.id].questionId, groups[d.id].answerId) : null,
        }))
    ),
    author: { name: (author.data()?.name as string | undefined) ?? null, email: (author.data()?.email as string | undefined) ?? null },
  };
}

async function getOwnedAttempt(userId: string, id: string) {
  const doc = await attemptsCollection.doc(id).get();
  if (!doc.exists || doc.data()?.userId !== userId) throw AppError.notFound("attempt");
  return doc;
}

async function listAttemptDocs(userId: string) {
  const snapshot = await attemptsCollection.where("userId", "==", userId).get();
  return snapshot.docs;
}

export function listTests(userId: string) {
  return testsCache.get(userId, async () => {
    const [testsSnap, attemptDocs] = await Promise.all([
      testsCollection.where("userId", "==", userId).get(),
      listAttemptDocs(userId),
    ]);
    const attemptsByTest = new Map<string, ReturnType<typeof attemptSummary>[]>();
    for (const doc of attemptDocs) {
      const a = attemptSummary(doc.id, doc.data());
      const list = attemptsByTest.get(a.testId) ?? [];
      list.push(a);
      attemptsByTest.set(a.testId, list);
    }
    // Class tests you took (someone else's test): listed with yours, marked as from a class.
    const own = new Set(testsSnap.docs.map((d) => d.id));
    const takenIds = [...attemptsByTest.keys()].filter((id) => !own.has(id));
    const taken = takenIds.length ? (await db.getAll(...takenIds.map((id) => testsCollection.doc(id)))).filter((d) => d.exists) : [];
    return [...testsSnap.docs, ...taken]
      .map((doc) => {
        const attempts = (attemptsByTest.get(doc.id) ?? []).sort((a, b) => String(b.startedAt).localeCompare(String(a.startedAt)));
        const graded = attempts.filter((a) => a.status === "graded");
        return {
          ...testSummary(doc.id, doc.data()!),
          fromClass: doc.data()!.userId !== userId,
          attemptCount: attempts.length,
          gradedCount: graded.length,
          bestPercent: graded.length ? Math.max(...graded.map((a) => a.percent ?? 0)) : null,
          lastPercent: graded[0]?.percent ?? null,
          openAttemptId: attempts.find((a) => a.status !== "graded")?.id ?? null,
          lastActivityAt: attempts[0]?.updatedAt ?? doc.data()!.createdAt,
        };
      })
      .sort((a, b) => String(b.lastActivityAt).localeCompare(String(a.lastActivityAt)));
  });
}

export async function getTest(userId: string, id: string) {
  const doc = await getReadableTest(userId, id);
  const data = doc.data()!;
  const info = await sharingInfo(data);
  const attemptsSnap = await attemptsCollection.where("userId", "==", userId).where("testId", "==", id).get();
  const attempts = attemptsSnap.docs
    .map((d) => attemptSummary(d.id, d.data()))
    .sort((a, b) => String(b.startedAt).localeCompare(String(a.startedAt)));
  // How each of its notes opens for you (someone taking a class test may not be able to open them).
  const access = await noteAccessFor(userId, (data.noteIds ?? []) as string[]);
  return {
    ...testSummary(doc.id, data),
    questions: (data.questions as StoredQuestion[]).map((q) => publicQuestion(q, false)),
    noteAccess: ((data.noteIds ?? []) as string[]).map((id) => access.get(id) ?? { kind: "none" as const, token: null }),
    attempts,
    // Whether this is your own test (you can share, write again or delete it), and who it is shared with.
    mine: data.userId === userId,
    sharedWith: info.sharedWith,
    author: data.userId === userId ? null : info.author,
  };
}

// Your own notes, or notes shared with you (a class's notes, for a class test).
async function loadNotes(user: Pick<AuthPayload, "userId" | "email">, noteIds: string[]) {
  return Promise.all(noteIds.map((id) => getReadableNote(user as AuthPayload, id)));
}

// Stores the test at once as "generating" and writes its questions in the background, so
// leaving the page (or closing the app) doesn't lose it; the test pages poll its status.
export function createTest(user: AuthPayload, input: CreateTestInput) {
  const userId = user.userId;
  return testsCache.afterWrite(userId, async () => {
    const notes = await loadNotes(user, input.noteIds);
    if (input.shareWithClassId && !(await activeClassIds(userId)).includes(input.shareWithClassId)) {
      throw AppError.badRequest("You can only share a test with a class you're in.", "NOT_IN_CLASS");
    }
    if (input.shareWithClassId) await checkGroup(input.shareWithClassId, input.shareWithGroup);
    const slots = planTest(input.settings);
    // Subjects are the author's own; shared notes have none of theirs.
    const subjectIds = [...new Set(notes.filter((n) => n.userId === userId).map((n) => n.subjectId).filter(Boolean))];
    const docRef = testsCollection.doc();
    const now = nowIso();
    const payload = {
      userId,
      title: input.title || "",
      subjectId: subjectIds.length === 1 ? subjectIds[0] : null,
      noteIds: input.noteIds,
      noteKey: noteKeyOf(input.noteIds),
      noteTitles: notes.map((n) => n.title),
      creatorEmail: user.email,
      sharedClassIds: input.shareWithClassId ? [input.shareWithClassId] : [],
      sharedGroups: input.shareWithClassId && input.shareWithGroup ? { [input.shareWithClassId]: input.shareWithGroup } : {},
      sharedAt: input.shareWithClassId ? { [input.shareWithClassId]: now } : {},
      settings: input.settings,
      questions: [],
      plannedQuestionCount: slots.length,
      totalPoints: slots.reduce((sum, q) => sum + q.points, 0),
      estimatedMinutes: input.settings.durationMinutes,
      status: "generating",
      generationStartedAt: now,
      generationError: null,
      createdAt: now,
    };
    await docRef.set(payload);
    void writeTest(userId, docRef.id, now);
    return { ...testSummary(docRef.id, payload), questions: [], attempts: [] };
  });
}

// Writes the questions of a "generating" test. Never throws: a failure is stored on the test.
// `run` identifies this run, so a run that was superseded (retried) or whose test was deleted
// doesn't write anything.
function writeTest(userId: string, testId: string, run: string) {
  return testsCache.afterWrite(userId, async () => {
    const ref = testsCollection.doc(testId);
    const stillCurrent = async () => {
      const doc = await ref.get();
      return doc.exists && doc.data()!.generationStartedAt === run;
    };
    try {
      const data = (await ref.get()).data();
      if (!data) return;
      const notes = await loadNotes({ userId, email: data.creatorEmail ?? "" }, data.noteIds);
      const generated = await aiService.generateTest(
        notes.map((n) => ({ title: n.title, contentMarkdown: stripForTesting(n.contentMarkdown) })),
        data.settings
      );
      const questions: StoredQuestion[] = generated.questions.map((q, i) => ({
        id: `q${i + 1}`,
        prompt: q.prompt,
        points: q.points,
        estimatedMinutes: Math.round(q.estimatedMinutes * 2) / 2,
        topic: q.topic,
        modelAnswer: q.modelAnswer,
        criteria: q.criteria,
        kind: q.kind,
        problem: q.problem,
        format: q.format,
        ...(q.options ? { options: q.options, correctOption: q.correctOption } : {}),
      }));
      if (!(await stillCurrent())) return;
      await ref.update({
        title: data.title || generated.title,
        questions,
        totalPoints: questions.reduce((sum, q) => sum + q.points, 0),
        estimatedMinutes: Math.round(questions.reduce((sum, q) => sum + q.estimatedMinutes, 0)),
        status: "ready",
        generationError: null,
        generatedAt: nowIso(),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Writing the test failed.";
      try {
        if (await stillCurrent()) await ref.update({ status: "failed", generationError: message });
      } catch {
        // The test is gone or the database is unreachable; nothing left to record.
      }
    }
  });
}

// Writes a failed (or cut-off) test again with the same notes and settings.
export function retryTest(userId: string, id: string) {
  return testsCache.afterWrite(userId, async () => {
    const doc = await getOwnedTest(userId, id);
    const { status } = testState(doc.data()!);
    if (status !== "failed") throw AppError.conflict("This test isn't waiting to be written again.", "TEST_NOT_FAILED");
    const run = nowIso();
    await doc.ref.update({ status: "generating", generationStartedAt: run, generationError: null });
    void writeTest(userId, id, run);
    return getTest(userId, id);
  });
}

export function deleteTest(userId: string, id: string) {
  return testsCache.afterWrite(userId, async () => {
    const doc = await getOwnedTest(userId, id);
    const attempts = await attemptsCollection.where("userId", "==", userId).where("testId", "==", id).get();
    const batch = db.batch();
    attempts.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(doc.ref);
    await batch.commit();
  });
}

// Returns the test's unfinished attempt if there is one (so a refresh or a second device
// picks up where you left off), otherwise starts a new one.
export function startAttempt(userId: string, testId: string) {
  return testsCache.afterWrite(userId, async () => {
    const test = await getReadableTest(userId, testId);
    if (testState(test.data()!).status !== "ready") {
      throw AppError.conflict("This test is still being written.", "TEST_NOT_READY");
    }
    const existing = await attemptsCollection.where("userId", "==", userId).where("testId", "==", testId).get();
    const open = existing.docs.find((d) => d.data().status !== "graded");
    if (open) return getAttempt(userId, open.id);

    const now = nowIso();
    const docRef = attemptsCollection.doc();
    await docRef.set({
      userId,
      testId,
      // A class test carries its author's subject, not yours.
      subjectId: test.data()!.userId === userId ? (test.data()!.subjectId ?? null) : null,
      noteIds: test.data()!.noteIds,
      status: "in_progress",
      answers: {},
      elapsedSeconds: 0,
      totalPoints: test.data()!.totalPoints,
      startedAt: now,
      updatedAt: now,
    });
    return getAttempt(userId, docRef.id);
  });
}

export async function getAttempt(userId: string, id: string) {
  const doc = await getOwnedAttempt(userId, id);
  const data = doc.data()!;
  const testDoc = await testOfAttempt(data.testId);
  const test = testDoc.data()!;
  const graded = data.status === "graded";
  return {
    ...attemptSummary(doc.id, data),
    answers: (data.answers ?? {}) as Record<string, string>,
    grading: graded ? data.grading : null,
    test: {
      ...testSummary(testDoc.id, test),
      questions: (test.questions as StoredQuestion[]).map((q) => publicQuestion(q, graded)),
    },
  };
}

export function saveAnswers(userId: string, id: string, input: SaveTestAnswersInput) {
  return testsCache.afterWrite(userId, async () => {
    const doc = await getOwnedAttempt(userId, id);
    const data = doc.data()!;
    if (data.status !== "in_progress") {
      throw AppError.conflict("This attempt has already been submitted.", "ATTEMPT_SUBMITTED");
    }
    const patch = {
      answers: input.answers,
      ...(input.elapsedSeconds !== undefined ? { elapsedSeconds: Math.max(data.elapsedSeconds ?? 0, input.elapsedSeconds) } : {}),
      updatedAt: nowIso(),
    };
    await doc.ref.update(patch);
    return attemptSummary(doc.id, { ...data, ...patch });
  });
}

type GradedResult = Awaited<ReturnType<typeof aiService.gradeTest>>["results"][number];

// Points for one answer. The grader lists, per criterion, the part of the answer that meets it;
// when every criterion is met and nothing in the answer is wrong, the answer gets full points
// whatever number the model put down, so a correct answer can't lose points to a slip.
export function finalAward(q: { points: number }, r: GradedResult) {
  const allMet = r.checks.length > 0 && r.checks.every((c) => c.status === "met") && r.errors.length === 0;
  if (allMet) return { awarded: q.points, toLearn: "" };
  return { awarded: Math.min(q.points, Math.max(0, roundToHalf(r.awarded))), toLearn: r.toLearn };
}

function roundToHalf(n: number) {
  return Math.round(n * 2) / 2;
}

// Submitting locks the answers and grades them. If grading fails (AI unavailable, bad
// response), the attempt stays locked with an error and can simply be submitted again.
// Hands in an attempt and grades it. With `regrade`, an already graded attempt is graded again
// from the same answers. It stays "graded" (with its earlier result) until the new grade is
// written, so a failed or interrupted regrade changes nothing.
export function submitAttempt(userId: string, id: string, input?: SaveTestAnswersInput, options: { regrade?: boolean } = {}) {
  return testsCache.afterWrite(userId, async () => {
    const doc = await getOwnedAttempt(userId, id);
    const data = doc.data()!;

    if (options.regrade && data.status !== "graded") {
      throw AppError.conflict("Only a graded test can be graded again.", "ATTEMPT_NOT_GRADED");
    }
    if (data.status === "graded" && !options.regrade) return getAttempt(userId, id);
    if (data.status === "grading" && Date.now() - Date.parse(data.gradingStartedAt ?? 0) < GRADING_STALE_MS) {
      throw AppError.conflict("This test is already being graded.", "ATTEMPT_GRADING");
    }

    const answers: Record<string, string> = data.status === "in_progress" && input ? input.answers : data.answers ?? {};
    const now = nowIso();
    if (!options.regrade) {
      await doc.ref.update({
        answers,
        status: "grading",
        gradingStartedAt: now,
        submittedAt: data.submittedAt ?? now,
        updatedAt: now,
        ...(input?.elapsedSeconds !== undefined ? { elapsedSeconds: Math.max(data.elapsedSeconds ?? 0, input.elapsedSeconds) } : {}),
      });
    }

    try {
      const testDoc = await testOfAttempt(data.testId);
      const test = testDoc.data()!;
      const questions = test.questions as StoredQuestion[];
      const answered = writtenAnswered(questions, answers);

      // Multiple choice is marked here, in code: full points for the right letter, none otherwise.
      const choiceGrades = new Map<string, QuestionGrade>();
      for (const q of questions.filter(isChoice)) {
        const picked = LETTERS.indexOf((answers[q.id] ?? "").trim().toUpperCase());
        const right = picked === q.correctOption;
        choiceGrades.set(q.id, {
          id: q.id,
          awarded: right ? q.points : 0,
          max: q.points,
          feedback: picked < 0 ? "" : q.modelAnswer,
          correctAnswer: `${LETTERS[q.correctOption!]}) ${q.options![q.correctOption!]}`,
          toLearn: "",
        });
      }
      const preGraded = questions
        .filter((q) => choiceGrades.has(q.id) && (answers[q.id] ?? "").trim())
        .map((q) => {
          const g = choiceGrades.get(q.id)!;
          return { topic: q.topic, question: q.prompt, maxPoints: g.max, awarded: g.awarded, feedback: g.awarded === g.max ? "Správne." : "Nesprávne." };
        });

      let aiResult: Awaited<ReturnType<typeof aiService.gradeTest>> | null = null;
      if (answered.length > 0) {
        // Read as the test's author: a class test's notes may be ones only its author can open.
        const notes = await loadNotes({ userId: test.userId, email: test.creatorEmail ?? "" }, test.noteIds).catch(() => []);
        aiResult = await aiService.gradeTest(
          notes.map((n) => ({ title: n.title, contentMarkdown: stripForTesting(n.contentMarkdown) })),
          answered.map((q) => ({ ...q, answer: answers[q.id] })),
          preGraded
        );
      }

      const byId = new Map((aiResult?.results ?? []).map((r) => [r.id, r]));
      const results: QuestionGrade[] = questions.map((q) => {
        const answer = (answers[q.id] ?? "").trim();
        const choice = choiceGrades.get(q.id);
        if (choice) return choice;
        const r = byId.get(q.id);
        if (!answer) {
          return { id: q.id, awarded: 0, max: q.points, feedback: "", correctAnswer: q.modelAnswer, toLearn: "" };
        }
        if (!r) {
          throw AppError.serviceUnavailable("The AI skipped some answers while grading. Please try again.", "AI_BAD_RESPONSE");
        }
        return {
          id: q.id,
          ...finalAward(q, r),
          max: q.points,
          feedback: r.feedback,
          correctAnswer: r.correctAnswer || q.modelAnswer,
        };
      });

      const awardedPoints = results.reduce((sum, r) => sum + r.awarded, 0);
      const totalPoints = questions.reduce((sum, q) => sum + q.points, 0);
      const grading = {
        results,
        summary: aiResult?.summary ?? "",
        strengths: aiResult?.strengths ?? [],
        // Without written answers no AI ran: review what lost points.
        toReview: aiResult?.toReview ?? [...new Set(questions.filter((q) => (results.find((r) => r.id === q.id)?.awarded ?? 0) < q.points).map((q) => q.topic).filter(Boolean))],
      };
      const gradedAt = nowIso();
      await doc.ref.update({
        status: "graded",
        grading,
        awardedPoints,
        totalPoints,
        percent: totalPoints ? Math.round((awardedPoints / totalPoints) * 1000) / 10 : 0,
        gradedAt,
        gradingError: null,
        updatedAt: gradedAt,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Grading failed";
      if (!options.regrade) await doc.ref.update({ status: "submitted", gradingError: message, updatedAt: nowIso() });
      throw err;
    }

    return getAttempt(userId, id);
  });
}

export function deleteAttempt(userId: string, id: string) {
  return testsCache.afterWrite(userId, async () => {
    const doc = await getOwnedAttempt(userId, id);
    await doc.ref.delete();
  });
}

// ---- Credits, worked out before the request reaches the AI (routes pass these to aiLimit) ----

/** Credits to write a test with these settings from this many notes. */
export function creditsToWrite(input: CreateTestInput) {
  return testWritingCredits(input.settings, input.noteIds.length);
}

/** Credits to write a failed test again: the same as writing it the first time. */
export async function creditsToRetry(userId: string, testId: string) {
  const doc = await testsCollection.doc(testId).get();
  const data = doc.data();
  if (!data || data.userId !== userId) return 0; // the request then fails as not found, uncounted
  return testWritingCredits(data.settings, (data.noteIds ?? []).length);
}

/**
 * Credits to grade an attempt: by the written answers the AI has to read (multiple choice is
 * free). `answers` are the ones handed in with the request, if any.
 */
export async function creditsToGrade(userId: string, attemptId: string, answers?: Record<string, string>, regrade = false) {
  const attempt = await attemptsCollection.doc(attemptId).get();
  const data = attempt.data();
  if (!data || data.userId !== userId) return 0;
  // Handing in an attempt that is already graded just returns the grade: nothing to pay for.
  if (data.status === "graded" && !regrade) return 0;
  const test = await testsCollection.doc(data.testId).get();
  const testData = test.data();
  // Your attempt, on your test or a class test: either way the grading is paid from your credits.
  if (!testData) return 0;
  const given = data.status === "in_progress" && answers ? answers : (data.answers ?? {});
  return gradingCredits(writtenAnswered((testData.questions ?? []) as StoredQuestion[], given).length);
}

// ---- Class tests ----

/** Shares your test with a class you're in, or with one group of it. */
export function shareTest(userId: string, testId: string, classId: string, group?: ClassGroupRef | null) {
  return testsCache.afterWrite(userId, async () => {
    const doc = await getOwnedTest(userId, testId);
    if (!(await activeClassIds(userId)).includes(classId)) throw AppError.badRequest("You can only share a test with a class you're in.", "NOT_IN_CLASS");
    await checkGroup(classId, group);
    const ids = new Set((doc.data()!.sharedClassIds ?? []) as string[]);
    ids.add(classId);
    const groups = { ...((doc.data()!.sharedGroups ?? {}) as Record<string, ClassGroupRef>) };
    if (group) groups[classId] = group;
    else delete groups[classId];
    const sharedAt = { ...((doc.data()!.sharedAt ?? {}) as Record<string, string>) };
    sharedAt[classId] ??= new Date().toISOString();
    await doc.ref.update({ sharedClassIds: [...ids], sharedGroups: groups, sharedAt, noteKey: noteKeyOf(doc.data()!.noteIds ?? []) });
    return getTest(userId, testId);
  });
}

/** Stops sharing it: members keep the attempts they already made, but can't start new ones. */
export function unshareTest(userId: string, testId: string, classId: string) {
  return testsCache.afterWrite(userId, async () => {
    const doc = await getOwnedTest(userId, testId);
    const groups = { ...((doc.data()!.sharedGroups ?? {}) as Record<string, ClassGroupRef>) };
    delete groups[classId];
    await doc.ref.update({ sharedClassIds: ((doc.data()!.sharedClassIds ?? []) as string[]).filter((c) => c !== classId), sharedGroups: groups });
    return getTest(userId, testId);
  });
}

async function authorNames(ids: string[]) {
  const unique = [...new Set(ids)];
  const docs = unique.length ? await db.getAll(...unique.map((id) => usersCollection.doc(id))) : [];
  return new Map(docs.map((d) => [d.id, (d.data()?.name as string | undefined) ?? (d.data()?.email as string | undefined) ?? "Someone"]));
}

/** The ready tests shared with a class, with how you did on each (only your own results). */
export async function listClassTests(user: AuthPayload, classId: string) {
  if (!(await activeClassIds(user.userId)).includes(classId)) throw AppError.notFound("class");
  const [snap, attemptDocs, groups] = await Promise.all([
    testsCollection.where("sharedClassIds", "array-contains", classId).get(),
    listAttemptDocs(user.userId),
    groupsOf(user.userId),
  ]);
  // Ready, and shared with the whole class or a group of it you're in (your own always).
  await refreshHiddenOwners();
  const ready = snap.docs.filter((d) => testState(d.data()).status === "ready" && (d.data().userId === user.userId || (!isHiddenOwner(d.data().userId) && groupAllows(d.data(), classId, groups))));
  const names = await authorNames(ready.map((d) => d.data().userId));
  const groupNames = new Map<string, string | null>();
  for (const d of ready) {
    const g = (d.data().sharedGroups ?? {})[classId] as ClassGroupRef | undefined;
    groupNames.set(d.id, g ? await groupLabel(classId, g.questionId, g.answerId) : null);
  }
  return ready
    .map((d) => {
      const mineAttempts = attemptDocs.map((a) => attemptSummary(a.id, a.data())).filter((a) => a.testId === d.id);
      const graded = mineAttempts.filter((a) => a.status === "graded");
      return {
        ...testSummary(d.id, d.data()),
        mine: d.data().userId === user.userId,
        authorName: names.get(d.data().userId) ?? "Someone",
        authorId: d.data().userId as string,
        sharedAt: ((d.data().sharedAt ?? {}) as Record<string, string>)[classId] ?? null,
        group: groupNames.get(d.id) ?? null,
        attemptCount: mineAttempts.length,
        bestPercent: graded.length ? Math.max(...graded.map((a) => a.percent ?? 0)) : null,
        openAttemptId: mineAttempts.find((a) => a.status !== "graded")?.id ?? null,
      };
    })
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

/** Class tests (in your classes) on exactly these notes: offered before you write the same test again. */
export async function classTestsOnNotes(userId: string, noteIds: string[]) {
  const [mine, groups] = await Promise.all([activeClassIds(userId), groupsOf(userId)]);
  if (!mine.length || !noteIds.length) return [];
  const snap = await testsCollection.where("noteKey", "==", noteKeyOf(noteIds)).get();
  const found = snap.docs.filter(
    (d) => testState(d.data()).status === "ready" && ((d.data().sharedClassIds ?? []) as string[]).some((c) => mine.includes(c) && groupAllows(d.data(), c, groups))
  );
  if (!found.length) return [];
  const names = await authorNames(found.map((d) => d.data().userId));
  const classIds = [...new Set(found.flatMap((d) => d.data().sharedClassIds as string[]).filter((c) => mine.includes(c)))];
  const classDocs = await db.getAll(...classIds.map((id) => groupsCollection.doc(id)));
  const classNames = new Map(classDocs.map((d) => [d.id, (d.data()?.name as string | undefined) ?? "a class"]));
  return found.map((d) => ({
    id: d.id,
    title: d.data().title as string,
    questionCount: (d.data().questions ?? []).length as number,
    estimatedMinutes: d.data().estimatedMinutes as number,
    mine: d.data().userId === userId,
    authorName: names.get(d.data().userId) ?? "Someone",
    classes: ((d.data().sharedClassIds ?? []) as string[]).filter((c) => mine.includes(c)).map((c) => classNames.get(c)!),
  }));
}

/**
 * Ready tests shared with a class (or a group of one) you're in, other people's, with how you did:
 * for listing them with your own tests and under your subjects (classFeed.service.ts).
 */
export async function classTestsForMe(user: AuthPayload) {
  const [classIds, groups, attemptDocs] = await Promise.all([activeClassIds(user.userId), groupsOf(user.userId), listAttemptDocs(user.userId)]);
  const found = new Map<string, FirebaseFirestore.QueryDocumentSnapshot>();
  for (let i = 0; i < classIds.length; i += 30) {
    const snap = await testsCollection.where("sharedClassIds", "array-contains-any", classIds.slice(i, i + 30)).get();
    snap.docs.forEach((d) => found.set(d.id, d));
  }
  await refreshHiddenOwners();
  const docs = [...found.values()].filter(
    (d) =>
      d.data().userId !== user.userId &&
      !isHiddenOwner(d.data().userId) &&
      testState(d.data()).status === "ready" &&
      ((d.data().sharedClassIds ?? []) as string[]).some((c) => classIds.includes(c) && groupAllows(d.data(), c, groups))
  );
  const names = await authorNames(docs.map((d) => d.data().userId));
  const attempts = attemptDocs.map((a) => attemptSummary(a.id, a.data()));
  return Promise.all(
    docs.map(async (d) => {
      const classId = ((d.data().sharedClassIds ?? []) as string[]).find((c) => classIds.includes(c) && groupAllows(d.data(), c, groups))!;
      const g = (d.data().sharedGroups ?? {})[classId] as ClassGroupRef | undefined;
      const mine = attempts.filter((a) => a.testId === d.id);
      const graded = mine.filter((a) => a.status === "graded");
      return {
        ...testSummary(d.id, d.data()),
        authorId: d.data().userId as string,
        authorName: names.get(d.data().userId) ?? "Someone",
        authorSubjectId: (d.data().subjectId as string | null | undefined) ?? null,
        classId,
        groupName: g ? await groupLabel(classId, g.questionId, g.answerId) : null,
        attemptCount: mine.length,
        bestPercent: graded.length ? Math.max(...graded.map((a) => a.percent ?? 0)) : null,
        openAttemptId: mine.find((a) => a.status !== "graded")?.id ?? null,
      };
    })
  );
}
