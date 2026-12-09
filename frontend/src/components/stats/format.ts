import { formatNumber, tr } from "@/i18n";

/** "2 h 15 min", "45 min", "under a minute" - study time as a person would say it. */
export function formatStudyTime(seconds: number): string {
  const t = tr().account.stats;
  if (seconds < 60) return seconds > 0 ? t.underMinute : t.noneYet;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return t.minutes(minutes);
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? t.hoursMinutes(h, m) : t.hours(h);
}

/** Compact form for chart labels: "2.3h", "45m" ("2,3 h", "45 min" in Slovak). */
export function formatShort(seconds: number): string {
  const t = tr().account.stats;
  if (seconds >= 3600) {
    const digits = seconds >= 36000 ? 0 : 1;
    return t.hoursShort(formatNumber(seconds / 3600, { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: false }));
  }
  return t.minutesShort(Math.round(seconds / 60));
}

// Getters, so the labels are read in the current language each time they are used.
export const AREA_LABELS: Record<string, string> = {
  get notes() { return tr().account.stats.areas.notes; },
  get notebook() { return tr().account.stats.areas.notebook; },
  get assistant() { return tr().account.stats.areas.assistant; },
  get quiz() { return tr().account.stats.areas.quiz; },
  get flashcards() { return tr().account.stats.areas.flashcards; },
  get tests() { return tr().account.stats.areas.tests; },
  get planning() { return tr().account.stats.areas.planning; },
  get other() { return tr().account.stats.areas.other; },
};
