import { apiClient } from "./client";
import type { ClassDetail, ClassNote, ClassSummary, ClassGroups, InvitePreview, ClassQuestion, ShareRole } from "@/types";
import type { TestSummary } from "./tests";

export interface ClassTest extends TestSummary {
  mine: boolean;
  authorName: string;
  /** Shared with one group of the class ("German group: 1") rather than all of it. */
  group?: string | null;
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

// The class's groups: the questions members answer, and the answers.
export function getGroups(id: string) {
  return apiClient.get<ClassGroups>(`/class-groups/${id}/groups`).then((r) => r.data);
}

export function updateGroups(id: string, input: { allowSkip: boolean; welcome: string | null; questions: ClassQuestion[] }) {
  return apiClient.put<ClassGroups>(`/class-groups/${id}/groups`, input).then((r) => r.data);
}

export function setMyAnswers(id: string, answers: Record<string, string>) {
  return apiClient.put<ClassGroups>(`/class-groups/${id}/answers`, { answers }).then((r) => r.data);
}

export function setMemberAnswers(id: string, userId: string, answers: Record<string, string>) {
  return apiClient.put<ClassGroups>(`/class-groups/${id}/members/${userId}/answers`, { answers }).then((r) => r.data);
}

/** A note a classmate shared with a class (or group) you're in, under your subject with the same code. */
export interface ClassFeedNote {
  id: string;
  token: string;
  title: string;
  date: string;
  updatedAt: string | null;
  role: ShareRole;
  owner: { name: string | null; email: string | null };
  classId: string;
  className: string;
  groupName: string | null;
  /** Your subject it goes under; `subjectChosen` when you picked it (or none) yourself. */
  subjectId: string | null;
  subjectChosen: boolean;
}

/** A ready class test a classmate shared with a class (or group) you're in. */
export interface ClassFeedTest extends TestSummary {
  authorName: string;
  classId: string;
  className: string;
  groupName: string | null;
  attemptCount: number;
  bestPercent: number | null;
  openAttemptId: string | null;
  /** Your subject with the same code as the author's, or null. */
  subjectId: string | null;
}

/** What classmates shared with your classes and groups, matched to your subjects. */
export function getClassFeed() {
  return apiClient.get<{ notes: ClassFeedNote[]; tests: ClassFeedTest[] }>("/class-groups/feed").then((r) => r.data);
}

/** A subject of a class, kept by its admin: its EduPage code and the name shown. */
export interface ClassSubject {
  id: string;
  code: string;
  name: string;
}

interface ShelfPlacement {
  authorId: string;
  sharedAt: string | null;
  /** The class subject it's under; null: Other. */
  classSubjectId: string | null;
  /** Moved there by its author or the admin. */
  moved: boolean;
  /** Shared since you last opened the class. */
  isNew: boolean;
  /** You may move it (its author, or the admin). */
  canMove: boolean;
}
export type ShelfNote = ClassNote & ShelfPlacement;
export type ShelfTest = ClassTest & ShelfPlacement;

/** The class page: its subjects with the notes and tests shared in each. */
export interface ClassShelf {
  subjects: ClassSubject[];
  notes: ShelfNote[];
  tests: ShelfTest[];
  seenAt: string | null;
  /** For the admin: subjects people shared from that aren't class subjects (under Other). */
  unmatched: { code: string; name: string; count: number }[];
}

export function getShelf(id: string) {
  return apiClient.get<ClassShelf>(`/class-groups/${id}/shelf`).then((r) => r.data);
}

export function setClassSubjects(id: string, subjects: { id?: string | null; code: string; name: string }[]) {
  return apiClient.put<ClassShelf>(`/class-groups/${id}/subjects`, { subjects }).then((r) => r.data);
}

/** Moves a note or test to a class subject, "other", or back to "auto". */
export function placeItem(id: string, input: { kind: "note" | "test"; itemId: string; subjectId: string }) {
  return apiClient.put<ClassShelf>(`/class-groups/${id}/placement`, input).then((r) => r.data);
}

export function markClassSeen(id: string) {
  return apiClient.post(`/class-groups/${id}/seen`);
}
