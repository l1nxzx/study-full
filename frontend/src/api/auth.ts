import { apiClient } from "./client";
import type { Preferences, User } from "@/types";

interface AuthResponse {
  token: string;
  user: User;
}

/** An account waiting to be deleted signs in with no session: it can be restored (restore). */
export type LoginResponse = AuthResponse | { pendingDeletion: { purgeAt: string } };

export function login(email: string, password: string) {
  return apiClient.post<LoginResponse>("/auth/login", { email, password }).then((r) => r.data);
}

export function restore(email: string, password: string) {
  return apiClient.post<LoginResponse>("/auth/restore", { email, password }).then((r) => r.data);
}

// Signing up needs a referral code, or a class's invite code (the account then joins that class).
// `acceptTerms` and `ageConfirmed` are the two boxes ticked on the form; the server refuses without them.
export function register(email: string, password: string, access: { referralCode: string } | { classInvite: string }) {
  return apiClient
    .post<AuthResponse>("/auth/register", { email, password, ...access, acceptTerms: true, ageConfirmed: true })
    .then((r) => r.data);
}

/** A password reset link from the superadmin: is it good, and whose account (masked). */
export function inspectReset(token: string) {
  return apiClient.get<{ email: string }>(`/auth/reset/${encodeURIComponent(token)}`).then((r) => r.data);
}

export function resetPassword(token: string, password: string) {
  return apiClient.post("/auth/reset", { token, password }).then(() => undefined);
}

export function acceptTerms() {
  return apiClient.post<User>("/auth/accept-terms", { accept: true }).then((r) => r.data);
}

/** Everything the server keeps about the account, as a JSON file. */
export function exportData(password: string) {
  return apiClient.post<Blob>("/auth/export", { password }, { responseType: "blob" }).then((r) => r.data);
}

/** Closes the account now; it is deleted for good on `purgeAt` unless restored by signing in. */
export function deleteAccount(password: string) {
  return apiClient.post<{ purgeAt: string }>("/auth/delete-account", { password }).then((r) => r.data);
}

export function getMe() {
  return apiClient.get<User>("/auth/me").then((r) => r.data);
}

export function changePassword(currentPassword: string, newPassword: string) {
  return apiClient.post("/auth/change-password", { currentPassword, newPassword });
}

export function updateProfile(name: string | null) {
  return apiClient.patch<User>("/auth/me", { name: name ?? "" }).then((r) => r.data);
}

export function updatePreferences(preferences: Preferences) {
  return apiClient.patch<User>("/auth/me", { preferences }).then((r) => r.data);
}
