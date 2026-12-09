import { apiClient } from "./client";
import type { ShareRole, Attachment, LinkAccess, LinkVersion, NoteSharing, SavedSharedNote, SharedNote, SharedPerson, SharedWithMeNote } from "@/types";

// The address people open: /s/<token> on this site.
export function shareUrl(token: string) {
  return `${window.location.origin}/s/${token}`;
}

export function getSharing(noteId: string) {
  return apiClient.get<NoteSharing>(`/notes/${noteId}/sharing`).then((r) => r.data);
}

export function updateSharing(noteId: string, input: { linkAccess: LinkAccess; linkVersion: LinkVersion; allowCopy: boolean; shareSubject?: boolean; blocked: string[]; classes?: { classId: string; role: ShareRole; group?: { questionId: string; answerId: string } | null }[]; people: Pick<SharedPerson, "email" | "role">[] }) {
  return apiClient.put<NoteSharing>(`/notes/${noteId}/sharing`, input).then((r) => r.data);
}

// Takes away someone's access at once and keeps them from being added again.
export function blockPerson(noteId: string, email: string) {
  return apiClient.post<NoteSharing>(`/notes/${noteId}/sharing/block`, { email }).then((r) => r.data);
}

// Publishes the note as it is now as the link's next version.
export function publishVersion(noteId: string) {
  return apiClient.post<NoteSharing>(`/notes/${noteId}/sharing/publish`).then((r) => r.data);
}

export function openSharedNote(token: string) {
  return apiClient.get<SharedNote>(`/shared/${token}`).then((r) => r.data);
}

export function listSharedWithMe() {
  return apiClient.get<SharedWithMeNote[]>("/shared").then((r) => r.data);
}

// A live save from an editor working on a note shared with them (same rules as autosaveNote).
export function autosaveSharedNote(token: string, input: { title?: string; contentMarkdown?: string }, options: { prune?: boolean } = {}) {
  return apiClient.patch(`/shared/${token}`, input, { params: { autosave: 1, ...(options.prune ? { prune: 1 } : {}) } }).then(() => undefined);
}

export function uploadSharedFigure(token: string, file: File) {
  const formData = new FormData();
  formData.append("file", file);
  return apiClient
    .post<Attachment>(`/shared/${token}/attachments`, formData, { headers: { "Content-Type": "multipart/form-data" } })
    .then((r) => r.data);
}

// Shared notes added to this account's notes list (bookmarks, not copies).
export function listSavedSharedNotes() {
  return apiClient.get<SavedSharedNote[]>("/shared/saved").then((r) => r.data);
}

export function saveSharedNote(token: string) {
  return apiClient.put(`/shared/${token}/saved`).then(() => undefined);
}

export function unsaveSharedNote(noteId: string) {
  return apiClient.delete(`/shared/saved/${noteId}`).then(() => undefined);
}

/** Which of your subjects a note shared with you goes under: a subject, none (null), or "auto" (matched again). */
export function chooseSharedNoteSubject(noteId: string, subjectId: string | null | "auto") {
  return apiClient.put(`/shared/subject/${noteId}`, { subjectId });
}
