import { tr } from "@/i18n";
import type { QuestionFormat, TestSettings } from "@/api/tests";

// Mirrors backend/src/services/testPlan.ts, so the New test page can show the test the settings
// will produce and what it costs. Keep the numbers in sync with the backend.

type QuestionKind = "recall" | "understanding" | "deep";

export interface PlannedSlot {
  kind: QuestionKind;
  format: QuestionFormat;
  problem: boolean;
  minutes: number;
  points: number;
}

const KIND_MINUTES: Record<QuestionKind, number> = { recall: 1.5, understanding: 2.25, deep: 3.25 };
const PROBLEM_FACTOR = 1.25;
const CHOICE_FACTOR = 0.45;
const DIFFICULTY_FACTOR: Record<TestSettings["difficulty"], number> = { easy: 0.85, medium: 1, hard: 1.1, very_hard: 1.2 };
const KIND_MIX: Record<TestSettings["thinking"], Record<QuestionKind, number>> = {
  recall: { recall: 0.7, understanding: 0.3, deep: 0 },
  understanding: { recall: 0.2, understanding: 0.6, deep: 0.2 },
  deep: { recall: 0, understanding: 0.3, deep: 0.7 },
};
const PROBLEM_SHARE: Record<TestSettings["logic"], number> = { low: 0.1, medium: 0.35, high: 0.6 };

export const MIN_QUESTIONS = 3;
export const MAX_QUESTIONS = 40;

type PlanSettings = Pick<TestSettings, "difficulty" | "thinking" | "logic" | "durationMinutes" | "questionCount" | "choiceQuestions">;

// Getters, so the labels are read in the current language each time they are used.
export const KIND_LABELS: Record<QuestionKind, string> = {
  get recall() { return tr().tests.plan.kinds.recall; },
  get understanding() { return tr().tests.plan.kinds.understanding; },
  get deep() { return tr().tests.plan.kinds.deep; },
};

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

/** The number of questions that fills the chosen length with these settings. */
export function autoQuestionCount(s: PlanSettings): number {
  const mix = KIND_MIX[s.thinking];
  const plain = (Object.keys(mix) as QuestionKind[]).reduce((sum, k) => sum + mix[k] * KIND_MINUTES[k], 0);
  const average = plain * (1 + (PROBLEM_FACTOR - 1) * PROBLEM_SHARE[s.logic]) * DIFFICULTY_FACTOR[s.difficulty];
  return clamp(Math.round(s.durationMinutes / average), MIN_QUESTIONS, MAX_QUESTIONS);
}

export function questionCount(s: PlanSettings): number {
  return s.questionCount ? clamp(Math.round(s.questionCount), MIN_QUESTIONS, MAX_QUESTIONS) : autoQuestionCount(s);
}

export function choiceCount(s: PlanSettings): number {
  return clamp(Math.round(s.choiceQuestions ?? 0), 0, questionCount(s));
}

function apportion<K extends string>(n: number, shares: Record<K, number>): Record<K, number> {
  const keys = Object.keys(shares) as K[];
  const exact = keys.map((k) => n * shares[k]);
  const out = Object.fromEntries(keys.map((k, i) => [k, Math.floor(exact[i]!)])) as Record<K, number>;
  let left = n - keys.reduce((sum, k) => sum + out[k], 0);
  const byRemainder = keys.map((k, i) => ({ k, r: exact[i]! - Math.floor(exact[i]!) })).sort((a, b) => b.r - a.r);
  for (const { k } of byRemainder) {
    if (left-- <= 0) break;
    out[k] += 1;
  }
  return out;
}

export function planTest(s: PlanSettings): PlannedSlot[] {
  const total = questionCount(s);
  const kinds = apportion(total, KIND_MIX[s.thinking]);
  const problems = Math.round(total * PROBLEM_SHARE[s.logic]);
  const choice = choiceCount(s);
  const order: QuestionKind[] = ["recall", "understanding", "deep"];
  const slots: PlannedSlot[] = order.flatMap((kind) =>
    Array.from({ length: kinds[kind] }, () => ({ kind, format: "written" as QuestionFormat, problem: false, minutes: 0, points: 0 }))
  );
  for (let i = slots.length - 1, left = problems; i >= 0 && left > 0; i--, left--) slots[i]!.problem = true;
  for (let i = 0; i < choice; i++) slots[i]!.format = "choice";

  const weights = slots.map((q) => KIND_MINUTES[q.kind] * (q.problem ? PROBLEM_FACTOR : 1) * (q.format === "choice" ? CHOICE_FACTOR : 1));
  const scale = s.durationMinutes / weights.reduce((a, b) => a + b, 0);
  const floor = (q: PlannedSlot) => (q.format === "choice" ? 0.5 : 1);
  slots.forEach((q, i) => (q.minutes = Math.max(floor(q), Math.round(weights[i]! * scale * 2) / 2)));
  let drift = s.durationMinutes - slots.reduce((sum, q) => sum + q.minutes, 0);
  const longestFirst = [...slots].sort((a, b) => b.minutes - a.minutes);
  for (let i = 0; Math.abs(drift) >= 0.5 && i < longestFirst.length * 40; i++) {
    const q = longestFirst[i % longestFirst.length]!;
    const step = drift > 0 ? 0.5 : -0.5;
    if (q.minutes + step < floor(q)) continue;
    q.minutes += step;
    drift -= step;
  }
  slots.forEach((q) => (q.points = Math.min(20, Math.max(1, Math.round(q.minutes)))));
  return slots.sort((a, b) => (a.format === b.format ? a.minutes - b.minutes : a.format === "choice" ? -1 : 1));
}

/** Everything the New test page shows about the planned test. */
export function describePlan(s: PlanSettings) {
  const slots = planTest(s);
  const total = slots.length;
  const choice = slots.filter((q) => q.format === "choice").length;
  const kinds = { recall: 0, understanding: 0, deep: 0 } as Record<QuestionKind, number>;
  slots.forEach((q) => (kinds[q.kind] += 1));
  const parts = (["deep", "understanding", "recall"] as QuestionKind[]).filter((k) => kinds[k] > 0).map((k) => tr().tests.plan.kindPart(kinds[k], KIND_LABELS[k]));
  return {
    total,
    auto: autoQuestionCount(s),
    choice,
    written: total - choice,
    parts,
    problems: slots.filter((q) => q.problem).length,
    points: slots.reduce((sum, q) => sum + q.points, 0),
    /** What answering every question takes; above the chosen length when there are too many questions for it. */
    minutes: slots.reduce((sum, q) => sum + q.minutes, 0),
  };
}

// ---- Credits (mirrors the backend; one credit is about 7,500 tokens) ----

const TOKENS_PER_CREDIT = 7500;
export const TEST_CREDITS = { min: 2, max: 15 } as const;
const notesTokens = (noteCount: number) => Math.min(10_000, 2500 + 1500 * Math.max(1, noteCount));
const OUTPUT_TOKENS: Record<QuestionFormat, number> = { written: 450, choice: 320 };
const EFFORT: Record<TestSettings["difficulty"], number> = { easy: 1, medium: 1.25, hard: 1.6, very_hard: 2 };
const THINKING_EFFORT: Record<TestSettings["thinking"], number> = { recall: 0.9, understanding: 1, deep: 1.2 };

/** Credits writing this test uses. */
export function testWritingCredits(s: PlanSettings, noteCount: number): number {
  const total = questionCount(s);
  const choice = choiceCount(s);
  const calls = 1 + Math.ceil(total / 6);
  const output = ((total - choice) * OUTPUT_TOKENS.written + choice * OUTPUT_TOKENS.choice) * EFFORT[s.difficulty] * THINKING_EFFORT[s.thinking];
  return clamp(Math.round((calls * notesTokens(noteCount) + output) / TOKENS_PER_CREDIT), TEST_CREDITS.min, TEST_CREDITS.max);
}

/** Credits grading uses: one per six written answers, at most 6; multiple choice is free. */
export function gradingCredits(writtenAnswers: number): number {
  if (writtenAnswers <= 0) return 0;
  return clamp(Math.ceil(writtenAnswers / 6), 1, 6);
}
