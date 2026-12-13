import { apiClient } from "./client";

export type SupportCategory = "login" | "recovery" | "bug" | "other";

export interface SupportRequestInput {
  category: SupportCategory;
  replyEmail: string;
  message: string;
  /** Only for "recovery": what the person remembers of signing up. */
  recovery?: { accountEmail: string; device: string; country: string; signupMonth: number; signupYear: number };
  /** A hidden field people never fill in (a script that does is ignored). */
  website?: string;
}

/** Open to everyone, signed in or not. Answers the same whatever the details say. */
export function sendSupportRequest(input: SupportRequestInput) {
  return apiClient.post<{ reference: string }>("/support", input).then((r) => r.data);
}
