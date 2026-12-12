import { db } from "../config/firebase";
import { AppError } from "../utils/AppError";
import type { AuthPayload } from "../types";
import { activeClassIds, membership, requireAdmin, requireMember } from "./classGroups.service";

// A class's groups: questions the class admin writes ("Second language: German or Spanish?",
// "German group: 1 or 2?"), answered by each member after joining and later on the class page.
// An answer is a group of the class, so notes and tests can be shared with just that group (the
// people who answered it) instead of the whole class (sharing.service.ts, tests.service.ts).
// Nothing here touches anyone's timetable: every account has its own.
//
// A question can be a follow-up: asked only when an earlier question got a given answer, so nobody
// is asked about a group they can't be in. Questions are stored in the order they're asked, each
// follow-up right after the question it depends on.
//
// Documents:
//   classQuestions/<classId>        { allowSkip, welcome, questions }
//   classMembers/<classId>_<userId> + groupAnswers: { <questionId>: <answerId> }, groupAnsweredAt

const configs = db.collection("classQuestions");
const members = db.collection("classMembers");
const users = db.collection("users");

export interface Answer {
  id: string;
  label: string;
}
export interface Question {
  id: string;
  label: string;
  answers: Answer[];
  /** A follow-up: asked only when this earlier question got this answer ("German group" only for German). */
  showIf?: { questionId: string; answerId: string } | null;
}
export interface QuestionsConfig {
  allowSkip: boolean;
  welcome: string | null;
  questions: Question[];
}

const DEFAULT_CONFIG: QuestionsConfig = { allowSkip: false, welcome: null, questions: [] };

/**
 * The questions this person is asked, given their answers: a follow-up only when its earlier question
 * (itself asked) got the answer it depends on.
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

// Kept in memory a minute (every access check on a group-shared note reads them); cleared on a change.
const TTL_MS = 60_000;
const configCache = new Map<string, { at: number; value: QuestionsConfig }>();

export async function getConfig(classId: string): Promise<QuestionsConfig> {
  const hit = configCache.get(classId);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
  const doc = await configs.doc(classId).get();
  const data = doc.data() as Partial<QuestionsConfig> | undefined;
  const value = { ...DEFAULT_CONFIG, ...data, questions: data?.questions ?? [] };
  configCache.set(classId, { at: Date.now(), value });
  return value;
}

// ---- Which groups a person is in, for access checks ----

const groupsCache = new Map<string, { at: number; value: Map<string, Set<string>> }>();

export function groupKey(questionId: string, answerId: string) {
  return `${questionId}:${answerId}`;
}

/** For each class this person is in: the groups they're in ("questionId:answerId"), only answers still asked. */
export async function groupsOf(userId: string): Promise<Map<string, Set<string>>> {
  const hit = groupsCache.get(userId);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
  const classIds = await activeClassIds(userId);
  const out = new Map<string, Set<string>>();
  if (classIds.length) {
    const docs = await db.getAll(...classIds.map((id) => members.doc(`${id}_${userId}`)));
    for (const d of docs) {
      const classId = d.data()?.classId as string | undefined;
      if (!classId) continue;
      const answers = (d.data()?.groupAnswers ?? {}) as Record<string, string>;
      const shown = visibleQuestions((await getConfig(classId)).questions, answers);
      out.set(classId, new Set(shown.filter((q) => answers[q.id]).map((q) => groupKey(q.id, answers[q.id]))));
    }
  }
  if (groupsCache.size > 5000) groupsCache.clear();
  groupsCache.set(userId, { at: Date.now(), value: out });
  return out;
}

/** The name of a group for showing ("Spanish group: 1"), or null when it no longer exists. */
export async function groupLabel(classId: string, questionId: string, answerId: string): Promise<string | null> {
  const q = (await getConfig(classId)).questions.find((x) => x.id === questionId);
  const a = q?.answers.find((x) => x.id === answerId);
  return q && a ? `${q.label}: ${a.label}` : null;
}

// ---- What members and the admin see ----

export async function questionsView(userId: string, classId: string) {
  const { me } = await requireMember(classId, userId);
  const isAdmin = me.role === "admin";
  const [config, myMember] = await Promise.all([getConfig(classId), members.doc(`${classId}_${userId}`).get()]);
  const myAnswers = (myMember.data()?.groupAnswers ?? {}) as Record<string, string>;

  // Everyone's answers: the admin sees and sets them; members see who is in each group (names only),
  // to know whom to ask for notes.
  const list = await members.where("classId", "==", classId).get();
  const ids = list.docs.map((d) => d.data().userId as string);
  const userDocs = ids.length ? await db.getAll(...ids.map((id) => users.doc(id))) : [];
  const names = new Map(userDocs.map((d) => [d.id, (d.data()?.name as string | undefined) ?? null]));
  const all = list.docs
    .map((d) => ({ userId: d.data().userId as string, email: d.data().email as string, name: names.get(d.data().userId) ?? null, answers: (d.data().groupAnswers ?? {}) as Record<string, string> }))
    .sort((a, b) => (a.name ?? a.email).localeCompare(b.name ?? b.email));
  const memberAnswers = isAdmin ? all : null;
  const groupMembers: Record<string, string[]> = {};
  for (const m of all) {
    for (const q of visibleQuestions(config.questions, m.answers)) {
      const a = m.answers[q.id];
      if (!a) continue;
      // Names only (an empty one: someone who hasn't set a name; the app shows "A classmate").
      (groupMembers[groupKey(q.id, a)] ??= []).push(m.name ?? (isAdmin ? m.email : ""));
    }
  }
  const unansweredMembers = memberAnswers
    ? memberAnswers.filter((m) => visibleQuestions(config.questions, m.answers).some((q) => !m.answers[q.id])).length
    : null;

  return {
    allowSkip: config.allowSkip,
    welcome: config.welcome,
    questions: config.questions,
    myAnswers,
    unanswered: visibleQuestions(config.questions, myAnswers).filter((q) => !myAnswers[q.id]).map((q) => q.id),
    memberAnswers,
    unansweredMembers,
    /** Names of the people in each group ("questionId:answerId"). */
    groupMembers,
  };
}

function checkQuestions(questions: Question[]) {
  const ids = new Set<string>();
  for (const q of questions) {
    if (ids.has(q.id)) throw AppError.badRequest("Two questions have the same id.", "BAD_QUESTIONS");
    ids.add(q.id);
    const answerIds = new Set(q.answers.map((a) => a.id));
    if (answerIds.size !== q.answers.length) throw AppError.badRequest("Two answers of a question have the same id.", "BAD_QUESTIONS");
    if (q.showIf) {
      const parent = questions.find((x) => x.id === q.showIf!.questionId);
      if (!parent || questions.indexOf(parent) >= questions.indexOf(q) || !parent.answers.some((a) => a.id === q.showIf!.answerId)) {
        throw AppError.badRequest("A follow-up question must depend on an answer of a question before it.", "BAD_QUESTIONS");
      }
    }
  }
}

export async function updateConfig(user: AuthPayload, classId: string, input: QuestionsConfig) {
  await requireAdmin(classId, user.userId);
  checkQuestions(input.questions);
  await configs.doc(classId).set({
    allowSkip: input.allowSkip,
    welcome: input.welcome?.trim() || null,
    questions: input.questions.map((q) => ({ id: q.id, label: q.label, answers: q.answers.map((a) => ({ id: a.id, label: a.label })), showIf: q.showIf ?? null })),
  });
  configCache.delete(classId);
  groupsCache.clear();
  return questionsView(user.userId, classId);
}

function validAnswers(config: QuestionsConfig, answers: Record<string, string>) {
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
  await members.doc(`${classId}_${who}`).update({ groupAnswers: validAnswers(config, answers), groupAnsweredAt: new Date().toISOString() });
  groupsCache.delete(who);
  return questionsView(user.userId, classId);
}

/** When a class is deleted. */
export function deleteConfigInBatch(batch: FirebaseFirestore.WriteBatch, classId: string) {
  batch.delete(configs.doc(classId));
  configCache.delete(classId);
}
