import type { TimetableQuestion } from "@/types";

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

export function suggestQuestions(groups: { label: string; subjects: string[] }[], otherGroupLabel: string): TimetableQuestion[] {
  const bySplit = new Map<string, { subjects: Set<string>; answers: { label: string; group: string }[] }>();
  for (const g of groups) {
    const { key, answer } = splitOf(g.label);
    if (!bySplit.has(key)) bySplit.set(key, { subjects: new Set(), answers: [] });
    const entry = bySplit.get(key)!;
    g.subjects.forEach((s) => entry.subjects.add(s));
    entry.answers.push({ label: answer, group: g.label });
  }
  return [...bySplit.entries()].map(([key, entry]) => {
    const answers = entry.answers
      .sort((a, b) => a.label.localeCompare(b.label))
      .map((a) => ({ id: newId(), label: a.label, groups: [a.group] }));
    if (answers.length < 2) answers.push({ id: newId(), label: otherGroupLabel, groups: [] });
    const subjects = [...entry.subjects];
    return { id: newId(), label: subjects.length ? subjects.join(", ") : key, answers };
  });
}

export function emptyQuestion(): TimetableQuestion {
  return { id: newId(), label: "", answers: [{ id: newId(), label: "", groups: [] }, { id: newId(), label: "", groups: [] }] };
}

export function emptyAnswer() {
  return { id: newId(), label: "", groups: [] as string[] };
}
