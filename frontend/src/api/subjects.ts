import { apiClient } from "./client";
import type { Subject, SubjectDetail } from "@/types";

export interface SubjectInput {
  name: string;
  icon?: string;
  color?: string;
  /** The EduPage code ("MAT") of a subject made from the timetable: classmates' material in it is matched by it. */
  code?: string | null;
}

export function listSubjects() {
  return apiClient.get<Subject[]>("/subjects").then((r) => r.data);
}

export function getSubject(id: string) {
  return apiClient.get<SubjectDetail>(`/subjects/${id}`).then((r) => r.data);
}

export function createSubject(input: SubjectInput) {
  return apiClient.post<Subject>("/subjects", input).then((r) => r.data);
}

export function updateSubject(id: string, input: Partial<SubjectInput>) {
  return apiClient.patch<Subject>(`/subjects/${id}`, input).then((r) => r.data);
}

// Deletes the subject; its notes are deleted too, or kept without a subject.
export function deleteSubject(id: string, deleteNotes: boolean) {
  return apiClient
    .delete<{ notesDeleted: number; notesKept: number }>(`/subjects/${id}`, { params: deleteNotes ? { notes: "delete" } : {} })
    .then((r) => r.data);
}
