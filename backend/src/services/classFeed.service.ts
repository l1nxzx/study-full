import { db } from "../config/firebase";
import type { AuthPayload } from "../types";
import * as subjectsService from "./subjects.service";
import { classNotesForMe } from "./sharing.service";
import { classTestsForMe } from "./tests.service";

// What classmates shared with your classes (or your groups in them), for showing it with your own
// notes and tests, not only on the class page: each item is put under your own subject with the
// same code as the author's (their "MAT" is your "MAT"; a subject's code is its EduPage code, or
// its name when it has none). Items with no matching subject of yours are listed without one.
// Nothing of the author's subject is sent but that match.

const subjects = db.collection("subjects");
const groupsCollection = db.collection("classGroups");

/** A subject's code for matching across accounts: its EduPage code, or its name. */
export function subjectKey(subject: { code?: string | null; name?: string | null }): string | null {
  const key = (subject.code || subject.name || "").trim().toLowerCase();
  return key || null;
}

export async function classFeed(user: AuthPayload) {
  const [notes, tests, mySubjects] = await Promise.all([classNotesForMe(user), classTestsForMe(user), subjectsService.listSubjects(user.userId)]);

  // Your subjects by code, and the authors' subjects' codes (read directly by id: only the code is used).
  const mine = new Map<string, string>();
  for (const s of mySubjects as { id: string; code?: string | null; name: string }[]) {
    const key = subjectKey(s);
    if (key && !mine.has(key)) mine.set(key, s.id);
  }
  const authorSubjectIds = [...new Set([...notes, ...tests].map((x) => x.authorSubjectId).filter((id): id is string => !!id))];
  const authorSubjects = authorSubjectIds.length ? await db.getAll(...authorSubjectIds.map((id) => subjects.doc(id))) : [];
  const keyOf = new Map(authorSubjects.filter((d) => d.exists).map((d) => [d.id, subjectKey(d.data() as { code?: string; name?: string })]));
  // Only a subject of the item's author counts (a subject id is never taken from anyone else).
  const authorOf = new Map(authorSubjects.filter((d) => d.exists).map((d) => [d.id, d.data()!.userId as string]));
  const yourSubject = (authorId: string, authorSubjectId: string | null) => {
    if (!authorSubjectId || authorOf.get(authorSubjectId) !== authorId) return null;
    const key = keyOf.get(authorSubjectId);
    return key ? (mine.get(key) ?? null) : null;
  };

  const classIds = [...new Set([...notes, ...tests].map((x) => x.classId))];
  const classDocs = classIds.length ? await db.getAll(...classIds.map((id) => groupsCollection.doc(id))) : [];
  const classNames = new Map(classDocs.map((d) => [d.id, (d.data()?.name as string | undefined) ?? ""]));

  return {
    notes: notes
      .map(({ authorId, authorSubjectId, ...n }) => ({ ...n, className: classNames.get(n.classId) ?? "", subjectId: yourSubject(authorId, authorSubjectId) }))
      .sort((a, b) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? "")),
    tests: tests
      .map(({ authorId, authorSubjectId, ...t }) => ({ ...t, className: classNames.get(t.classId) ?? "", subjectId: yourSubject(authorId, authorSubjectId) }))
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))),
  };
}
