import { apiClient } from "./client";
import type { Attachment, Note, NoteDetail, NoteVersion, NoteVersionSummary } from "@/types";

export interface NoteInput {
  title: string;
  subjectId: string;
  sessionId?: string | null;
  date: string;
  contentMarkdown: string;
}

export function listNotes(filters: { subjectId?: string; sessionId?: string } = {}) {
  return apiClient.get<Note[]>("/notes", { params: filters }).then((r) => r.data);
}

export function getNote(id: string) {
  return apiClient.get<NoteDetail>(`/notes/${id}`).then((r) => r.data);
}

export function createNote(input: NoteInput) {
  return apiClient.post<NoteDetail>("/notes", input).then((r) => r.data);
}

export function updateNote(id: string, input: Partial<NoteInput>) {
  return apiClient.patch<NoteDetail>(`/notes/${id}`, input).then((r) => r.data);
}

// A live save from an editor: the server answers with what it stored, without the note's files.
// `prune` asks it to also delete pictures the text no longer uses (sent when an editor closes).
export function autosaveNote(id: string, input: Partial<NoteInput>, options: { prune?: boolean } = {}) {
  return apiClient.patch(`/notes/${id}`, input, { params: { autosave: 1, ...(options.prune ? { prune: 1 } : {}) } }).then(() => undefined);
}

export function deleteNote(id: string) {
  return apiClient.delete(`/notes/${id}`);
}

// "source": an original photo or PDF the note was made from. "figure": a picture shown in the
// note's text (images only; the note's Markdown refers to it by id).
export function uploadAttachment(noteId: string, file: File, purpose: "source" | "figure" = "source") {
  const formData = new FormData();
  formData.append("purpose", purpose);
  formData.append("file", file);
  return apiClient
    .post<Attachment>(`/notes/${noteId}/attachments`, formData, {
      headers: { "Content-Type": "multipart/form-data" },
    })
    .then((r) => r.data);
}

export function deleteAttachment(noteId: string, attachmentId: string) {
  return apiClient.delete(`/notes/${noteId}/attachments/${attachmentId}`);
}

// Version history of a shared note (owner only).
export function listVersions(noteId: string) {
  return apiClient.get<NoteVersionSummary[]>(`/notes/${noteId}/versions`).then((r) => r.data);
}

export function getVersion(noteId: string, versionId: string) {
  return apiClient.get<NoteVersion>(`/notes/${noteId}/versions/${versionId}`).then((r) => r.data);
}

// Puts the version back; the note as it was is kept as a version first.
export function restoreVersion(noteId: string, versionId: string) {
  return apiClient.post<NoteDetail>(`/notes/${noteId}/versions/${versionId}/restore`).then((r) => r.data);
}

// Puts the note's text without one person's changes in place (worked out by lib/textDiff.ts);
// the text as it was is kept as a version.
export function undoChanges(noteId: string, text: { title: string; contentMarkdown: string }) {
  return apiClient.post<NoteDetail>(`/notes/${noteId}/undo-changes`, text).then((r) => r.data);
}
