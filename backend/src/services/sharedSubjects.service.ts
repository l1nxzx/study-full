import { db } from "../config/firebase";
import { AppError } from "../utils/AppError";
import * as subjectsService from "./subjects.service";

// Which of your subjects a note someone else shared with you goes under (in Notes, on a subject's
// page). Your own choice wins (`sharedNoteSubjects/<userId>_<noteId>`, a subject or "none");
// otherwise, if the owner shares the note's subject (`shareSubject`, on by default), your subject
// with the same code: a subject's code is its EduPage code ("MAT", kept from the timetable and
// after a rename), else its name, compared without case. Nothing of the owner's subject is sent
// but that match.

const subjects = db.collection("subjects");
const choices = db.collection("sharedNoteSubjects");

/** A subject's code for matching across accounts. */
export function subjectKey(subject: { code?: string | null; name?: string | null }): string | null {
  const key = (subject.code || subject.name || "").trim().toLowerCase();
  return key || null;
}

interface SharedNoteRef {
  id: string;
  /** The owner. */
  userId: string;
  /** The owner's subject. */
  subjectId?: string | null;
  shareSubject?: boolean;
}

export interface SubjectPlacement {
  subjectId: string | null;
  /** You chose it (or chose none) yourself; otherwise it's the automatic match. */
  chosen: boolean;
}

export async function placeSharedNotes(userId: string, notes: SharedNoteRef[]): Promise<Map<string, SubjectPlacement>> {
  const out = new Map<string, SubjectPlacement>();
  if (!notes.length) return out;
  const [mySubjects, choiceDocs] = await Promise.all([
    subjectsService.listSubjects(userId) as Promise<{ id: string; code?: string | null; name: string }[]>,
    db.getAll(...notes.map((n) => choices.doc(`${userId}_${n.id}`))),
  ]);
  const mine = new Map<string, string>();
  for (const s of mySubjects) {
    const key = subjectKey(s);
    if (key && !mine.has(key)) mine.set(key, s.id);
  }
  const myIds = new Set(mySubjects.map((s) => s.id));
  const chosen = new Map(choiceDocs.filter((d) => d.exists).map((d) => [d.data()!.noteId as string, (d.data()!.subjectId as string | null) ?? null]));

  const ownerSubjectIds = [...new Set(notes.filter((n) => n.shareSubject !== false && n.subjectId && !chosen.has(n.id)).map((n) => n.subjectId!))];
  const ownerSubjects = ownerSubjectIds.length ? await db.getAll(...ownerSubjectIds.map((id) => subjects.doc(id))) : [];
  const byId = new Map(ownerSubjects.filter((d) => d.exists).map((d) => [d.id, d.data()!]));

  for (const n of notes) {
    if (chosen.has(n.id)) {
      const id = chosen.get(n.id)!;
      out.set(n.id, { subjectId: id && myIds.has(id) ? id : null, chosen: true });
      continue;
    }
    const owners = n.shareSubject !== false && n.subjectId ? byId.get(n.subjectId) : undefined;
    // Only a subject of the note's owner counts.
    const key = owners && owners.userId === n.userId ? subjectKey(owners as { code?: string; name?: string }) : null;
    out.set(n.id, { subjectId: key ? (mine.get(key) ?? null) : null, chosen: false });
  }
  return out;
}

/** Your own choice for a shared note: one of your subjects, none (null), or back to automatic (undefined). */
export async function chooseSubject(userId: string, noteId: string, subjectId: string | null | undefined) {
  const ref = choices.doc(`${userId}_${noteId}`);
  if (subjectId === undefined) {
    await ref.delete();
    return;
  }
  if (subjectId !== null) await subjectsService.getSubject(userId, subjectId).catch(() => {
    throw AppError.notFound("subject");
  });
  await ref.set({ userId, noteId, subjectId, updatedAt: new Date().toISOString() });
}
