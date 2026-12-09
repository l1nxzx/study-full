import type { ClassQuestion } from "@/types";

// A class's groups: the questions members answer (services/classQuestions.service.ts on the
// server), and helpers for the editor: which questions a person is asked, and the questions as a
// tree (follow-ups under the question they depend on).

function newId() {
  return Math.random().toString(36).slice(2, 10);
}

export function emptyQuestion(): ClassQuestion {
  return { id: newId(), label: "", answers: [{ id: newId(), label: "" }, { id: newId(), label: "" }] };
}

export function emptyAnswer() {
  return { id: newId(), label: "" };
}

/**
 * The questions a person is asked, given their answers: a follow-up only when its earlier question
 * (itself asked) got the answer it depends on. Same rule as the server's visibleQuestions.
 */
export function visibleQuestions(questions: ClassQuestion[], answers: Record<string, string>): ClassQuestion[] {
  const shown = new Set<string>();
  const out: ClassQuestion[] = [];
  for (const q of questions) {
    const cond = q.showIf;
    if (cond && !(shown.has(cond.questionId) && answers[cond.questionId] === cond.answerId)) continue;
    shown.add(q.id);
    out.push(q);
  }
  return out;
}

// ---- The questions as a tree, for the editor ----
// Stored flat, in the order they're asked; a follow-up (showIf) belongs to the question it depends
// on and is kept right after it, its own follow-ups after it. The editor shows that nesting, and
// moves and removes whole branches.

const parentOf = (q: ClassQuestion) => q.showIf?.questionId ?? null;

/** The questions directly under `parentId` (null: the top ones), in order. */
export function childQuestions(questions: ClassQuestion[], parentId: string | null): ClassQuestion[] {
  return questions.filter((q) => parentOf(q) === parentId);
}

/** Puts each follow-up right after the question it depends on (the order members are asked in). */
export function treeOrder(questions: ClassQuestion[]): ClassQuestion[] {
  const ids = new Set(questions.map((q) => q.id));
  // A follow-up whose question is gone becomes a top question.
  const fixed = questions.map((q) => (q.showIf && !ids.has(q.showIf.questionId) ? { ...q, showIf: null } : q));
  const out: ClassQuestion[] = [];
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
export function branchIds(questions: ClassQuestion[], id: string): Set<string> {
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
export function moveQuestion(questions: ClassQuestion[], id: string, by: -1 | 1): ClassQuestion[] {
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

export function removeBranch(questions: ClassQuestion[], id: string): ClassQuestion[] {
  const gone = branchIds(questions, id);
  return questions.filter((q) => !gone.has(q.id));
}

export function addFollowUp(questions: ClassQuestion[], parent: ClassQuestion): ClassQuestion[] {
  const q = { ...emptyQuestion(), showIf: { questionId: parent.id, answerId: parent.answers[0]?.id ?? "" } };
  return treeOrder([...questions, q]);
}
