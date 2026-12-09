import type { TimetableAnswer, TimetableQuestion } from "@/types";

// Suggested questions from the groups EduPage writes on lessons (a class's shared timetable). Groups
// of one split share a name: "J1 1. skupina" and "J1 2. skupina" are split "J1"; "RIM1" and "RIM2"
// are split "RIM"; "Chlapci" and "Dievčatá" are PE. Each split becomes a question with one answer
// per group. A split whose other groups aren't in any link yet gets an "other group" answer, so the
// people in it can still say so (and don't see the known group's lessons). The admin renames, merges
// and edits them before saving.

function newId() {
  return Math.random().toString(36).slice(2, 10);
}

function splitOf(label: string): { key: string; answer: string } {
  const numbered = label.match(/^(.*?)\s*(\d+)\.\s*skupina$/i);
  if (numbered) return { key: numbered[1] || label, answer: `${numbered[2]}. skupina` };
  const glued = label.match(/^([A-Za-zÁ-žÀ-ÿ]+?)(\d+)$/u);
  if (glued) return { key: glued[1], answer: label };
  if (/^(chlapci|dievčatá|dievcata|boys|girls)$/i.test(label)) return { key: "TSV", answer: label };
  return { key: label, answer: label };
}

interface SuggestLabels {
  otherGroup: string;
  /** "Language (NEJ, SPJ)": a split whose groups are in different subjects. */
  language: (subjects: string) => string;
  /** "NEJ group": the follow-up for one of those subjects. */
  groupOf: (subject: string) => string;
}

export function suggestQuestions(groups: { label: string; subjects: string[] }[], labels: SuggestLabels): TimetableQuestion[] {
  const bySplit = new Map<string, { subjects: Set<string>; answers: { label: string; group: string; subjects: string[] }[] }>();
  for (const g of groups) {
    const { key, answer } = splitOf(g.label);
    if (!bySplit.has(key)) bySplit.set(key, { subjects: new Set(), answers: [] });
    const entry = bySplit.get(key)!;
    g.subjects.forEach((s) => entry.subjects.add(s));
    entry.answers.push({ label: answer, group: g.label, subjects: g.subjects });
  }
  const out: TimetableQuestion[] = [];
  const groupQuestion = (label: string, answers: { label: string; group: string }[], showIf: TimetableQuestion["showIf"] = null): TimetableQuestion => {
    const list = [...answers].sort((a, b) => a.label.localeCompare(b.label)).map((a) => ({ id: newId(), label: a.label, groups: [a.group] }));
    if (list.length < 2) list.push({ id: newId(), label: labels.otherGroup, groups: [] });
    return { id: newId(), label, answers: list, showIf };
  };
  for (const [key, entry] of bySplit) {
    // One split, groups in different subjects (EduPage's "J2" for German and Spanish groups): first
    // which subject, then a follow-up per subject for its group.
    const bySubject = new Map<string, { label: string; group: string }[]>();
    for (const a of entry.answers) {
      const subject = a.subjects.join(", ") || key;
      if (!bySubject.has(subject)) bySubject.set(subject, []);
      bySubject.get(subject)!.push(a);
    }
    if (bySubject.size > 1) {
      const subjects = [...bySubject.keys()].sort();
      const parent: TimetableQuestion = { id: newId(), label: labels.language(subjects.join(", ")), answers: subjects.map((s) => ({ id: newId(), label: s, groups: [] })), showIf: null };
      out.push(parent);
      for (const [i, subject] of subjects.entries()) {
        out.push(groupQuestion(labels.groupOf(subject), bySubject.get(subject)!, { questionId: parent.id, answerId: parent.answers[i].id }));
      }
    } else {
      const subjects = [...entry.subjects];
      out.push(groupQuestion(subjects.length ? subjects.join(", ") : key, entry.answers));
    }
  }
  return out;
}

export function emptyQuestion(): TimetableQuestion {
  return { id: newId(), label: "", answers: [{ id: newId(), label: "", groups: [] }, { id: newId(), label: "", groups: [] }] };
}

export function emptyAnswer() {
  return { id: newId(), label: "", groups: [] as string[] };
}

/**
 * The questions a person is asked, given their answers: a follow-up only when its earlier question
 * (itself asked) got the answer it depends on. Same rule as the server's visibleQuestions.
 */
export function visibleQuestions(questions: TimetableQuestion[], answers: Record<string, string>): TimetableQuestion[] {
  const shown = new Set<string>();
  const out: TimetableQuestion[] = [];
  for (const q of questions) {
    const cond = q.showIf;
    if (cond && !(shown.has(cond.questionId) && answers[cond.questionId] === cond.answerId)) continue;
    shown.add(q.id);
    out.push(q);
  }
  return out;
}

/**
 * An answer whose people get none of its group's lessons yet: it stands for no EduPage group (no
 * link has that group's lessons) and no follow-up question hangs off it (as "German" leads on).
 */
export function answerNeedsLink(answer: TimetableAnswer, questions: TimetableQuestion[]): boolean {
  return answer.groups.length === 0 && !questions.some((q) => q.showIf?.answerId === answer.id);
}

// ---- The questions as a tree, for the editor ----
// Stored flat, in the order they're asked; a follow-up (showIf) belongs to the question it depends
// on and is kept right after it, its own follow-ups after it. The editor shows that nesting, and
// moves and removes whole branches.

const parentOf = (q: TimetableQuestion) => q.showIf?.questionId ?? null;

/** The questions directly under `parentId` (null: the top ones), in order. */
export function childQuestions(questions: TimetableQuestion[], parentId: string | null): TimetableQuestion[] {
  return questions.filter((q) => parentOf(q) === parentId);
}

/** Puts each follow-up right after the question it depends on (the order members are asked in). */
export function treeOrder(questions: TimetableQuestion[]): TimetableQuestion[] {
  const ids = new Set(questions.map((q) => q.id));
  // A follow-up whose question is gone becomes a top question.
  const fixed = questions.map((q) => (q.showIf && !ids.has(q.showIf.questionId) ? { ...q, showIf: null } : q));
  const out: TimetableQuestion[] = [];
  const add = (parentId: string | null) => {
    for (const q of childQuestions(fixed, parentId)) {
      out.push(q);
      add(q.id);
    }
  };
  add(null);
  return out;
}

/** A question and every follow-up under it. */
export function branchIds(questions: TimetableQuestion[], id: string): Set<string> {
  const ids = new Set([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const q of questions) {
      const p = parentOf(q);
      if (p && ids.has(p) && !ids.has(q.id)) {
        ids.add(q.id);
        grew = true;
      }
    }
  }
  return ids;
}

/** Moves a question (with its follow-ups) one place up or down among the questions beside it. */
export function moveQuestion(questions: TimetableQuestion[], id: string, by: -1 | 1): TimetableQuestion[] {
  const q = questions.find((x) => x.id === id);
  if (!q) return questions;
  const siblings = childQuestions(questions, parentOf(q));
  const i = siblings.findIndex((x) => x.id === id);
  const j = i + by;
  if (j < 0 || j >= siblings.length) return questions;
  const order = [...siblings];
  [order[i], order[j]] = [order[j], order[i]];
  // The siblings' places in the list keep their spots; who sits in them changes.
  let k = 0;
  const swapped = questions.map((x) => (parentOf(x) === parentOf(q) ? order[k++] : x));
  return treeOrder(swapped);
}

export function removeBranch(questions: TimetableQuestion[], id: string): TimetableQuestion[] {
  const gone = branchIds(questions, id);
  return questions.filter((q) => !gone.has(q.id));
}

export function addFollowUp(questions: TimetableQuestion[], parent: TimetableQuestion): TimetableQuestion[] {
  const q = { ...emptyQuestion(), showIf: { questionId: parent.id, answerId: parent.answers[0]?.id ?? "" } };
  return treeOrder([...questions, q]);
}
