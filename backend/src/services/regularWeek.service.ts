import { pickUnusedColor } from "../utils/colorPalette";
import type { RegularSlot } from "../utils/regularWeek";
import * as classesService from "./classes.service";
import * as subjectsService from "./subjects.service";

// Your subjects and regular week, made from your EduPage timetable (utils/regularWeek.ts): on the
// first sync after connecting (when you have no regular classes yet), and again when you ask for it
// in Settings. A subject is found by its EduPage code (or name) or made, with its code and a colour
// no other subject has. Regular classes are matched by weekday and start time: changed ones are
// updated, missing ones made, and (when read again) ones no longer in the timetable removed.
// Subjects are never deleted here.

const norm = (v: string | null | undefined) => (v ?? "").trim().toLowerCase();

export async function applyRegularWeek(userId: string, slots: RegularSlot[], options: { removeOthers: boolean }) {
  if (!slots.length) return { subjects: 0, classes: 0 };
  const subjects = (await subjectsService.listSubjects(userId)) as { id: string; name: string; code?: string | null; color: string | null }[];
  const byKey = new Map<string, string>();
  for (const s of subjects) {
    if (s.code && !byKey.has(norm(s.code))) byKey.set(norm(s.code), s.id);
  }
  for (const s of subjects) if (!byKey.has(norm(s.name))) byKey.set(norm(s.name), s.id);
  const colors = subjects.map((s) => s.color);
  let made = 0;

  async function subjectFor(title: string) {
    const found = byKey.get(norm(title));
    if (found) return found;
    const color = pickUnusedColor(colors);
    colors.push(color);
    const created = await subjectsService.createSubject(userId, { name: title.trim(), color, code: title.trim() });
    byKey.set(norm(title), created.id);
    made++;
    return created.id;
  }

  const existing = (await classesService.listClasses(userId)) as { id: string; weekday: number; startTime: string; endTime: string; subjectId: string; room?: string | null; teacher?: string | null }[];
  const bySlot = new Map(existing.map((c) => [`${c.weekday}|${c.startTime}`, c]));
  const kept = new Set<string>();
  let changed = 0;
  for (const slot of slots) {
    const subjectId = await subjectFor(slot.title);
    const current = bySlot.get(`${slot.weekday}|${slot.startTime}`);
    const fields = { subjectId, weekday: slot.weekday, startTime: slot.startTime, endTime: slot.endTime, room: slot.room ?? undefined, teacher: slot.teacher ?? undefined };
    if (current) {
      kept.add(current.id);
      if (current.subjectId !== subjectId || current.endTime !== slot.endTime || (current.room ?? null) !== slot.room || (current.teacher ?? null) !== slot.teacher) {
        await classesService.updateClass(userId, current.id, fields);
        changed++;
      }
    } else {
      await classesService.createClass(userId, fields);
      changed++;
    }
  }
  if (options.removeOthers) {
    for (const c of existing) {
      if (!kept.has(c.id)) {
        await classesService.deleteClass(userId, c.id);
        changed++;
      }
    }
  }
  return { subjects: made, classes: changed };
}
