import { formatNumber, tr } from "@/i18n";
import type { TestDifficulty, TestLogic, TestSettings, TestSummary, TestThinking } from "@/api/tests";

// Labels are getters, so they are read in the current language each time they are used.
export const DIFFICULTY_LABELS: Record<TestDifficulty, string> = {
  get easy() { return tr().tests.labels.difficulty.easy; },
  get medium() { return tr().tests.labels.difficulty.medium; },
  get hard() { return tr().tests.labels.difficulty.hard; },
  get very_hard() { return tr().tests.labels.difficulty.very_hard; },
};

export const THINKING_LABELS: Record<TestThinking, { label: string; description: string }> = {
  get recall() { return tr().tests.labels.thinking.recall; },
  get understanding() { return tr().tests.labels.thinking.understanding; },
  get deep() { return tr().tests.labels.thinking.deep; },
};

export const LOGIC_LABELS: Record<TestLogic, { label: string; description: string }> = {
  get low() { return tr().tests.labels.logic.low; },
  get medium() { return tr().tests.labels.logic.medium; },
  get high() { return tr().tests.labels.logic.high; },
};

export const DURATIONS = [15, 30, 45, 60, 90] as const;

/** A test's title, or what it's from while the AI hasn't named it yet. */
export function testTitle(t: Pick<TestSummary, "title" | "noteTitles">): string {
  if (t.title) return t.title;
  const [first, ...rest] = t.noteTitles;
  const labels = tr().tests.labels;
  return first ? labels.fromNotes(first, rest.length) : labels.newTest;
}

export function describeSettings(s: TestSettings): string {
  return tr().tests.labels.settings(DIFFICULTY_LABELS[s.difficulty], THINKING_LABELS[s.thinking].label, LOGIC_LABELS[s.logic].label);
}

export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0) return `${h} h ${m} min`;
  if (m > 0) return `${m} min`;
  return s > 0 ? `${s} s` : "0 min";
}

export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = String(m).padStart(h > 0 ? 2 : 1, "0");
  return `${h > 0 ? `${h}:` : ""}${mm}:${String(sec).padStart(2, "0")}`;
}

export function formatPoints(n: number): string {
  return Number.isInteger(n) ? String(n) : formatNumber(n, { minimumFractionDigits: 1, maximumFractionDigits: 1, useGrouping: false });
}

/** ok for full marks or close, warn for partial, bad for little or nothing. */
export function scoreTone(ratio: number): "ok" | "warn" | "bad" {
  if (ratio >= 0.85) return "ok";
  if (ratio >= 0.4) return "warn";
  return "bad";
}
