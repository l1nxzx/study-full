import { db } from "../config/firebase";
import { AppError } from "../utils/AppError";

// Earlier versions of a shared note, so its owner can see what changed and put an older version
// back (in case an editor spoils it). Only notes that have been shared keep versions:
//  - "before-sharing": the note as it was when it was first shared. Never removed.
//  - "edit": the note as it was before someone started a new editing session (a different person
//    than the last one, or the same person after a 30-minute pause), so each person's changes
//    are one step in the history, not one per live save.
//  - "before-restore" / "before-undo": the note as it was before the owner restored an older
//    version or undid one person's changes, so that can be undone too.
// The newest MAX_KEPT versions are kept besides the "before-sharing" one.
//
// Documents: noteVersions/<auto id> { userId (owner), noteId, kind, title, contentMarkdown,
// editedBy: { userId, email } | null (who made this version's text; null: the owner, before
// edits were tracked), at (ms, when the text was reached), createdAt }.

const versions = db.collection("noteVersions");
const SESSION_GAP_MS = 30 * 60_000;
const MAX_KEPT = 40;

export type VersionKind = "before-sharing" | "edit" | "before-restore" | "before-undo";
export interface Editor {
  userId: string;
  email: string | null;
}

function noteTime(note: any): number {
  return note.lastEditedAt ?? note.updatedAt?.toMillis?.() ?? Date.now();
}

export async function keepVersion(note: any, kind: VersionKind): Promise<void> {
  await versions.add({
    userId: note.userId,
    noteId: note.id,
    kind,
    title: note.title,
    contentMarkdown: note.contentMarkdown ?? "",
    length: (note.contentMarkdown ?? "").length,
    editedBy: note.lastEditedBy ?? null,
    at: noteTime(note),
    createdAt: new Date().toISOString(),
  });
  await trimVersions(note.id);
}

// Called before a change to a shared note's text: keeps the text as it is when a new editing
// session starts. Returns the fields that record who is editing now.
export async function beforeSharedEdit(note: any, by: Editor): Promise<Record<string, unknown>> {
  const last = note.lastEditedBy as Editor | undefined;
  const newSession = !last || last.userId !== by.userId || Date.now() - (note.lastEditedAt ?? 0) > SESSION_GAP_MS;
  if (newSession) await keepVersion(note, "edit");
  return { lastEditedBy: { userId: by.userId, email: by.email }, lastEditedAt: Date.now() };
}

// Without the text (it can be large): the list and the trimming need only these.
async function allFor(noteId: string) {
  const snapshot = await versions.where("noteId", "==", noteId).select("kind", "title", "editedBy", "at", "createdAt", "length").get();
  return snapshot.docs.map((d) => ({ id: d.id, ...d.data() }) as any).sort((a, b) => b.at - a.at || b.createdAt.localeCompare(a.createdAt));
}

async function trimVersions(noteId: string) {
  const list = await allFor(noteId);
  const extra = list.filter((v) => v.kind !== "before-sharing").slice(MAX_KEPT);
  await Promise.all(extra.map((v) => versions.doc(v.id).delete()));
}

// The caller has checked that userId owns the note.
export async function listVersions(noteId: string) {
  return (await allFor(noteId)).map((v) => ({
    id: v.id as string,
    kind: v.kind as VersionKind,
    title: v.title as string,
    editedBy: (v.editedBy as Editor | null) ?? null,
    at: new Date(v.at).toISOString(),
    length: (v.length as number | undefined) ?? null,
  }));
}

export async function getVersion(userId: string, noteId: string, versionId: string) {
  const doc = await versions.doc(versionId).get();
  const v = doc.data();
  if (!doc.exists || v?.userId !== userId || v?.noteId !== noteId) throw AppError.notFound("version");
  return {
    id: doc.id,
    kind: v.kind as VersionKind,
    title: v.title as string,
    contentMarkdown: v.contentMarkdown as string,
    editedBy: (v.editedBy as Editor | null) ?? null,
    at: new Date(v.at).toISOString(),
  };
}

// Text of every kept version, so pictures they show aren't deleted when the live text drops them.
export async function versionTexts(noteId: string): Promise<string> {
  const snapshot = await versions.where("noteId", "==", noteId).select("contentMarkdown").get();
  return snapshot.docs.map((d) => d.data().contentMarkdown ?? "").join("\n");
}

export async function deleteVersions(noteId: string) {
  const snapshot = await versions.where("noteId", "==", noteId).get();
  await Promise.all(snapshot.docs.map((d) => d.ref.delete()));
}
