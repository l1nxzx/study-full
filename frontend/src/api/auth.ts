import { apiClient } from "./client";
import type { Preferences, User } from "@/types";

interface AuthResponse {
  token: string;
  user: User;
}

export function login(email: string, password: string) {
  return apiClient.post<AuthResponse>("/auth/login", { email, password }).then((r) => r.data);
}

// Signing up needs a referral code, or a class's invite code (the account then joins that class).
// `acceptTerms` and `ageConfirmed` are the two boxes ticked on the form; the server refuses without them.
export function register(email: string, password: string, access: { referralCode: string } | { classInvite: string }) {
  return apiClient
    .post<AuthResponse>("/auth/register", { email, password, ...access, acceptTerms: true, ageConfirmed: true })
    .then((r) => r.data);
}

export function acceptTerms() {
  return apiClient.post<User>("/auth/accept-terms", { accept: true }).then((r) => r.data);
}

/** Everything the server keeps about the account, as a JSON file. */
export function exportData() {
  return apiClient.get<Blob>("/auth/export", { responseType: "blob" }).then((r) => r.data);
}

export function deleteAccount(password: string) {
  return apiClient.post("/auth/delete-account", { password });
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
