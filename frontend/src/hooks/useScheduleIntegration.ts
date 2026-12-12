import { useEffect, useState } from "react";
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
    // A refusal (read a moment ago) also tells when it works again.
    onError: () => void queryClient.invalidateQueries({ queryKey: ["scheduleIntegration"] }),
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
    onError: () => void queryClient.invalidateQueries({ queryKey: ["scheduleIntegration"] }),
  });
}

/** Minutes until the timetable can be read again by hand (0: now). Counts down while shown. */
export function useMinutesUntilRead(): number {
  const { data } = useScheduleIntegrationStatus();
  const at = data?.nextReadAt ? Date.parse(data.nextReadAt) : 0;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (at <= Date.now()) return;
    const first = window.setTimeout(() => setNow(Date.now()), 0);
    const timer = window.setInterval(() => setNow(Date.now()), 15_000);
    const done = window.setTimeout(() => setNow(Date.now()), at - Date.now() + 500);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(done);
      window.clearTimeout(first);
    };
  }, [at]);
  return at > now ? Math.ceil((at - now) / 60_000) : 0;
}
