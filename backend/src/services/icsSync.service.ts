import { addDays } from "date-fns";
import ical, { type ParameterValue, type VEvent } from "node-ical";
import * as subjectsService from "./subjects.service";
import * as classesService from "./classes.service";
import * as scheduleEventsService from "./scheduleEvents.service";
import * as scheduleIntegrationService from "./scheduleIntegration.service";
import type { ScheduleEventStatus } from "./scheduleEvents.service";
import { parseEdupageEvent } from "../utils/edupage";
import { fetchCalendarText } from "../utils/calendarFetch";
import { missingFromRegular, missingLessons, updateUsual, type SeenLesson, type UsualSlot } from "../utils/missingLessons";
import { regularWeek, type FetchedLesson } from "../utils/regularWeek";
import { applyRegularWeek } from "./regularWeek.service";

// How far back/forward a sync looks. EduPage-style feeds typically only publish a
// rolling window of the school year anyway; this keeps the imported set focused on
// what's actually relevant to "what's my schedule right now."
const SYNC_WINDOW_PAST_DAYS = 3;
// The school publishes events about two weeks ahead. Beyond that the timetable shows the regular
// weekly classes (the Schedule page does this for any day without imported lessons).
const SYNC_WINDOW_FUTURE_DAYS = 14;
// Imported lessons older than this are deleted on each sync. The Schedule page never looks further back.
const RETENTION_PAST_DAYS = 28;

// EduPage's feed encodes lesson times in UTC (confirmed against a real feed), so this
// must always render wall-clock time for the school's own timezone rather than
// whatever timezone the Node process happens to be running in - otherwise the schedule
// would silently shift by 1-2 hours depending on where the server is deployed.
const SCHOOL_TIMEZONE = "Europe/Bratislava";
const dateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: SCHOOL_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const timeFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: SCHOOL_TIMEZONE,
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

function formatDateInSchoolTz(date: Date): string {
  return dateFormatter.format(date); // en-CA -> "yyyy-MM-dd"
}

function formatTimeInSchoolTz(date: Date): string {
  return timeFormatter.format(date); // en-GB, hour12:false -> "HH:mm"
}

function textValue(value: ParameterValue | undefined): string {
  if (!value) return "";
  return typeof value === "string" ? value : (value.val ?? "");
}


// EduPage feeds mix real per-lesson entries (short codes like "MAT", "FYZ") with
// one-off administrative announcements ("Rozbor Školského poriadku", "Organizačné
// práce..."). Only titles that look like an actual subject code get auto-turned into a
// Subject - otherwise every unique announcement sentence would pollute the Subjects list.
// EduPage doesn't publish a documented custom encoding for substitutions/cancellations,
// so this only trusts the standard ICS STATUS property first, falling back to a
// best-effort keyword scan (English and Slovak/Czech school-system terms) over the
// summary/description as a secondary signal - not a guaranteed-correct parse of every
// possible EduPage phrasing, just a reasonable heuristic.
function classifyStatus(rawStatus: string | undefined, summary: string, description: string): ScheduleEventStatus {
  if (rawStatus === "CANCELLED") return "cancelled";

  const blob = `${summary} ${description}`.toLowerCase();
  if (/zrušen|zrusen|odpadá|odpada|cancell?ed/.test(blob)) return "cancelled";
  if (/suplov|náhrad|nahrad|zmena|substitut|changed|presun/.test(blob)) return "changed";
  return "scheduled";
}

interface Occurrence {
  start: Date;
  end: Date;
  summary: string;
  description: string;
  location: string;
  status: string | undefined;
}

function expandEvent(event: VEvent, rangeStart: Date, rangeEnd: Date): Occurrence[] {
  const occurrences: Occurrence[] = [];

  if (event.rrule) {
    let expanded: ReturnType<typeof ical.expandRecurringEvent> = [];
    try {
      expanded = ical.expandRecurringEvent(event, { from: rangeStart, to: rangeEnd });
    } catch {
      expanded = [];
    }
    for (const occ of expanded) {
      occurrences.push({
        start: occ.start,
        end: occ.end,
        summary: textValue(occ.event.summary ?? event.summary),
        description: textValue(occ.event.description ?? event.description),
        location: textValue(occ.event.location ?? event.location),
        status: occ.event.status ?? event.status,
      });
    }
  } else if (event.start && event.start >= rangeStart && event.start <= rangeEnd) {
    occurrences.push({
      start: event.start,
      end: event.end ?? event.start,
      summary: textValue(event.summary),
      description: textValue(event.description),
      location: textValue(event.location),
      status: event.status,
    });
  }

  return occurrences;
}

export interface SyncResult {
  ok: boolean;
  error?: string;
  count?: number;
}

/**
 * `rebuildRegularWeek`: make the subjects and regular week again from the timetable (Settings).
 * They are also made on the first sync with no regular classes (right after connecting).
 */
export async function syncUserSchedule(userId: string, options: { rebuildRegularWeek?: boolean } = {}): Promise<SyncResult> {
  const integration = await scheduleIntegrationService.getIntegration(userId);
  if (!integration?.icsUrl || !integration.connected) {
    return { ok: false, error: "Schedule integration is not connected" };
  }

  let parsed: Awaited<ReturnType<typeof ical.async.parseICS>>;
  try {
    // Only an EduPage link, with a time and size limit (utils/calendarFetch.ts).
    parsed = await ical.async.parseICS(await fetchCalendarText(integration.icsUrl));
  } catch (err) {
    const message = err instanceof Error ? err.message : "Could not fetch the calendar feed";
    await scheduleIntegrationService.recordSyncResult(userId, "error", message);
    return { ok: false, error: message };
  }

  try {
    // Only the fixed subjects (the ones your regular weekly classes use) can be linked to a
    // lesson, and the import never creates a subject. Any other lesson or school event is shown
    // by its name, with no subject.
    let regularClasses = (await classesService.listClasses(userId)) as Record<string, any>[];
    const fixedSubjectIds = new Set(regularClasses.map((c) => (c as { subjectId?: string | null }).subjectId).filter((id): id is string => !!id));
    const fixedSubjectByName = new Map<string, string>();
    const subjectNames = new Map<string, string>();
    for (const subject of await subjectsService.listSubjects(userId)) {
      subjectNames.set(subject.id, subject.name);
      if (fixedSubjectIds.has(subject.id)) {
        // By its EduPage code ("MAT" stays after a rename to "Matematika"), and by its name.
        const code = (subject as { code?: string | null }).code;
        if (code) fixedSubjectByName.set(code.trim().toLowerCase(), subject.id);
        if (!fixedSubjectByName.has(subject.name.trim().toLowerCase())) fixedSubjectByName.set(subject.name.trim().toLowerCase(), subject.id);
      }
    }
    function resolveSubjectId(title: string): string | null {
      return fixedSubjectByName.get(title.trim().toLowerCase()) ?? null;
    }

    const now = new Date();
    const rangeStart = addDays(now, -SYNC_WINDOW_PAST_DAYS);
    const rangeEnd = addDays(now, SYNC_WINDOW_FUTURE_DAYS);
    const seenUids = new Set<string>();

    // One read of everything this user already has, reused for both the upsert diff and
    // stale-event pruning below - the loop that follows only touches Firestore again for
    // subject lookups (memoized) and the final batched writes, instead of issuing a
    // separate query + unconditional write per occurrence (a 60-day feed is 300-400+
    // lessons, so that used to mean hundreds of reads and writes every 30 minutes).
    const existingDocs = await scheduleEventsService.listRawDocsByUser(userId);
    const items: scheduleEventsService.UpsertItem[] = [];
    // Every lesson as it was planned (before a change), for working out the regular week.
    const planned: FetchedLesson[] = [];

    for (const key of Object.keys(parsed)) {
      const item = parsed[key];
      if (!item || (item as { type?: string }).type !== "VEVENT") continue;
      const event = item as VEvent;

      for (const occurrence of expandEvent(event, rangeStart, rangeEnd)) {
        const dateStr = formatDateInSchoolTz(occurrence.start);
        const externalUid = `${event.uid}::${dateStr}`;
        seenUids.add(externalUid);

        // EduPage writes a change as "was -> now" in the subject, room and teacher (utils/edupage.ts).
        const lesson = parseEdupageEvent(occurrence.summary, occurrence.location, occurrence.description);
        const summary = lesson.title || "Lesson";
        const heuristic = classifyStatus(occurrence.status, occurrence.summary, occurrence.description);
        const status: ScheduleEventStatus = heuristic === "cancelled" ? "cancelled" : lesson.changes ? "changed" : heuristic;
        const subjectId = resolveSubjectId(summary);
        planned.push({
          date: dateStr,
          startTime: formatTimeInSchoolTz(occurrence.start),
          endTime: formatTimeInSchoolTz(occurrence.end),
          title: (lesson.changes?.title ?? summary).trim(),
          room: lesson.changes?.room ?? lesson.room,
          teacher: lesson.changes?.teacher ?? lesson.teacher,
          cancelled: status === "cancelled",
          isEvent: lesson.isEvent,
        });

        items.push({
          externalUid,
          data: {
            source: "edupage",
            subjectId,
            title: summary,
            date: dateStr,
            startTime: formatTimeInSchoolTz(occurrence.start),
            endTime: formatTimeInSchoolTz(occurrence.end),
            room: lesson.room,
            teacher: lesson.teacher,
            status,
            // Free text only when the change isn't one EduPage spelled out with "->" (shown from `changes`).
            changeNote: status !== "scheduled" && !lesson.changes ? occurrence.description || null : null,
            group: lesson.group,
            changes: lesson.changes,
          },
        });
      }
    }

    // Subjects and the regular week from the timetable: the first time (none yet), or when asked.
    if (options.rebuildRegularWeek || regularClasses.length === 0) {
      const slots = regularWeek(planned);
      if (slots.length) {
        await applyRegularWeek(userId, slots, { removeOthers: Boolean(options.rebuildRegularWeek) });
        regularClasses = (await classesService.listClasses(userId)) as Record<string, any>[];
        const subjectsNow = await subjectsService.listSubjects(userId);
        for (const subject of subjectsNow) subjectNames.set(subject.id, subject.name);
        const fixedNow = new Set(regularClasses.map((c) => c.subjectId as string));
        for (const subject of subjectsNow) {
          if (!fixedNow.has(subject.id)) continue;
          const code = (subject as { code?: string | null }).code;
          if (code) fixedSubjectByName.set(code.trim().toLowerCase(), subject.id);
          if (!fixedSubjectByName.has(subject.name.trim().toLowerCase())) fixedSubjectByName.set(subject.name.trim().toLowerCase(), subject.id);
        }
        for (const item of items) item.data.subjectId = resolveSubjectId(item.data.title);
      }
    }

    // EduPage leaves a cancelled lesson out of its export. A lesson missing from it is added as
    // cancelled when it's one of your regular weekly classes or, without regular classes, part of
    // the usual week seen in earlier syncs (utils/missingLessons.ts).
    const read: SeenLesson[] = items.map((i) => i.data);
    const dates = read.map((l) => l.date).sort();
    if (dates.length) {
      const [from, to] = [dates[0], dates[dates.length - 1]];
      let missing: (SeenLesson & { key: string; subjectId: string | null })[];
      if (regularClasses.length) {
        missing = missingFromRegular(
          regularClasses.map((c) => ({
            id: c.id,
            weekday: c.weekday,
            startTime: c.startTime,
            endTime: c.endTime,
            title: subjectNames.get(c.subjectId) ?? "",
            subjectId: c.subjectId,
            room: c.room || null,
            teacher: c.teacher || null,
          })),
          read,
          from,
          to
        ).map((m) => ({ ...m, key: `missing::${m.classId}::${m.date}` }));
      } else {
        let usual = updateUsual((integration.usual as Record<string, UsualSlot> | undefined) ?? {}, read, formatDateInSchoolTz(now));
        const groups = new Set(read.map((l) => l.group).filter((g): g is string => !!g));
        const found = missingLessons(usual, read, groups, from, to);
        if (found.changedSlots.size) usual = Object.fromEntries(Object.entries(usual).filter(([k]) => !found.changedSlots.has(k)));
        await scheduleIntegrationService.saveUsualWeek(userId, usual);
        missing = found.missing.map((m) => ({ ...m, key: `missing::${m.slot}::${m.date}`, subjectId: resolveSubjectId(m.title) }));
      }
      for (const m of missing) {
        seenUids.add(m.key);
        items.push({
          externalUid: m.key,
          data: {
            source: "edupage",
            subjectId: m.subjectId,
            title: m.title,
            date: m.date,
            startTime: m.startTime,
            endTime: m.endTime,
            room: m.room,
            teacher: m.teacher,
            status: "cancelled",
            changeNote: null,
            group: m.group,
            changes: null,
            probablyCancelled: true,
          },
        });
      }
    }

    await scheduleEventsService.batchUpsertScheduleEvents(userId, existingDocs, items);
    await scheduleEventsService.pruneStaleFutureEvents(userId, existingDocs, seenUids, formatDateInSchoolTz(now));
    await scheduleEventsService.pruneOldEvents(existingDocs, formatDateInSchoolTz(addDays(now, -RETENTION_PAST_DAYS)));
    await scheduleEventsService.pruneBeyondWindow(existingDocs, formatDateInSchoolTz(rangeEnd));
    await scheduleIntegrationService.recordSyncResult(userId, "ok");
    return { ok: true, count: seenUids.size };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Could not process the calendar feed";
    await scheduleIntegrationService.recordSyncResult(userId, "error", message);
    return { ok: false, error: message };
  } finally {
    // Whatever was written (even part of it, if the sync failed midway), the next read comes from Firestore.
    scheduleEventsService.invalidateScheduleEvents(userId);
  }
}
