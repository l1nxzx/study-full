import { tr } from "@/i18n";
import { minutesSinceMidnight } from "@/lib/date";
import type { ScheduleOccurrence } from "@/lib/scheduleOccurrence";

export interface DayStatus {
  label: string;
  detail: string;
}

// A live "where are we right now" summary for today, the same idea as EduPage's little
// clock widget (e.g. "hooray, weekend") - in class / on a break / not started yet /
// already finished / weekend.
export function computeDayStatus(occurrences: ScheduleOccurrence[], now: Date): DayStatus {
  const t = tr().shell.dayStatus;
  const weekday = now.getDay();
  if (weekday === 0 || weekday === 6) {
    return { label: t.weekend, detail: t.noSchool };
  }

  const active = occurrences.filter((o) => o.status !== "cancelled").sort((a, b) => a.startTime.localeCompare(b.startTime));
  if (active.length === 0) {
    return { label: t.noClasses, detail: t.nothingScheduled };
  }

  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const starts = active.map((o) => minutesSinceMidnight(o.startTime));
  const ends = active.map((o) => minutesSinceMidnight(o.endTime));

  for (let i = 0; i < active.length; i++) {
    if (nowMinutes >= starts[i] && nowMinutes < ends[i]) {
      return { label: t.inClass, detail: t.inClassDetail(ends[i] - nowMinutes, active[i].title) };
    }
  }

  if (nowMinutes < starts[0]) {
    return { label: t.notStarted, detail: t.startsIn(starts[0] - nowMinutes) };
  }

  if (nowMinutes >= ends[ends.length - 1]) {
    return { label: t.finished, detail: t.noMoreClasses };
  }

  const nextIndex = starts.findIndex((s) => s > nowMinutes);
  const next = active[nextIndex];
  return { label: t.break, detail: t.breakDetail(starts[nextIndex] - nowMinutes, next.title) };
}
