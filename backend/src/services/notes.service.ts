import { db, FieldValue } from "../config/firebase";
import { AppError } from "../utils/AppError";
import { CreateNoteInput, UpdateNoteInput } from "../models/note.model";
import { userCache } from "../utils/userCache";
import { invalidateStatsAnswers } from "../utils/statsCache";
import { deleteAllAttachmentsForNote, listAttachmentsForNote, pruneUnusedFigureImages } from "./attachments.service";
import { beforeSharedEdit, deleteVersions, getVersion, keepVersion, versionTexts, type Editor } from "./noteVersions.service";

const collection = db.collection("notes");
// The version of a note its owner published for a share link (see sharing.service.ts).
const snapshots = db.collection("noteSnapshots");

// Text whose pictures must be kept: the published version still shows them.
async function publishedText(id: string): Promise<string> {
  return ((await snapshots.doc(id).get()).data()?.contentMarkdown as string | undefined) ?? "";
}

interface ListFilters {
  subjectId?: string;
  sessionId?: string;
  limit?: number;
}

// All of the user's notes, kept in memory until a note is written (see utils/userCache).
const notesCache = userCache<any[]>(invalidateStatsAnswers);

export function invalidateNotes(userId: string): void {
  notesCache.invalidate(userId);
}

function allNotes(userId: string) {
  return notesCache.get(userId, async () => {
    const snapshot = await collection.where("userId", "==", userId).get();
    return snapshot.docs
      .map((doc) => ({ id: doc.id, ...doc.data() }))
      .sort((a: any, b: any) => (b.updatedAt?.toMillis?.() ?? 0) - (a.updatedAt?.toMillis?.() ?? 0));
  });
}

export async function listNotes(userId: string, filters: ListFilters = {}) {
  const all = await allNotes(userId);
  const notes = all.filter(
    (note) => (!filters.subjectId || note.subjectId === filters.subjectId) && (!filters.sessionId || note.sessionId === filters.sessionId)
  );
  return filters.limit ? notes.slice(0, filters.limit) : notes;
}

export async function getNoteRaw(userId: string, id: string) {
  const doc = await collection.doc(id).get();
  if (!doc.exists || doc.data()?.userId !== userId) {
    throw AppError.notFound("note");
  }
  return { id: doc.id, ...doc.data() } as any;
}

export async function getNoteWithAttachments(userId: string, id: string) {
  const note = await getNoteRaw(userId, id);
  const attachments = await listAttachmentsForNote(id);
  return { ...note, attachments };
}

export function createNote(userId: string, input: CreateNoteInput) {
  return notesCache.afterWrite(userId, async () => {
    const docRef = collection.doc();
    const payload = {
      userId,
      subjectId: input.subjectId,
      sessionId: input.sessionId ?? null,
      title: input.title,
      date: input.date,
      contentMarkdown: input.contentMarkdown ?? "",
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    };
    await docRef.set(payload);
    return { id: docRef.id, ...payload, attachments: [] };
  });
}

// `lean` is for the editors' live saving, which sends a save every few seconds while you type:
// it answers with what was stored instead of re-reading the note with its files (and signing
// their links) each time. Removing pictures the text no longer uses is housekeeping that a
// normal save does and a lean one does only when asked (`prune`, sent when an editor closes).
// `by` is who is saving (the owner, or an editor of a shared note): a shared note keeps earlier
// versions of its text (noteVersions.service.ts).
export function updateNote(
  userId: string,
  id: string,
  input: UpdateNoteInput,
  options: { lean?: boolean; prune?: boolean; by?: Editor } = {}
) {
  return notesCache.afterWrite(userId, async () => {
    const note = await getNoteRaw(userId, id);
    const textChanges =
      (input.contentMarkdown !== undefined && input.contentMarkdown !== note.contentMarkdown) || (input.title !== undefined && input.title !== note.title);
    const tracking = textChanges && note.shareToken ? await beforeSharedEdit(note, options.by ?? { userId, email: null }) : {};
    await collection.doc(id).update({ ...input, ...tracking, updatedAt: FieldValue.serverTimestamp() });
    if (input.contentMarkdown !== undefined && (options.prune ?? !options.lean)) {
      // Housekeeping: a failure here must not fail the save. Pictures the published version or a
      // kept version still shows are kept too.
      const kept = await Promise.all([publishedText(id), versionTexts(id)]).catch(() => [] as string[]);
      const inUse = [input.contentMarkdown, ...kept].join("\n");
      await pruneUnusedFigureImages(id, inUse).catch((err) => console.error("Could not remove unused pictures:", err));
    }
    if (options.lean) return { id, ...input };
    return getNoteWithAttachments(userId, id);
  });
}

export function deleteNote(userId: string, id: string) {
  return notesCache.afterWrite(userId, async () => {
    await getNoteRaw(userId, id);
    await deleteAllAttachmentsForNote(id);
    await snapshots.doc(id).delete();
    await deleteVersions(id);
    await collection.doc(id).delete();
  });
}

// Who the note is shared with. Not a change to the note itself, so its updatedAt stays.
export function setNoteSharing(userId: string, id: string, fields: Record<string, unknown>) {
  return notesCache.afterWrite(userId, async () => {
    await getNoteRaw(userId, id);
    await collection.doc(id).update(fields);
  });
}

// Puts an earlier version's title and text back. The note as it is now is kept as a version
// first, so the restore can be undone.
export function restoreVersion(userId: string, id: string, versionId: string, by: Editor) {
  return notesCache.afterWrite(userId, async () => {
    const note = await getNoteRaw(userId, id);
    const version = await getVersion(userId, id, versionId);
    await keepVersion(note, "before-restore");
    await collection.doc(id).update({
      title: version.title,
      contentMarkdown: version.contentMarkdown,
      lastEditedBy: { userId: by.userId, email: by.email },
      lastEditedAt: Date.now(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    return getNoteWithAttachments(userId, id);
  });
}
