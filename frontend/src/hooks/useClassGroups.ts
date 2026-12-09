import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import * as api from "@/api/classGroups";
import type { ClassDetail, ClassTimetable } from "@/types";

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

export function useClassTimetable(id: string | undefined, enabled = true) {
  return useQuery({ queryKey: ["class-groups", id, "timetable"], queryFn: () => api.getTimetable(id!), enabled: Boolean(id) && enabled, staleTime: 30_000 });
}

// A change to the class timetable answers with the timetable as it is now; the schedule is read again.
export function useTimetableAction<T>(id: string, action: (input: T) => Promise<ClassTimetable>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: action,
    onSuccess: (data) => {
      queryClient.setQueryData(["class-groups", id, "timetable"], data);
      void queryClient.invalidateQueries({ queryKey: ["scheduleEvents"] });
      void queryClient.invalidateQueries({ queryKey: ["scheduleIntegration"] });
    },
  });
}
