import type { TestSettings } from "./openai.service";

// The shape of a test is decided here, not by the AI: how many questions, in which format
// (written or multiple choice), what kind of thinking each one asks for, which are problems to
// reason through, and how many minutes and points each is worth. The AI then writes questions to
// fit these slots, so every setting has a predictable effect. frontend/src/lib/testPlan.ts mirrors
// this file for the estimate on the New test page: keep the numbers in sync.

export type QuestionKind = "recall" | "understanding" | "deep";
export type QuestionFormat = "written" | "choice";

export interface QuestionSlot {
  kind: QuestionKind;
  format: QuestionFormat;
  problem: boolean;
  minutes: number;
  points: number;
}

// Minutes a well-prepared student needs for one written question of each kind at medium difficulty.
const KIND_MINUTES: Record<QuestionKind, number> = { recall: 1.5, understanding: 2.25, deep: 3.25 };
// A problem to work through takes a quarter longer than a plain written answer of the same kind.
const PROBLEM_FACTOR = 1.25;
// Picking one of four options takes well under half the time of writing the answer out.
const CHOICE_FACTOR = 0.45;
const DIFFICULTY_FACTOR: Record<TestSettings["difficulty"], number> = { easy: 0.85, medium: 1, hard: 1.1, very_hard: 1.2 };

// What share of the questions asks for each kind of thinking.
const KIND_MIX: Record<TestSettings["thinking"], Record<QuestionKind, number>> = {
  recall: { recall: 0.7, understanding: 0.3, deep: 0 },
  understanding: { recall: 0.2, understanding: 0.6, deep: 0.2 },
  deep: { recall: 0, understanding: 0.3, deep: 0.7 },
};
// What share of the questions are problems to reason through.
const PROBLEM_SHARE: Record<TestSettings["logic"], number> = { low: 0.1, medium: 0.35, high: 0.6 };

export const MIN_QUESTIONS = 3;
export const MAX_QUESTIONS = 40;

type PlanSettings = Pick<TestSettings, "difficulty" | "thinking" | "logic" | "durationMinutes" | "questionCount" | "choiceQuestions">;

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

/** The number of written questions that fill the chosen length with these settings. */
export function autoQuestionCount(s: PlanSettings): number {
  const mix = KIND_MIX[s.thinking];
  const plain = (Object.keys(mix) as QuestionKind[]).reduce((sum, k) => sum + mix[k] * KIND_MINUTES[k], 0);
  const average = plain * (1 + (PROBLEM_FACTOR - 1) * PROBLEM_SHARE[s.logic]) * DIFFICULTY_FACTOR[s.difficulty];
  return clamp(Math.round(s.durationMinutes / average), MIN_QUESTIONS, MAX_QUESTIONS);
}

/** The student's own number of questions when they set one, otherwise the automatic one. */
export function questionCount(s: PlanSettings): number {
  return s.questionCount ? clamp(Math.round(s.questionCount), MIN_QUESTIONS, MAX_QUESTIONS) : autoQuestionCount(s);
}

/** How many of the questions are multiple choice (none unless asked for). */
export function choiceCount(s: PlanSettings): number {
  return clamp(Math.round(s.choiceQuestions ?? 0), 0, questionCount(s));
}

// Splits n into whole parts proportional to the shares (largest remainder).
function apportion<K extends string>(n: number, shares: Record<K, number>): Record<K, number> {
  const keys = Object.keys(shares) as K[];
  const exact = keys.map((k) => n * shares[k]);
  const out = Object.fromEntries(keys.map((k, i) => [k, Math.floor(exact[i])])) as Record<K, number>;
  let left = n - keys.reduce((sum, k) => sum + out[k], 0);
  const byRemainder = keys.map((k, i) => ({ k, r: exact[i] - Math.floor(exact[i]) })).sort((a, b) => b.r - a.r);
  for (const { k } of byRemainder) {
    if (left-- <= 0) break;
    out[k] += 1;
  }
  return out;
}

export function kindCounts(s: PlanSettings) {
  const n = questionCount(s);
  const choice = choiceCount(s);
  return {
    total: n,
    choice,
    written: n - choice,
    kinds: apportion(n, KIND_MIX[s.thinking]),
    problems: Math.round(n * PROBLEM_SHARE[s.logic]),
  };
}

export function planTest(s: PlanSettings): QuestionSlot[] {
  const { kinds, problems, choice } = kindCounts(s);
  const order: QuestionKind[] = ["recall", "understanding", "deep"];
  const slots: QuestionSlot[] = order.flatMap((kind) =>
    Array.from({ length: kinds[kind] }, () => ({ kind, format: "written" as QuestionFormat, problem: false, minutes: 0, points: 0 }))
  );

  // Problems go to the most demanding questions first, which is where reasoning belongs.
  for (let i = slots.length - 1, left = problems; i >= 0 && left > 0; i--, left--) slots[i].problem = true;
  // Multiple choice goes to the least demanding questions first (recall, then understanding), so
  // the written answers keep the questions that need explaining.
  for (let i = 0; i < choice; i++) slots[i].format = "choice";

  // Minutes in proportion to the work, scaled so the whole test fills the chosen length.
  const weights = slots.map((q) => KIND_MINUTES[q.kind] * (q.problem ? PROBLEM_FACTOR : 1) * (q.format === "choice" ? CHOICE_FACTOR : 1));
  const scale = s.durationMinutes / weights.reduce((a, b) => a + b, 0);
  const floor = (q: QuestionSlot) => (q.format === "choice" ? 0.5 : 1);
  slots.forEach((q, i) => (q.minutes = Math.max(floor(q), Math.round(weights[i] * scale * 2) / 2)));
  // Rounding leaves the total a few half minutes off; spread the difference over the longest questions.
  let drift = s.durationMinutes - slots.reduce((sum, q) => sum + q.minutes, 0);
  const longestFirst = [...slots].sort((a, b) => b.minutes - a.minutes);
  for (let i = 0; Math.abs(drift) >= 0.5 && i < longestFirst.length * 40; i++) {
    const q = longestFirst[i % longestFirst.length];
    const step = drift > 0 ? 0.5 : -0.5;
    if (q.minutes + step < floor(q)) continue;
    q.minutes += step;
    drift -= step;
  }

  slots.forEach((q) => (q.points = Math.min(20, Math.max(1, Math.round(q.minutes)))));
  // Multiple choice first, then the written part; easier questions first within each, as on a real test.
  return slots.sort((a, b) => (a.format === b.format ? a.minutes - b.minutes : a.format === "choice" ? -1 : 1));
}

// ---- What a test costs in AI credits ----
//
// Credits stand for the tokens a request spends. Writing a test is one outline call plus one
// call per batch of six questions; every call reads the notes again, and each question comes
// back with its model answer (harder settings make the model reason and write more). Grading
// reads the notes once per six written answers; multiple choice is marked in code and is free.
// One credit is about 7,500 tokens, which makes a usual test (about 18 questions, medium, a few
// notes) cost 5 credits, as it did before tests were priced by size.

export const TOKENS_PER_CREDIT = 7500;
export const TEST_CREDITS = { min: 2, max: 15 } as const;
export const GRADING_CREDITS = { min: 1, max: 6 } as const;
const WRITE_BATCH = 6;
const GRADE_BATCH = 6;

// Tokens of note text one call reads: grows with the number of notes, capped by the test's limit.
const notesTokens = (noteCount: number) => Math.min(10_000, 2500 + 1500 * Math.max(1, noteCount));
// Output (with hidden reasoning) per question.
const OUTPUT_TOKENS: Record<QuestionFormat, number> = { written: 450, choice: 320 };
const EFFORT: Record<TestSettings["difficulty"], number> = { easy: 1, medium: 1.25, hard: 1.6, very_hard: 2 };
const THINKING_EFFORT: Record<TestSettings["thinking"], number> = { recall: 0.9, understanding: 1, deep: 1.2 };

export function testWritingCredits(s: PlanSettings, noteCount: number): number {
  const { total, choice, written } = kindCounts(s);
  const calls = 1 + Math.ceil(total / WRITE_BATCH);
  const output = (written * OUTPUT_TOKENS.written + choice * OUTPUT_TOKENS.choice) * EFFORT[s.difficulty] * THINKING_EFFORT[s.thinking];
  const tokens = calls * notesTokens(noteCount) + output;
  return clamp(Math.round(tokens / TOKENS_PER_CREDIT), TEST_CREDITS.min, TEST_CREDITS.max);
}

/** Credits to grade this many written answers: one per batch of six; none when there are none. */
export function gradingCredits(writtenAnswers: number): number {
  if (writtenAnswers <= 0) return 0;
  return clamp(Math.ceil(writtenAnswers / GRADE_BATCH), GRADING_CREDITS.min, GRADING_CREDITS.max);
}
