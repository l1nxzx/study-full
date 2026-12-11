import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import * as api from "@/api/classGroups";
import type { ClassDetail, ClassGroups } from "@/types";
import type { ClassShelf } from "@/api/classGroups";

/** What classmates shared with your classes and groups, for your notes, tests and subjects. */
export function useClassFeed() {
  return useQuery({ queryKey: ["class-groups", "feed"], queryFn: api.getClassFeed, staleTime: 60_000 });
}

export function useMyClasses(enabled = true) {
  return useQuery({ queryKey: ["class-groups"], queryFn: api.listMyClasses, enabled, staleTime: 60_000 });
}

export function useClass(id: string | undefined) {
  return useQuery({ queryKey: ["class-groups", id], queryFn: () => api.getClass(id!), enabled: Boolean(id), staleTime: 30_000 });
}

export function useClassNotes(id: string | undefined) {
  return useQuery({ queryKey: ["class-groups", id, "notes"], queryFn: () => api.listClassNotes(id!), enabled: Boolean(id), staleTime: 30_000 });
}

export function useClassTests(id: string | undefined) {
  return useQuery({ queryKey: ["class-groups", id, "tests"], queryFn: () => api.listClassTests(id!), enabled: Boolean(id), staleTime: 30_000 });
}

/** The notes of every class you're in (for picking notes for a test). */
export function useAllClassNotes(classIds: string[]) {
  return useQueries({
    queries: classIds.map((id) => ({ queryKey: ["class-groups", id, "notes"], queryFn: () => api.listClassNotes(id), staleTime: 30_000 })),
  });
}

// A change to a class answers with the class as it is now; the list of classes is read again.
export function useClassAction<T>(id: string, action: (input: T) => Promise<ClassDetail | void>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: action,
    onSuccess: (data) => {
      if (data) queryClient.setQueryData(["class-groups", id], data);
    },
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ["class-groups"] }),
  });
}

export function useClassQuestions(id: string | undefined, enabled = true) {
  return useQuery({ queryKey: ["class-groups", id, "groups"], queryFn: () => api.getGroups(id!), enabled: Boolean(id) && enabled, staleTime: 30_000 });
}

// A change to the class's groups answers with them as they are now. Notes and tests shared with a
// group depend on who is in it, so those are read again.
export function useClassQuestionsAction<T>(id: string, action: (input: T) => Promise<ClassGroups>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: action,
    onSuccess: (data) => {
      queryClient.setQueryData(["class-groups", id, "groups"], data);
      void queryClient.invalidateQueries({ queryKey: ["class-groups", id, "notes"] });
      void queryClient.invalidateQueries({ queryKey: ["class-groups", id, "tests"] });
    },
  });
}

export interface Audience {
  classId: string;
  className: string;
  /** One group of the class (an answer to one of its questions); null: the whole class. */
  group: { questionId: string; answerId: string } | null;
  /** "German group: 1", or null for the whole class. */
  groupName: string | null;
}

export function audienceKey(a: { classId: string; group?: { questionId: string; answerId: string } | null }) {
  return a.group ? `${a.classId}:${a.group.questionId}:${a.group.answerId}` : a.classId;
}

/** Everyone you can share with: each class you're in, and each of its groups. */
export function useAudiences(enabled = true): Audience[] {
  const { data } = useMyClasses(enabled);
  const classes = (data?.classes ?? []).filter((c) => !c.suspended);
  const questions = useQueries({
    queries: classes.map((c) => ({ queryKey: ["class-groups", c.id, "groups"], queryFn: () => api.getGroups(c.id), enabled, staleTime: 30_000 })),
  });
  const out: Audience[] = [];
  classes.forEach((c, i) => {
    out.push({ classId: c.id, className: c.name, group: null, groupName: null });
    for (const q of questions[i]?.data?.questions ?? []) {
      for (const a of q.answers) out.push({ classId: c.id, className: c.name, group: { questionId: q.id, answerId: a.id }, groupName: `${q.label}: ${a.label}` });
    }
  });
  return out;
}

/** Each class you're in with its questions (its groups), for the share menu. */
export function useClassesWithQuestions(enabled = true) {
  const { data } = useMyClasses(enabled);
  const classes = (data?.classes ?? []).filter((c) => !c.suspended);
  const questions = useQueries({
    queries: classes.map((c) => ({ queryKey: ["class-groups", c.id, "groups"], queryFn: () => api.getGroups(c.id), enabled, staleTime: 30_000 })),
  });
  return classes.map((c, i) => ({ id: c.id, name: c.name, questions: questions[i]?.data?.questions ?? [] }));
}

/** The class page: subjects with what's shared in each. */
export function useClassShelf(id: string | undefined) {
  return useQuery({ queryKey: ["class-groups", id, "shelf"], queryFn: () => api.getShelf(id!), enabled: Boolean(id), staleTime: 30_000 });
}

export function useShelfAction<T>(id: string, action: (input: T) => Promise<ClassShelf>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: action,
    onSuccess: (data) => {
      // Keep the "new" marks of this visit.
      const before = queryClient.getQueryData<ClassShelf>(["class-groups", id, "shelf"]);
      queryClient.setQueryData(["class-groups", id, "shelf"], before ? { ...data, seenAt: before.seenAt, notes: data.notes.map((n) => ({ ...n, isNew: before.notes.find((b) => b.id === n.id)?.isNew ?? false })), tests: data.tests.map((x) => ({ ...x, isNew: before.tests.find((b) => b.id === x.id)?.isNew ?? false })) } : data);
      void queryClient.invalidateQueries({ queryKey: ["class-groups", id], exact: true });
    },
  });
}
