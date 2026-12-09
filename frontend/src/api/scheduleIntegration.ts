import { apiClient } from "./client";

export interface ScheduleIntegrationStatus {
  connected: boolean;
  sourceHost: string | null;
  lastSyncAt: string | null;
  lastSyncStatus: "ok" | "error" | null;
  lastSyncError: string | null;
  /** Set when you see a class's shared timetable instead of your own link. */
  classSource?: { classId: string; className: string; syncedAt: string | null; syncStatus: "ok" | "error" | null; syncError: string | null; unanswered: number } | null;
  /** Classes in which a shared timetable is on: what you can choose instead of your own link. */
  classOptions?: { id: string; name: string }[];
}

export function getStatus() {
  return apiClient.get<ScheduleIntegrationStatus>("/schedule-integration/status").then((r) => r.data);
}

export function connect(icsUrl: string) {
  return apiClient.post("/schedule-integration/connect", { icsUrl });
}

export function syncNow() {
  return apiClient.post("/schedule-integration/sync");
}

export function disconnect() {
  return apiClient.delete("/schedule-integration");
}

// "personal" (your own link) or a class's id: which timetable you see.
export function setSource(source: string) {
  return apiClient.put("/schedule-integration/source", { source });
}
