import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import * as sharingApi from "@/api/sharing";
import type { NoteSharing, SavedSharedNote, SharedNote } from "@/types";

export function useNoteSharing(noteId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: ["sharing", noteId],
    queryFn: () => sharingApi.getSharing(noteId!),
    enabled: Boolean(noteId) && enabled,
  });
}

// Optimistic: the dialog shows the change at once and goes back if the server refuses.
export function useUpdateSharing(noteId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: Pick<NoteSharing, "linkAccess" | "linkVersion" | "allowCopy" | "shareSubject" | "blocked" | "people" | "classes">) =>
      sharingApi.updateSharing(noteId, {
        linkAccess: input.linkAccess,
        linkVersion: input.linkVersion,
        allowCopy: input.allowCopy,
        shareSubject: input.shareSubject,
        blocked: input.blocked,
        // A class, or one group of it.
        classes: input.classes.map(({ classId, role, group }) => ({ classId, role, group: group ?? null })),
        people: input.people.map(({ email, role }) => ({ email, role })),
      }),
    onMutate: async (input) => {
      await queryClient.cancelQueries({ queryKey: ["sharing", noteId] });
      const previous = queryClient.getQueryData<NoteSharing>(["sharing", noteId]);
      if (previous) queryClient.setQueryData<NoteSharing>(["sharing", noteId], { ...previous, ...input });
      return { previous };
    },
    onError: (_err, _input, context) => {
      if (context?.previous) queryClient.setQueryData(["sharing", noteId], context.previous);
    },
    onSuccess: (data) => queryClient.setQueryData(["sharing", noteId], data),
  });
}

export function useBlockPerson(noteId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (email: string) => sharingApi.blockPerson(noteId, email),
    onSuccess: (data) => queryClient.setQueryData(["sharing", noteId], data),
  });
}

export function usePublishVersion(noteId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => sharingApi.publishVersion(noteId),
    onSuccess: (data) => queryClient.setQueryData(["sharing", noteId], data),
  });
}

export function useSharedNote(token: string | undefined) {
  return useQuery({
    queryKey: ["shared", token],
    queryFn: () => sharingApi.openSharedNote(token!),
    enabled: Boolean(token),
    // Access can be taken away at any moment: a refusal is final, not retried.
    retry: (count, err) => !(err as { response?: { status?: number } })?.response?.status && count < 3,
    staleTime: 30_000,
  });
}

export function useSharedWithMe() {
  return useQuery({ queryKey: ["shared", "with-me"], queryFn: sharingApi.listSharedWithMe, staleTime: 60_000 });
}

// Live saving for an editor of a shared note (see useAutosaveNote).
export function useAutosaveSharedNote(token: string | undefined) {
  const queryClient = useQueryClient();
  return useCallback(
    async (input: { title?: string; contentMarkdown?: string }, options: { prune?: boolean } = {}) => {
      if (!token) return;
      await queryClient.cancelQueries({ queryKey: ["shared", token] });
      queryClient.setQueryData<SharedNote>(["shared", token], (data) => (data ? { ...data, note: { ...data.note, ...input } } : data));
      await sharingApi.autosaveSharedNote(token, input, options);
    },
    [token, queryClient]
  );
}

export function useSavedSharedNotes(enabled = true) {
  return useQuery({ queryKey: ["shared", "saved"], queryFn: sharingApi.listSavedSharedNotes, enabled, staleTime: 60_000 });
}

// Adding to or removing from the notes list changes the list and the shared page's button.
export function useSaveSharedNote() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (token: string) => sharingApi.saveSharedNote(token),
    onMutate: (token) => {
      queryClient.setQueryData<SharedNote>(["shared", token], (d) => (d ? { ...d, saved: true } : d));
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["shared"] }),
  });
}

export function useUnsaveSharedNote() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (noteId: string) => sharingApi.unsaveSharedNote(noteId),
    onMutate: async (noteId) => {
      await queryClient.cancelQueries({ queryKey: ["shared", "saved"] });
      queryClient.setQueryData<SavedSharedNote[]>(["shared", "saved"], (list) => list?.filter((n) => n.noteId !== noteId));
      queryClient.setQueriesData<unknown>({ queryKey: ["shared"] }, (d: unknown) =>
        d && !Array.isArray(d) && (d as SharedNote).note?.id === noteId ? { ...(d as SharedNote), saved: false } : d
      );
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["shared"] }),
  });
}

// Lists that place shared notes under subjects are read again afterwards.
export function useChooseSharedNoteSubject() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ noteId, subjectId }: { noteId: string; subjectId: string | null | "auto" }) => sharingApi.chooseSharedNoteSubject(noteId, subjectId),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["shared"] });
      void queryClient.invalidateQueries({ queryKey: ["class-groups", "feed"] });
    },
  });
}
