import { db } from "../config/firebase";
import type { AuthPayload } from "../types";
import * as subjectsService from "./subjects.service";
import { classNotesForMe } from "./sharing.service";
import { classTestsForMe } from "./tests.service";
import { placeSharedNotes, subjectKey } from "./sharedSubjects.service";

// What classmates shared with your classes (or your groups in them), for showing it with your own
// notes and tests, not only on the class page. Notes go under the subject sharedSubjects.service.ts
// places them in; tests under your subject with the same code as the author's.

const subjects = db.collection("subjects");
const groupsCollection = db.collection("classGroups");

export async function classFeed(user: AuthPayload) {
  const [notes, tests, mySubjects] = await Promise.all([classNotesForMe(user), classTestsForMe(user), subjectsService.listSubjects(user.userId)]);

  // Your subjects by code, and the authors' subjects' codes (read directly by id: only the code is used).
  const mine = new Map<string, string>();
  for (const s of mySubjects as { id: string; code?: string | null; name: string }[]) {
    const key = subjectKey(s);
    if (key && !mine.has(key)) mine.set(key, s.id);
  }
  const authorSubjectIds = [...new Set(tests.map((x) => x.authorSubjectId).filter((id): id is string => !!id))];
  // Notes: your own choice, else the owner's subject (a class share always carries it; sharedSubjects.service.ts).
  const placed = await placeSharedNotes(
    user.userId,
    notes.map((n) => ({ id: n.id, userId: n.authorId, subjectId: n.authorSubjectId, shareSubject: true }))
  );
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
      .map(({ authorId: _a, authorSubjectId: _s, shareSubject: _ss, ...n }) => ({
        ...n,
        className: classNames.get(n.classId) ?? "",
        subjectId: placed.get(n.id)?.subjectId ?? null,
        subjectChosen: placed.get(n.id)?.chosen ?? false,
      }))
      .sort((a, b) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? "")),
    tests: tests
      .map(({ authorId, authorSubjectId, ...t }) => ({ ...t, className: classNames.get(t.classId) ?? "", subjectId: yourSubject(authorId, authorSubjectId) }))
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))),
  };
}
