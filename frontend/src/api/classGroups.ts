import { apiClient } from "./client";
import type { ClassDetail, ClassNote, ClassSummary, InvitePreview } from "@/types";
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
