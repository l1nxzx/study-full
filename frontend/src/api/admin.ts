import { apiClient } from "./client";

// The admin panel's API. Every call is checked on the server, against the account's record.

export interface AdminUser {
  id: string;
  email: string;
  name: string | null;
  role: "user" | "superadmin";
  disabled: boolean;
  /** "auto": suspended by the detection rules; "admin": by you. */
  disabledReason?: string | null;
  trusted?: boolean;
  /** When it will be deleted for good (waiting 30 days), or null. */
  pendingDeletion?: string | null;
  lastLoginAt?: string | null;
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
export const setDisabled = (id: string, disabled: boolean, reason?: string) => apiClient.post(`/admin/users/${id}/disabled`, { disabled, ...(reason ? { reason } : {}) });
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
  switches: { name: SwitchName; on: boolean; since: string | null; by: string | null; reason?: string | null; message?: string | null }[];
  /** Shown to everyone in a banner, with nothing switched off. */
  announcement?: { message: string; at: string } | null;
  /** Accounts (or addresses) with the most events in the last day. */
  suspects: { userId: string | null; email: string | null; ip: string | null; count: number; types: Record<string, number>; lastAt: string }[];
  events: SecurityEvent[];
  /** Server errors, grouped by message. */
  errors: { message: string; count: number; lastAt: string; path: string; stack: string | null }[];
  seenAt: string | null;
  /** Alerts also go to a webhook (ALERT_WEBHOOK_URL is set). */
  webhook: boolean;
  /** Which alert channels have a webhook (backend services/notify.service.ts). */
  channels?: { major: boolean; minor: boolean; admin: boolean };
  /** Accounts with the highest risk score now (backend services/detection.service.ts). */
  risks?: { userId: string; email: string | null; score: number; peak: number; updatedAt: string; reasons: string }[];
  autoSuspend?: boolean;
  thresholds?: { watch: number; suspend: number };
}

export interface AccountDevice {
  key: string;
  deviceId: string | null;
  device: string;
  userAgent: string | null;
  timeZone: string | null;
  screen: string | null;
  language: string | null;
  firstSeen: string;
  lastSeen: string;
  lastIp: string | null;
  seen: number;
}

export interface AccountDetail {
  id: string;
  email: string;
  name: string | null;
  role: string;
  createdAt: string | null;
  disabled: boolean;
  disabledReason: string | null;
  disabledNote: string | null;
  disabledAt: string | null;
  trusted: boolean;
  canCreateClasses: boolean;
  referralCodeId: string | null;
  signedUpThroughClass: string | null;
  deletion: { requestedAt: string; purgeAt: string } | null;
  termsAcceptedAt: string | null;
  lastExportAt: string | null;
  signup: { at: string; ip: string | null; device: string; timeZone: string | null } | null;
  lastLogin: { at: string; ip: string | null; device: string } | null;
  risk: { score: number; peak: number; updatedAt: string | null; reasons: { rule: string; points: number; at: string; detail: string | null }[] };
  devices: AccountDevice[];
  ips: { ip: string; firstSeen: string; lastSeen: string; seen: number; lastDevice: string }[];
  related: { userId: string; email: string; links: string[] }[];
  usage: {
    notes: number;
    tests: number;
    attempts: number;
    tasks: number;
    conversations: number;
    files: number;
    storageBytes: number;
    publicLinks: number;
    aiLast7Days: { day: string; units: number; requests: number }[];
  };
  classes: { classId: string; name: string; role: string; joinedAt: string }[];
  events: { id: string; type: string; ip: string | null; path: string; detail: string | null; at: string }[];
  actions: { id: string; actorId: string; action: string; at: string; detail: unknown }[];
  /** The account's own activity (backend services/accountLog.service.ts). */
  activity: { id: string; type: string; at: string; ip: string | null; device: string | null; detail: string | null }[];
}

export const getSecurity = () => apiClient.get<SecurityOverview>("/admin/security").then((r) => r.data);
export const setSwitch = (name: SwitchName, on: boolean, note: { reason?: string; message?: string } = {}) =>
  apiClient.put<SecurityOverview>("/admin/security/switches", { name, on, ...(note.reason ? { reason: note.reason } : {}), ...(note.message ? { message: note.message } : {}) }).then((r) => r.data);
export const setAnnouncement = (message: string | null) => apiClient.put("/admin/security/announcement", { message });
export const markSecuritySeen = () => apiClient.post("/admin/security/seen");
export const getAlerts = () => apiClient.get<{ events: number; errors: number; support: number }>("/admin/alerts").then((r) => r.data);
export const setAutoSuspend = (autoSuspend: boolean) => apiClient.put("/admin/security/detection", { autoSuspend });

// ---- One account ----
export const getAccount = (id: string) => apiClient.get<AccountDetail>(`/admin/users/${id}`).then((r) => r.data);
export const endSessions = (id: string) => apiClient.post(`/admin/users/${id}/end-sessions`);
export const setTrusted = (id: string, trusted: boolean) => apiClient.post(`/admin/users/${id}/trusted`, { trusted });
export const resetRisk = (id: string) => apiClient.post(`/admin/users/${id}/reset-risk`);
export const cancelDeletion = (id: string) => apiClient.post(`/admin/users/${id}/cancel-deletion`);

// ---- Support requests (the form in pages/SupportPage.tsx) ----
export type SupportStatus = "new" | "answered" | "closed";
export type SupportVerdict = "match" | "seen" | "differs" | "unknown";

export interface SupportRow {
  id: string;
  reference: string;
  category: "login" | "recovery" | "bug" | "other";
  status: SupportStatus;
  replyEmail: string;
  message: string;
  accountId: string | null;
  signedIn: boolean;
  createdAt: string;
  updatedAt: string | null;
}

export interface SupportWhere {
  device: string | null;
  ip: string | null;
  country: string | null;
  countryName: string | null;
  timeZone: string | null;
}

export interface SupportDetail extends SupportRow {
  language: "en" | "sk";
  note: string | null;
  recovery: { accountEmail: string; device: string; country: string; signupMonth: number; signupYear: number } | null;
  /** The account the request is about (the email named, else the reply email), if there is one. */
  account: { id: string; email: string; signedUpAt: string | null } | null;
  /** What sign-up recorded. */
  atSignup: SupportWhere | null;
  /** What the form was sent from. */
  sentFrom: SupportWhere & { screen: string | null; language: string | null };
  checks: { ip: SupportVerdict; country: SupportVerdict; device: SupportVerdict; browser: SupportVerdict; timeZone: SupportVerdict } | null;
  /** What the person said (lost-account requests only). */
  claimed: { device: string; country: string; countryName: string; month: number; year: number; monthAndYear: SupportVerdict; countryCheck: SupportVerdict } | null;
}

export const listSupport = () => apiClient.get<{ requests: SupportRow[]; open: number }>("/admin/support").then((r) => r.data);
export const getSupport = (id: string) => apiClient.get<SupportDetail>(`/admin/support/${id}`).then((r) => r.data);
export const updateSupport = (id: string, body: { status: SupportStatus; note?: string }) => apiClient.post<SupportDetail>(`/admin/support/${id}`, body).then((r) => r.data);

/** A one-time link the superadmin emails to the person, who then picks their own password. */
export const createResetLink = (id: string) => apiClient.post<{ url: string; expiresAt: string }>(`/admin/users/${id}/reset-link`).then((r) => r.data);
