import { db, FieldValue } from "../config/firebase";
import { AppError } from "../utils/AppError";
import type { AuthPayload } from "../types";
import * as classesService from "./classes.service";
import * as subjectsService from "./subjects.service";
import { activeClassIds, log, membership, requireAdmin, requireMember } from "./classGroups.service";
import { readFeedLessons, type FeedLesson } from "./icsSync.service";
import { getIntegration } from "./scheduleIntegration.service";
import { missingLessons, updateUsual, type UsualSlot } from "../utils/missingLessons";

// A class's shared timetable. EduPage only gives each student a link to their own timetable, so a
// class pieces one together from a few classmates' links: lessons in everyone's feed are the whole
// class's; lessons with a group ("J1 1. skupina", "Chlapci") belong to that group. One link per
// group is enough (not one per combination of groups): a student's timetable is the whole-class
// lessons plus, for each group they are in, that group's lessons, from whichever link has them, with
// EduPage's live changes.
//
// The class admin turns it on (it is off by default: then everyone uses their own link, or none),
// and writes the questions new members answer to say which groups they are in ("English: group 1 or
// 2?"); each answer stands for one or more EduPage groups. Answers are required unless the admin
// allows skipping; a member who hasn't answered a question sees that question's lessons marked "pick
// your group". Members see their class's timetable instead of their own link unless they choose
// their own link in Settings (their link is never deleted).
//
// Documents:
//   classTimetables/<classId>        { enabled, allowSkip, welcome, questions, syncedAt, syncStatus, syncError }
//   classTimetableLessons/<classId>  { lessons: FeedLesson[], groups: { label, subjects, links }[], syncedAt, usual }
//     (usual: the lessons of a usual week, from earlier reads; EduPage leaves a cancelled lesson out,
//     so one missing from it is added as probably cancelled, utils/missingLessons.ts)
//   classTimetableLinks/<auto>       { classId, userId, email, icsUrl, addedAt, groups, lastSyncAt, lastError, label? }
//     (label: a link the admin added for someone else, "Ana's link"; without it, the adder's own)
//   classMembers/<classId>_<userId>  + timetableAnswers: { <questionId>: <answerId> }
//   users/<userId>                   + timetableSource: "personal" | <classId> (absent: the class, if any)

const configs = db.collection("classTimetables");
const lessonDocs = db.collection("classTimetableLessons");
const links = db.collection("classTimetableLinks");
const members = db.collection("classMembers");
const users = db.collection("users");
const groupsCollection = db.collection("classGroups");

export const MAX_LINKS = 8;
export const SYNC_EVERY_MS = 3 * 60 * 60 * 1000;

export interface Answer {
  id: string;
  label: string;
  /** The EduPage groups this answer stands for ("J1 1. skupina"). */
  groups: string[];
}
export interface Question {
  id: string;
  label: string;
  answers: Answer[];
  /** A follow-up: asked only when this earlier question got this answer ("German group" only for German). */
  showIf?: { questionId: string; answerId: string } | null;
}

/**
 * The questions this person is asked, given their answers: a follow-up only when its earlier question
 * (itself asked) got the answer it depends on. Questions are in order, so a follow-up comes after it.
 */
export function visibleQuestions(questions: Question[], answers: Record<string, string>): Question[] {
  const shown = new Set<string>();
  const out: Question[] = [];
  for (const q of questions) {
    const cond = q.showIf;
    if (cond && !(shown.has(cond.questionId) && answers[cond.questionId] === cond.answerId)) continue;
    shown.add(q.id);
    out.push(q);
  }
  return out;
}
/** An answer whose people get none of its lessons yet: no EduPage group, and no follow-up leads on from it. */
export function answerNeedsLink(answer: Answer, questions: Question[]): boolean {
  return answer.groups.length === 0 && !questions.some((q) => q.showIf?.answerId === answer.id);
}

export interface TimetableConfig {
  enabled: boolean;
  allowSkip: boolean;
  welcome: string | null;
  questions: Question[];
  syncedAt: string | null;
  syncStatus: "ok" | "error" | null;
  syncError: string | null;
}
interface GroupInfo {
  label: string;
  /** Subjects the group's lessons are in ("ANJ"). */
  subjects: string[];
  /** How many links have this group's lessons. */
  links: number;
}
interface LessonsDoc {
  lessons: FeedLesson[];
  groups: GroupInfo[];
  syncedAt: string | null;
  usual?: Record<string, UsualSlot>;
}

const DEFAULT_CONFIG: TimetableConfig = { enabled: false, allowSkip: false, welcome: null, questions: [], syncedAt: null, syncStatus: null, syncError: null };

// Kept in memory a minute (every timetable view of every member reads them); cleared on any change.
const TTL_MS = 60_000;
const configCache = new Map<string, { at: number; value: TimetableConfig }>();
const lessonsCache = new Map<string, { at: number; value: LessonsDoc }>();

export async function getConfig(classId: string): Promise<TimetableConfig> {
  const hit = configCache.get(classId);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
  const doc = await configs.doc(classId).get();
  const value = { ...DEFAULT_CONFIG, ...(doc.data() as Partial<TimetableConfig> | undefined) };
  configCache.set(classId, { at: Date.now(), value });
  return value;
}

async function getLessons(classId: string): Promise<LessonsDoc> {
  const hit = lessonsCache.get(classId);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
  const doc = await lessonDocs.doc(classId).get();
  const value = { lessons: [], groups: [], syncedAt: null, ...(doc.data() as Partial<LessonsDoc> | undefined) } as LessonsDoc;
  lessonsCache.set(classId, { at: Date.now(), value });
  return value;
}

function forget(classId: string) {
  configCache.delete(classId);
  lessonsCache.delete(classId);
}

function linkHost(url: string): string | null {
  try {
    return new URL(url.replace(/^webcal:\/\//i, "https://")).host;
  } catch {
    return null;
  }
}

// ---- Reading the links ----

/** Reads every link of a class and stores the lessons, merged (the same lesson in several links once). */
export async function syncClassTimetable(classId: string): Promise<{ ok: boolean; error?: string }> {
  const list = (await links.where("classId", "==", classId).get()).docs;
  const merged = new Map<string, FeedLesson>();
  const groupLinks = new Map<string, Set<string>>();
  const groupSubjects = new Map<string, Set<string>>();
  let failures = 0;
  const now = new Date().toISOString();

  for (const doc of list) {
    try {
      const lessons = await readFeedLessons(doc.data().icsUrl as string);
      const seen = new Set<string>();
      for (const l of lessons) {
        if (!merged.has(l.key)) merged.set(l.key, l);
        if (l.group) {
          seen.add(l.group);
          if (!groupLinks.has(l.group)) groupLinks.set(l.group, new Set());
          groupLinks.get(l.group)!.add(doc.id);
          if (!groupSubjects.has(l.group)) groupSubjects.set(l.group, new Set());
          groupSubjects.get(l.group)!.add(l.title);
        }
      }
      await doc.ref.update({ groups: [...seen].sort(), lastSyncAt: now, lastError: null });
    } catch (err) {
      failures++;
      await doc.ref.update({ lastSyncAt: now, lastError: err instanceof Error ? err.message : "Could not read the calendar" });
    }
  }

  const groups: GroupInfo[] = [...groupLinks.keys()]
    .sort((a, b) => a.localeCompare(b))
    .map((label) => ({ label, subjects: [...(groupSubjects.get(label) ?? [])].sort(), links: groupLinks.get(label)!.size }));
  const allFailed = list.length > 0 && failures === list.length;
  // A sync where every link failed keeps the lessons from the last good one.
  if (!allFailed) {
    const read = [...merged.values()];
    const previous = (await lessonDocs.doc(classId).get()).data()?.usual as Record<string, UsualSlot> | undefined;
    const today = now.slice(0, 10);
    let usual = updateUsual(previous ?? {}, read, today);
    const dates = read.map((l) => l.date).sort();
    const { missing, changedSlots } = dates.length
      ? missingLessons(usual, read, new Set(groupLinks.keys()), dates[0], dates[dates.length - 1])
      : { missing: [], changedSlots: new Set<string>() };
    if (changedSlots.size) usual = Object.fromEntries(Object.entries(usual).filter(([k]) => !changedSlots.has(k)));
    const inferred: FeedLesson[] = missing.map((m) => ({
      key: `missing:${m.slot}:${m.date}`,
      date: m.date,
      startTime: m.startTime,
      endTime: m.endTime,
      title: m.title,
      room: m.room,
      teacher: m.teacher,
      group: m.group,
      changes: null,
      status: "cancelled",
      changeNote: null,
      inferred: true,
    }));
    await lessonDocs.doc(classId).set({ lessons: [...read, ...inferred], groups, syncedAt: now, usual });
  }
  const error = failures ? `${failures} of ${list.length} links couldn't be read` : null;
  await configs.doc(classId).set({ syncedAt: now, syncStatus: allFailed ? "error" : "ok", syncError: error }, { merge: true });
  forget(classId);
  return allFailed ? { ok: false, error: error ?? undefined } : { ok: true };
}

/** For the periodic loop (config/scheduler.ts): classes with the timetable on, and when they were last read. */
export async function listEnabledTimetables(): Promise<{ classId: string; syncedAtMs: number | null }[]> {
  const snap = await configs.where("enabled", "==", true).get();
  return snap.docs.map((d) => ({ classId: d.id, syncedAtMs: d.data().syncedAt ? Date.parse(d.data().syncedAt) : null }));
}

// ---- What members and the admin see ----

/** The class's timetable settings, links and groups; for the admin also everyone's answers. */
export async function timetableView(userId: string, classId: string) {
  const { me } = await requireMember(classId, userId);
  const isAdmin = me.role === "admin";
  const [config, data, linkSnap, myMember, user, integration] = await Promise.all([
    getConfig(classId),
    getLessons(classId),
    links.where("classId", "==", classId).get(),
    members.doc(`${classId}_${userId}`).get(),
    users.doc(userId).get(),
    getIntegration(userId),
  ]);
  const myAnswers = (myMember.data()?.timetableAnswers ?? {}) as Record<string, string>;

  let memberAnswers: { userId: string; email: string; name: string | null; answers: Record<string, string> }[] | null = null;
  if (isAdmin) {
    const list = await members.where("classId", "==", classId).get();
    const ids = list.docs.map((d) => d.data().userId as string);
    const userDocs = ids.length ? await db.getAll(...ids.map((id) => users.doc(id))) : [];
    const names = new Map(userDocs.map((d) => [d.id, (d.data()?.name as string | undefined) ?? null]));
    memberAnswers = list.docs
      .map((d) => ({ userId: d.data().userId as string, email: d.data().email as string, name: names.get(d.data().userId) ?? null, answers: (d.data().timetableAnswers ?? {}) as Record<string, string> }))
      .sort((a, b) => a.email.localeCompare(b.email));
  }

  // For the admin: groups members said they're in that no link covers (they get none of those
  // lessons until someone in the group adds their link), and members who haven't answered yet.
  let attention: { uncovered: { questionId: string; answerId: string; members: number }[]; unansweredMembers: number } | null = null;
  if (memberAnswers && config.enabled && config.questions.length) {
    const counts = new Map<string, number>();
    let unansweredMembers = 0;
    for (const m of memberAnswers) {
      const shown = visibleQuestions(config.questions, m.answers);
      if (shown.some((q) => !m.answers[q.id])) unansweredMembers++;
      for (const q of shown) {
        const a = q.answers.find((x) => x.id === m.answers[q.id]);
        if (a && answerNeedsLink(a, config.questions)) counts.set(`${q.id}:${a.id}`, (counts.get(`${q.id}:${a.id}`) ?? 0) + 1);
      }
    }
    attention = {
      uncovered: [...counts.entries()].map(([k, n]) => ({ questionId: k.split(":")[0], answerId: k.split(":")[1], members: n })),
      unansweredMembers,
    };
  }

  const source = (user.data()?.timetableSource as string | undefined) ?? null;
  return {
    enabled: config.enabled,
    allowSkip: config.allowSkip,
    welcome: config.welcome,
    questions: config.questions,
    syncedAt: config.syncedAt,
    syncStatus: config.syncStatus,
    syncError: config.syncError,
    groups: data.groups,
    // Links are classmates' private links: nobody sees the address, only who added it and what it covers.
    links: linkSnap.docs
      .filter((d) => isAdmin || d.data().userId === userId)
      .map((d) => ({
        id: d.id,
        addedBy: d.data().email as string,
        label: (d.data().label as string | undefined) ?? null,
        mine: d.data().userId === userId && !d.data().label,
        host: linkHost(d.data().icsUrl as string),
        groups: (d.data().groups ?? []) as string[],
        lastSyncAt: (d.data().lastSyncAt as string | undefined) ?? null,
        lastError: (d.data().lastError as string | undefined) ?? null,
      })),
    linkCount: linkSnap.size,
    maxLinks: MAX_LINKS,
    myAnswers,
    unanswered: config.enabled ? visibleQuestions(config.questions, myAnswers).filter((q) => !myAnswers[q.id]).map((q) => q.id) : [],
    // Whether this class's timetable is the one you see (you can switch to your own link in Settings).
    usingThis: (await timetableClassFor(userId)) === classId,
    // You chose your own link in Settings.
    prefersOwnLink: source === "personal",
    memberAnswers,
    attention,
    // You have a timetable link in Settings, so you can add it here with one tap (the address isn't sent).
    hasSettingsLink: Boolean(integration?.icsUrl && integration.connected),
  };
}

function checkQuestions(questions: Question[]) {
  const ids = new Set<string>();
  for (const q of questions) {
    if (ids.has(q.id)) throw AppError.badRequest("Two questions have the same id.", "BAD_QUESTIONS");
    ids.add(q.id);
    const answerIds = new Set(q.answers.map((a) => a.id));
    if (answerIds.size !== q.answers.length) throw AppError.badRequest("Two answers of a question have the same id.", "BAD_QUESTIONS");
    // A follow-up depends on an answer of a question before it.
    if (q.showIf) {
      const parent = questions.find((x) => x.id === q.showIf!.questionId);
      if (!parent || questions.indexOf(parent) >= questions.indexOf(q) || !parent.answers.some((a) => a.id === q.showIf!.answerId)) {
        throw AppError.badRequest("A follow-up question must depend on an answer of a question before it.", "BAD_QUESTIONS");
      }
    }
  }
}

export async function updateConfig(user: AuthPayload, classId: string, input: { enabled: boolean; allowSkip: boolean; welcome: string | null; questions: Question[] }) {
  const { cls } = await requireAdmin(classId, user.userId);
  checkQuestions(input.questions);
  const before = await getConfig(classId);
  await configs.doc(classId).set({ enabled: input.enabled, allowSkip: input.allowSkip, welcome: input.welcome?.trim() || null, questions: input.questions }, { merge: true });
  forget(classId);
  if (before.enabled !== input.enabled) await log(classId, cls.data()!.name, input.enabled ? "timetable_on" : "timetable_off", user);
  return timetableView(user.userId, classId);
}

/**
 * A member adds their own EduPage link to the class (pasted, or the one they connected in
 * Settings). The admin can also add classmates' links, each with a name. It is read at once.
 */
export async function addLink(user: AuthPayload, classId: string, input: { icsUrl?: string; fromSettings?: boolean; label?: string }) {
  const { cls, me } = await requireMember(classId, user.userId);
  const label = input.label?.trim() || null;
  if (label && me.role !== "admin") throw AppError.forbidden("Only the class admin can do this.");
  let icsUrl = input.icsUrl ?? "";
  if (input.fromSettings) {
    const integration = await getIntegration(user.userId);
    if (!integration?.icsUrl || !integration.connected) throw AppError.badRequest("You haven't connected a timetable link in Settings.", "NO_SETTINGS_LINK");
    icsUrl = integration.icsUrl;
  }
  const existing = await links.where("classId", "==", classId).get();
  if (!label && existing.docs.some((d) => d.data().userId === user.userId && !d.data().label)) {
    throw AppError.badRequest("You've already added your link to this class. Remove it first to add another.", "LINK_EXISTS");
  }
  if (existing.docs.some((d) => d.data().icsUrl === icsUrl)) throw AppError.badRequest("This link is already in the class.", "LINK_EXISTS");
  if (existing.size >= MAX_LINKS) throw AppError.badRequest(`A class can have at most ${MAX_LINKS} links.`, "TOO_MANY_LINKS");
  // Read it once before keeping it, so a wrong link is refused straight away.
  try {
    await readFeedLessons(icsUrl);
  } catch {
    throw AppError.badRequest("Couldn't read this calendar link. Check it is your EduPage calendar link.", "LINK_UNREADABLE");
  }
  await links.add({ classId, userId: user.userId, email: user.email, icsUrl, label, addedAt: new Date().toISOString(), groups: [], lastSyncAt: null, lastError: null });
  await log(classId, cls.data()!.name, "timetable_link_added", user);
  await syncClassTimetable(classId);
  return timetableView(user.userId, classId);
}

export async function removeLink(user: AuthPayload, classId: string, linkId: string) {
  const { cls, me } = await requireMember(classId, user.userId);
  const doc = await links.doc(linkId).get();
  if (!doc.exists || doc.data()!.classId !== classId) throw AppError.notFound("link");
  if (doc.data()!.userId !== user.userId && me.role !== "admin") throw AppError.forbidden("Only the class admin can do this.");
  await doc.ref.delete();
  await log(classId, cls.data()!.name, "timetable_link_removed", user, doc.data()!.email as string);
  await syncClassTimetable(classId);
  return timetableView(user.userId, classId);
}

export async function syncNow(user: AuthPayload, classId: string) {
  await requireAdmin(classId, user.userId);
  await syncClassTimetable(classId);
  return timetableView(user.userId, classId);
}

function validAnswers(config: TimetableConfig, answers: Record<string, string>) {
  const clean: Record<string, string> = {};
  for (const [qid, aid] of Object.entries(answers)) {
    const q = config.questions.find((x) => x.id === qid);
    if (q && q.answers.some((a) => a.id === aid)) clean[qid] = aid;
  }
  return clean;
}

/** Your answers (which groups you are in). The admin can set anyone's with `targetId`. */
export async function setAnswers(user: AuthPayload, classId: string, answers: Record<string, string>, targetId?: string) {
  if (targetId && targetId !== user.userId) await requireAdmin(classId, user.userId);
  else await requireMember(classId, user.userId);
  const who = targetId ?? user.userId;
  if (!(await membership(classId, who))) throw AppError.notFound("member");
  const config = await getConfig(classId);
  await members.doc(`${classId}_${who}`).update({ timetableAnswers: validAnswers(config, answers), timetableAnsweredAt: new Date().toISOString() });
  return timetableView(user.userId, classId);
}

// ---- Serving a member's timetable ----

/** The class whose timetable this person sees, or null for their own link. */
export async function timetableClassFor(userId: string): Promise<string | null> {
  const [classIds, user] = await Promise.all([activeClassIds(userId), users.doc(userId).get()]);
  const source = user.data()?.timetableSource as string | undefined;
  if (source === "personal") return null;
  // Only a class timetable that is on and has lessons: one being set up doesn't blank anyone's timetable.
  const enabled: string[] = [];
  for (const id of classIds) if ((await getConfig(id)).enabled && (await getLessons(id)).lessons.length > 0) enabled.push(id);
  if (source && enabled.includes(source)) return source;
  return enabled[0] ?? null;
}

/** "personal", or a class you're in: which timetable you see. */
export async function setTimetableSource(userId: string, source: string) {
  if (source !== "personal" && !(await activeClassIds(userId)).includes(source)) throw AppError.notFound("class");
  await users.doc(userId).update({ timetableSource: source, updatedAt: FieldValue.serverTimestamp() });
}

/** The classes whose timetable you could see, for the switch in Settings. */
export async function timetableOptions(userId: string) {
  const classIds = await activeClassIds(userId);
  const out: { id: string; name: string }[] = [];
  for (const id of classIds) {
    if (!(await getConfig(id)).enabled || (await getLessons(id)).lessons.length === 0) continue;
    const doc = await groupsCollection.doc(id).get();
    if (doc.exists) out.push({ id, name: doc.data()!.name as string });
  }
  return out;
}

async function subjectResolver(userId: string) {
  const fixed = new Set((await classesService.listClasses(userId)).map((c) => (c as { subjectId?: string | null }).subjectId).filter((id): id is string => !!id));
  const byName = new Map<string, string>();
  for (const s of await subjectsService.listSubjects(userId)) if (fixed.has(s.id)) byName.set(s.name.trim().toLowerCase(), s.id);
  return (title: string) => byName.get(title.trim().toLowerCase()) ?? null;
}

/**
 * This person's lessons from their class's timetable, shaped like their own imported lessons: the
 * whole-class lessons, their groups' lessons, and lessons of groups they haven't picked yet (marked
 * `pendingGroup`). Lessons of the other answer of a question they answered are left out.
 */
export async function classEventsFor(userId: string, classId: string, from?: string, to?: string) {
  const [config, data, me, subjectOf] = await Promise.all([getConfig(classId), getLessons(classId), members.doc(`${classId}_${userId}`).get(), subjectResolver(userId)]);
  const answers = (me.data()?.timetableAnswers ?? {}) as Record<string, string>;
  const chosen = new Set<string>();
  const notChosen = new Set<string>();
  const pending = new Set<string>();
  // A follow-up you aren't asked (you're in Spanish, so not "German group"): none of its groups are yours.
  const visible = new Set(visibleQuestions(config.questions, answers).map((q) => q.id));
  for (const q of config.questions) {
    if (!visible.has(q.id)) {
      for (const a of q.answers) a.groups.forEach((g) => notChosen.add(g));
      continue;
    }
    const picked = answers[q.id];
    for (const a of q.answers) {
      for (const g of a.groups) {
        if (!picked) pending.add(g);
        else if (a.id === picked) chosen.add(g);
        else notChosen.add(g);
      }
    }
  }
  const inRange = data.lessons.filter((l) => (!from || l.date >= from) && (!to || l.date <= to));
  const mine = inRange.filter((l) => !l.group || chosen.has(l.group) || !notChosen.has(l.group));
  const placeholders = unknownGroupLessons(config.questions, answers, inRange, mine);
  return mine
    .map((l) => ({
      id: `class-${classId}-${l.key}`,
      userId,
      externalUid: l.key,
      source: "edupage",
      subjectId: subjectOf(l.title),
      title: l.title,
      date: l.date,
      startTime: l.startTime,
      endTime: l.endTime,
      room: l.room,
      teacher: l.teacher,
      status: l.status,
      changeNote: l.changeNote,
      group: l.group,
      changes: l.changes,
      // Missing from EduPage's export but part of the usual week.
      probablyCancelled: l.inferred === true,
      // A group lesson you haven't said whether you attend.
      pendingGroup: Boolean(l.group && pending.has(l.group) && !chosen.has(l.group)),
      fromClass: classId,
      unknownGroup: false,
    }))
    .concat(
      placeholders.map((p) => ({
        id: `class-${classId}-unknown-${p.date}-${p.startTime}-${p.title}`,
        userId,
        externalUid: `unknown::${p.date}::${p.startTime}`,
        source: "edupage",
        subjectId: subjectOf(p.title),
        title: p.title,
        date: p.date,
        startTime: p.startTime,
        endTime: p.endTime,
        room: null,
        teacher: null,
        status: "scheduled" as const,
        changeNote: null,
        group: p.group,
        changes: null,
        probablyCancelled: false,
        pendingGroup: false,
        fromClass: classId,
        // Your group's lesson, at the time the split's other group has theirs: no link covers yours yet.
        unknownGroup: true,
      }))
    )
    .sort((a, b) => `${a.date}${a.startTime}`.localeCompare(`${b.date}${b.startTime}`));
}

/**
 * Lessons of a group no link covers, so they aren't missing from the timetable: you answered with
 * a group no EduPage group stands for ("English: Group 2", "Spanish group: Group 1"). Groups of a
 * split usually have their lessons at the same time, so the times come from the split's other
 * groups (the other answers of the question; for a follow-up with none, the other follow-ups of the
 * question above it, e.g. German groups' lessons for Spanish, named after your answer there). Shown
 * as "group unknown", without room or teacher, and only where you have no other lesson.
 */
function unknownGroupLessons(questions: Question[], answers: Record<string, string>, lessons: FeedLesson[], mine: FeedLesson[]) {
  const shown = visibleQuestions(questions, answers);
  const out: { date: string; startTime: string; endTime: string; title: string; group: string }[] = [];
  const groupsOf = (qs: Question[], except?: string) => new Set(qs.flatMap((q) => q.answers.filter((a) => a.id !== except).flatMap((a) => a.groups)));
  for (const q of shown) {
    const a = q.answers.find((x) => x.id === answers[q.id]);
    if (!a || !answerNeedsLink(a, questions)) continue;
    let source = groupsOf([q], a.id);
    let title: string | null = null;
    if (source.size === 0 && q.showIf) {
      const parent = questions.find((x) => x.id === q.showIf!.questionId);
      const parentAnswer = parent?.answers.find((x) => x.id === q.showIf!.answerId);
      if (parent && parentAnswer) {
        const others = questions.filter((x) => x.showIf?.questionId === parent.id && x.id !== q.id);
        source = new Set([...groupsOf(others), ...groupsOf([parent], parentAnswer.id)]);
        title = parentAnswer.label;
      }
    }
    if (source.size === 0) continue;
    for (const l of lessons) {
      if (!l.group || !source.has(l.group) || l.inferred) continue;
      const busy = mine.some((m) => m.date === l.date && m.startTime < l.endTime && m.endTime > l.startTime);
      if (busy || out.some((o) => o.date === l.date && o.startTime === l.startTime)) continue;
      out.push({ date: l.date, startTime: l.startTime, endTime: l.endTime, title: title ?? l.title, group: `${q.label}: ${a.label}` });
    }
  }
  return out;
}

/** For the schedule's status line: which class, when it was read, and questions not answered yet. */
export async function classSourceStatus(userId: string, classId: string) {
  const [config, cls, me] = await Promise.all([getConfig(classId), groupsCollection.doc(classId).get(), members.doc(`${classId}_${userId}`).get()]);
  const answers = (me.data()?.timetableAnswers ?? {}) as Record<string, string>;
  return {
    classId,
    className: (cls.data()?.name as string | undefined) ?? "",
    syncedAt: config.syncedAt,
    syncStatus: config.syncStatus,
    syncError: config.syncError,
    unanswered: visibleQuestions(config.questions, answers).filter((q) => !answers[q.id]).length,
  };
}
