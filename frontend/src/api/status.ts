import { apiClient } from "./client";

// What the superadmin switched off for everyone, and an announcement (backend GET /api/status).
export type ServiceName = "uploads" | "notes" | "sharing" | "signups" | "ai" | "classes" | "timetable" | "writes";
export interface ServiceStatus {
  off: { name: ServiceName; since: string; message: string | null }[];
  announcement: { message: string; at: string } | null;
}

export const getServiceStatus = () => apiClient.get<ServiceStatus>("/status").then((r) => r.data);
