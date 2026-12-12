// The regular week, worked out from the weeks an EduPage link gives (about two and a half): for
// each weekday and start time, the subject that is there on most school days of that weekday.
// A substituted lesson counts as what it replaced (EduPage writes "was -> now", so the original
// subject, room and teacher are known); cancelled lessons and school events don't count. A slot
// is kept only when its subject is there on at least half of that weekday's school days, so a
// one-off lesson or event isn't taken for a regular one.

export interface FetchedLesson {
  date: string; // YYYY-MM-DD
  startTime: string;
  endTime: string;
  /** What it was before a change, if EduPage changed it. */
  title: string;
  room: string | null;
  teacher: string | null;
  cancelled: boolean;
  isEvent: boolean;
}

export interface RegularSlot {
  /** 0 = Sunday ... 6 = Saturday (the regular classes' own numbering). */
  weekday: number;
  startTime: string;
  endTime: string;
  title: string;
  room: string | null;
  teacher: string | null;
}

function weekdayOf(date: string) {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

function mostCommon<T>(values: T[]): T {
  const counts = new Map<T, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
}

export function regularWeek(lessons: FetchedLesson[]): RegularSlot[] {
  const usable = lessons.filter((l) => !l.isEvent && !l.cancelled && l.title.trim());
  // School days of each weekday: dates with at least one lesson.
  const daysOfWeekday = new Map<number, Set<string>>();
  for (const l of usable) {
    const wd = weekdayOf(l.date);
    if (!daysOfWeekday.has(wd)) daysOfWeekday.set(wd, new Set());
    daysOfWeekday.get(wd)!.add(l.date);
  }
  // Per weekday and start time: which subject on which date.
  const slots = new Map<string, FetchedLesson[]>();
  for (const l of usable) {
    const key = `${weekdayOf(l.date)}|${l.startTime}`;
    if (!slots.has(key)) slots.set(key, []);
    slots.get(key)!.push(l);
  }
  const out: RegularSlot[] = [];
  for (const [key, list] of slots) {
    const weekday = Number(key.split("|")[0]);
    const days = daysOfWeekday.get(weekday)?.size ?? 0;
    // One count per date (two lessons at the same time on one day count once).
    const byDate = new Map<string, FetchedLesson>();
    for (const l of list) if (!byDate.has(l.date)) byDate.set(l.date, l);
    const titles = [...byDate.values()].map((l) => l.title.trim());
    const title = mostCommon(titles);
    const times = titles.filter((t) => t === title).length;
    if (times * 2 < days) continue;
    const same = [...byDate.values()].filter((l) => l.title.trim() === title);
    out.push({
      weekday,
      startTime: list[0].startTime,
      endTime: mostCommon(same.map((l) => l.endTime)),
      title,
      room: mostCommon(same.map((l) => l.room ?? "")) || null,
      teacher: mostCommon(same.map((l) => l.teacher ?? "")) || null,
    });
  }
  return out.sort((a, b) => ((a.weekday + 6) % 7) - ((b.weekday + 6) % 7) || a.startTime.localeCompare(b.startTime));
}
