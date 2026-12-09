// EduPage's calendar export leaves a cancelled lesson out instead of marking it. So a lesson that is
// part of the usual week but missing on a school day is shown as probably cancelled. "Usual" comes
// from the lessons seen in earlier reads (kept with the class's lessons, classTimetable.service.ts):
// a slot (weekday, start time, subject, group) seen in at least two different weeks, last seen in
// the past four weeks.
//
// Not flagged:
//  - a day with no lessons at all (a holiday);
//  - a group no link covers in this read (a link removed or not read: its lessons are just unknown);
//  - a slot missing on two or more school days in the window: the timetable changed, it isn't a
//    one-off cancellation (the slot is forgotten).

export interface SeenLesson {
  date: string;
  startTime: string;
  endTime: string;
  title: string;
  room: string | null;
  teacher: string | null;
  group: string | null;
}

export interface UsualSlot {
  weekday: number;
  startTime: string;
  endTime: string;
  title: string;
  room: string | null;
  teacher: string | null;
  group: string | null;
  /** Mondays (YYYY-MM-DD) of the weeks it was seen in, the latest last; at most 8. */
  weeks: string[];
}

const KEEP_WEEKS = 8;
const FORGET_AFTER_DAYS = 28;

function parseDate(date: string) {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}
function fmt(d: Date) {
  return d.toISOString().slice(0, 10);
}
/** 1 = Monday ... 7 = Sunday. */
function weekdayOf(date: string) {
  return parseDate(date).getUTCDay() || 7;
}
function mondayOf(date: string) {
  const d = parseDate(date);
  d.setUTCDate(d.getUTCDate() - (weekdayOf(date) - 1));
  return fmt(d);
}
function daysBetween(a: string, b: string) {
  return Math.round((parseDate(b).getTime() - parseDate(a).getTime()) / 86_400_000);
}

export function slotKey(l: { weekday: number; startTime: string; title: string; group: string | null }) {
  return `${l.weekday}|${l.startTime}|${l.title.trim().toLowerCase()}|${l.group ?? ""}`;
}

/** The usual slots after this read: earlier ones updated with the weeks they were seen in now. */
export function updateUsual(previous: Record<string, UsualSlot>, lessons: SeenLesson[], today: string): Record<string, UsualSlot> {
  const next: Record<string, UsualSlot> = {};
  for (const [k, s] of Object.entries(previous)) next[k] = { ...s, weeks: [...s.weeks] };
  for (const l of lessons) {
    const weekday = weekdayOf(l.date);
    const key = slotKey({ weekday, startTime: l.startTime, title: l.title, group: l.group });
    const week = mondayOf(l.date);
    const slot = next[key] ?? { weekday, startTime: l.startTime, endTime: l.endTime, title: l.title, room: l.room, teacher: l.teacher, group: l.group, weeks: [] };
    if (!slot.weeks.includes(week)) slot.weeks = [...slot.weeks, week].sort().slice(-KEEP_WEEKS);
    // The latest room and teacher, for showing a missing lesson.
    slot.endTime = l.endTime;
    slot.room = l.room;
    slot.teacher = l.teacher;
    next[key] = slot;
  }
  for (const [k, s] of Object.entries(next)) {
    const last = s.weeks[s.weeks.length - 1];
    if (!last || daysBetween(last, today) > FORGET_AFTER_DAYS) delete next[k];
  }
  return next;
}

/**
 * Usual lessons missing from this read, on days in it that have other lessons. `coveredGroups` are
 * the groups some link had lessons of in this read (whole-class lessons are always covered).
 */
export function missingLessons(usual: Record<string, UsualSlot>, lessons: SeenLesson[], coveredGroups: Set<string>, from: string, to: string) {
  const schoolDays = new Set(lessons.filter((l) => l.date >= from && l.date <= to).map((l) => l.date));
  const present = new Set(lessons.map((l) => `${l.date}|${slotKey({ weekday: weekdayOf(l.date), startTime: l.startTime, title: l.title, group: l.group })}`));
  // Any lesson of a group at that time (a substitution keeps the slot, under another subject).
  const busy = new Set(lessons.map((l) => `${l.date}|${l.startTime}|${l.group ?? ""}`));
  const out: (SeenLesson & { slot: string })[] = [];
  const changed = new Set<string>();
  for (const [key, s] of Object.entries(usual)) {
    if (s.weeks.length < 2) continue;
    if (s.group && !coveredGroups.has(s.group)) continue;
    const found: (SeenLesson & { slot: string })[] = [];
    for (const date of schoolDays) {
      if (weekdayOf(date) !== s.weekday) continue;
      // Only weeks after it became usual.
      if (mondayOf(date) <= s.weeks[0]) continue;
      if (present.has(`${date}|${key}`) || busy.has(`${date}|${s.startTime}|${s.group ?? ""}`)) continue;
      found.push({ slot: key, date, startTime: s.startTime, endTime: s.endTime, title: s.title, room: s.room, teacher: s.teacher, group: s.group });
    }
    if (found.length >= 2) changed.add(key);
    else out.push(...found);
  }
  return { missing: out, changedSlots: changed };
}

export interface RegularClass {
  id: string;
  /** 0 = Sunday ... 6 = Saturday (the regular classes' own numbering). */
  weekday: number;
  startTime: string;
  endTime: string;
  title: string;
  subjectId: string;
  room: string | null;
  teacher: string | null;
}

/**
 * A personal timetable with regular weekly classes set: a regular class with no lesson at its time
 * on a school day (a day with other lessons) is probably cancelled. A class missing on two or more
 * school days in the window isn't flagged (the regular classes are out of date, not cancelled).
 */
export function missingFromRegular(regular: RegularClass[], lessons: SeenLesson[], from: string, to: string) {
  const byDate = new Map<string, SeenLesson[]>();
  for (const l of lessons) {
    if (l.date < from || l.date > to) continue;
    if (!byDate.has(l.date)) byDate.set(l.date, []);
    byDate.get(l.date)!.push(l);
  }
  const out: (SeenLesson & { classId: string; subjectId: string })[] = [];
  for (const c of regular) {
    const found: (SeenLesson & { classId: string; subjectId: string })[] = [];
    for (const [date, dayLessons] of byDate) {
      if ((weekdayOf(date) % 7) !== c.weekday) continue;
      // Any lesson overlapping the class's time (a substitution or a moved lesson keeps it).
      if (dayLessons.some((l) => l.startTime < c.endTime && l.endTime > c.startTime)) continue;
      found.push({ classId: c.id, subjectId: c.subjectId, date, startTime: c.startTime, endTime: c.endTime, title: c.title, room: c.room, teacher: c.teacher, group: null });
    }
    if (found.length === 1) out.push(...found);
  }
  return out;
}
