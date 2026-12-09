import { apiClient } from "./client";
import type { ClassDetail, ClassNote, ClassSummary, ClassTimetable, InvitePreview, TimetableQuestion } from "@/types";
import type { TestSummary } from "./tests";

export interface ClassTest extends TestSummary {
  mine: boolean;
  authorName: string;
  attemptCount: number;
  bestPercent: number | null;
  openAttemptId: string | null;
}

export function listMyClasses() {
  return apiClient.get<{ classes: ClassSummary[]; canCreate: boolean }>("/class-groups").then((r) => r.data);
}

export function createClass(name: string) {
  return apiClient.post<ClassDetail>("/class-groups", { name }).then((r) => r.data);
}

export function getClass(id: string) {
  return apiClient.get<ClassDetail>(`/class-groups/${id}`).then((r) => r.data);
}

export function updateClass(id: string, input: { name?: string; inviteEnabled?: boolean; resetInvite?: boolean }) {
  return apiClient.patch<ClassDetail>(`/class-groups/${id}`, input).then((r) => r.data);
}

export function deleteClass(id: string) {
  return apiClient.delete(`/class-groups/${id}`).then(() => undefined);
}

export function leaveClass(id: string) {
  return apiClient.post(`/class-groups/${id}/leave`).then(() => undefined);
}

export function removeMember(id: string, userId: string) {
  return apiClient.delete<ClassDetail>(`/class-groups/${id}/members/${userId}`).then((r) => r.data);
}

export function transferAdmin(id: string, userId: string) {
  return apiClient.post<ClassDetail>(`/class-groups/${id}/admin`, { userId }).then((r) => r.data);
}

export function listClassNotes(id: string) {
  return apiClient.get<ClassNote[]>(`/class-groups/${id}/notes`).then((r) => r.data);
}

export function listClassTests(id: string) {
  return apiClient.get<ClassTest[]>(`/class-groups/${id}/tests`).then((r) => r.data);
}

export function getInvite(code: string) {
  return apiClient.get<InvitePreview>(`/invites/${code}`).then((r) => r.data);
}

export function joinClass(code: string) {
  return apiClient.post<{ classId: string }>(`/invites/${code}/join`).then((r) => r.data);
}

// The address an invite opens: /join/<code> on this site.
export function inviteUrl(code: string) {
  return `${window.location.origin}/join/${code}`;
}

// The class's shared timetable.
export function getTimetable(id: string) {
  return apiClient.get<ClassTimetable>(`/class-groups/${id}/timetable`).then((r) => r.data);
}

export function updateTimetable(id: string, input: { enabled: boolean; allowSkip: boolean; welcome: string | null; questions: TimetableQuestion[] }) {
  return apiClient.put<ClassTimetable>(`/class-groups/${id}/timetable`, input).then((r) => r.data);
}

/** Your own link (pasted, or the one in Settings), or for the admin a classmate's, with a name. */
export function addTimetableLink(id: string, input: { icsUrl?: string; fromSettings?: boolean; label?: string }) {
  return apiClient.post<ClassTimetable>(`/class-groups/${id}/timetable/links`, input).then((r) => r.data);
}

export function removeTimetableLink(id: string, linkId: string) {
  return apiClient.delete<ClassTimetable>(`/class-groups/${id}/timetable/links/${linkId}`).then((r) => r.data);
}

export function syncTimetable(id: string) {
  return apiClient.post<ClassTimetable>(`/class-groups/${id}/timetable/sync`).then((r) => r.data);
}

export function setMyAnswers(id: string, answers: Record<string, string>) {
  return apiClient.put<ClassTimetable>(`/class-groups/${id}/answers`, { answers }).then((r) => r.data);
}

export function setMemberAnswers(id: string, userId: string, answers: Record<string, string>) {
  return apiClient.put<ClassTimetable>(`/class-groups/${id}/members/${userId}/answers`, { answers }).then((r) => r.data);
}
