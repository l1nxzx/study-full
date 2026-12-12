import { apiClient } from "./client";

// The admin panel's API. Every call is checked on the server, against the account's record.

export interface AdminUser {
  id: string;
  email: string;
  name: string | null;
  role: "user" | "superadmin";
  disabled: boolean;
  /** Allowed to create classes (whose invite links can bring in new accounts). */
  canCreateClasses: boolean;
  referralCodeId: string | null;
  /** Signed up through this class's invite link instead of a referral code. */
  signedUpThroughClass: string | null;
  createdAt: string | null;
}

export interface AdminClass {
  id: string;
  name: string;
  admin: { id: string; email: string };
  memberCount: number;
  maxMembers: number;
  inviteSignups: number;
  maxInviteSignups: number;
  inviteEnabled: boolean;
  suspended: boolean;
  suspendedReason: string | null;
  createdAt: string;
  week: { signups: number; joins: number; removed: number };
  /** Anything that looks wrong, in words. */
  flags: string[];
}

export type ClassActivityType =
  | "created" | "joined" | "signed_up" | "left" | "removed" | "renamed" | "invite_reset" | "invite_on" | "invite_off"
  | "admin_transferred" | "suspended" | "unsuspended" | "deleted";

export interface ClassActivity {
  id: string;
  classId: string;
  className: string;
  type: ClassActivityType;
  actorEmail: string | null;
  targetEmail: string | null;
  at: string;
}

export interface AdminClassDetail {
  id: string;
  members: { userId: string; email: string; role: "admin" | "member"; joinedAt: string; via: string | null }[];
  activity: ClassActivity[];
}

export interface ReferralCode {
  code: string;
  display: string;
  note: string | null;
  maxUses: number;
  uses: number;
  revoked: boolean;
  expiresAt: string | null;
  status: "active" | "used_up" | "revoked" | "expired";
  createdAt: string;
  redemptions: { userId: string; email: string; at: string }[];
}

export interface AuditEntry {
  id: string;
  actorId: string;
  action: string;
  target: string | null;
  detail: Record<string, unknown> | null;
  at: string;
}

export const listUsers = () => apiClient.get<AdminUser[]>("/admin/users").then((r) => r.data);
export const resetPassword = (id: string, password: string) => apiClient.post(`/admin/users/${id}/password`, { password });
export const setDisabled = (id: string, disabled: boolean) => apiClient.post(`/admin/users/${id}/disabled`, { disabled });
export const listCodes = () => apiClient.get<ReferralCode[]>("/admin/referral-codes").then((r) => r.data);
export const createCode = (input: { maxUses: number; expiresAt?: string; note?: string }) =>
  apiClient.post<ReferralCode>("/admin/referral-codes", input).then((r) => r.data);
export const revokeCode = (code: string) => apiClient.post<ReferralCode>(`/admin/referral-codes/${code}/revoke`).then((r) => r.data);
export const listAudit = () => apiClient.get<AuditEntry[]>("/admin/audit").then((r) => r.data);

export const setCanCreateClasses = (id: string, enabled: boolean) => apiClient.post(`/admin/users/${id}/classes`, { enabled });
export const listClasses = () => apiClient.get<AdminClass[]>("/admin/classes").then((r) => r.data);
export const classDetail = (id: string) => apiClient.get<AdminClassDetail>(`/admin/classes/${id}`).then((r) => r.data);
export const suspendClass = (id: string, suspended: boolean, reason?: string) => apiClient.post(`/admin/classes/${id}/suspend`, { suspended, reason: reason || null });
export const deleteClass = (id: string) => apiClient.delete(`/admin/classes/${id}`);
export const listClassActivity = () => apiClient.get<ClassActivity[]>("/admin/class-activity").then((r) => r.data);

// ---- Security (backend services/security.service.ts) ----

export type SwitchName = "uploads" | "notes" | "sharing" | "signups" | "ai" | "classes" | "timetable" | "writes";
export interface SecurityEvent {
  id: string;
  type: string;
  userId: string | null;
  email: string | null;
  ip: string | null;
  path: string;
  detail: string | null;
  at: string;
}
export interface SecurityOverview {
  switches: { name: SwitchName; on: boolean; since: string | null; by: string | null }[];
  /** Accounts (or addresses) with the most events in the last day. */
  suspects: { userId: string | null; email: string | null; ip: string | null; count: number; types: Record<string, number>; lastAt: string }[];
  events: SecurityEvent[];
  /** Server errors, grouped by message. */
  errors: { message: string; count: number; lastAt: string; path: string; stack: string | null }[];
  seenAt: string | null;
  /** Alerts also go to a webhook (ALERT_WEBHOOK_URL is set). */
  webhook: boolean;
}

export const getSecurity = () => apiClient.get<SecurityOverview>("/admin/security").then((r) => r.data);
export const setSwitch = (name: SwitchName, on: boolean) => apiClient.put<SecurityOverview>("/admin/security/switches", { name, on }).then((r) => r.data);
export const markSecuritySeen = () => apiClient.post("/admin/security/seen");
export const getAlerts = () => apiClient.get<{ events: number; errors: number }>("/admin/alerts").then((r) => r.data);
