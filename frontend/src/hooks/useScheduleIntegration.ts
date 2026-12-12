import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as scheduleIntegrationApi from "@/api/scheduleIntegration";

export function useScheduleIntegrationStatus() {
  return useQuery({
    queryKey: ["scheduleIntegration", "status"],
    queryFn: scheduleIntegrationApi.getStatus,
    staleTime: 60_000,
  });
}

export function useConnectSchedule() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (icsUrl: string) => scheduleIntegrationApi.connect(icsUrl),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["scheduleIntegration"] });
      queryClient.invalidateQueries({ queryKey: ["scheduleEvents"] });
      // The first sync makes your subjects and regular week.
      queryClient.invalidateQueries({ queryKey: ["classes"] });
      queryClient.invalidateQueries({ queryKey: ["subjects"] });
    },
  });
}

export function useSyncScheduleNow() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => scheduleIntegrationApi.syncNow(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["scheduleIntegration"] });
      queryClient.invalidateQueries({ queryKey: ["scheduleEvents"] });
    },
  });
}

export function useDisconnectSchedule() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => scheduleIntegrationApi.disconnect(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["scheduleIntegration"] });
    },
  });
}

export function useRebuildRegularWeek() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => scheduleIntegrationApi.rebuildRegularWeek(),
    onSuccess: () => {
      for (const key of ["scheduleIntegration", "scheduleEvents", "classes", "subjects"]) void queryClient.invalidateQueries({ queryKey: [key] });
    },
  });
}
