import { z } from "zod";

export const registerSchema = z
  .object({
    email: z.string().email().toLowerCase().trim(),
    password: z.string().min(8, "Password must be at least 8 characters").max(200),
    // Typed by hand: spaces, dashes and case don't matter (normalized on the server).
    referralCode: z.string().trim().min(8, "Enter the referral code").max(40).optional(),
    // Or a class's invite code, from its invite link: the account joins that class.
    classInvite: z.string().trim().toLowerCase().min(8).max(32).optional(),
    // Agreed to the Terms of use and read the Privacy policy, and is 16 or older or has a parent's
    // or guardian's consent (GDPR article 8, the age set by Slovak law). Both must be ticked.
    acceptTerms: z.literal(true, { message: "Agree to the Terms of use to create an account" }),
    ageConfirmed: z.literal(true, { message: "Confirm your age to create an account" }),
  })
  .refine((v) => Boolean(v.referralCode) !== Boolean(v.classInvite), { message: "Enter the referral code", path: ["referralCode"] });

export const loginSchema = z.object({
  email: z.string().email().toLowerCase().trim(),
  password: z.string().min(1, "Password is required"),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8, "Password must be at least 8 characters"),
});

// Per-account display preferences, synced across devices. Every field is optional so a
// client can patch just the one it changed.
export const preferencesSchema = z
  .object({
    // Interface language; unset means the device decides (country, then browser).
    language: z.enum(["en", "sk"]).optional(),
    readingFont: z.enum(["literata", "instrument", "system-serif", "system-sans"]).optional(),
    uiFont: z.enum(["instrument", "system"]).optional(),
    notebookPaper: z.enum(["light", "dark"]).optional(),
    notebookTextSize: z.enum(["small", "medium", "large"]).optional(),
    dismissedTips: z.array(z.string().max(60)).max(50).optional(),
    // Subjects pinned to the top of the sidebar, in order, and how many subjects the sidebar
    // shows before "Show more" (0 shows all).
    pinnedSubjects: z.array(z.string().min(1).max(60)).max(50).optional(),
    sidebarSubjectCount: z.number().int().min(0).max(50).optional(),
    // Notes classmates share with your classes or groups, listed with your own notes (default on),
    // and the ones you hid one by one (services/classFeed.service.ts).
    showClassNotes: z.boolean().optional(),
    hiddenClassNotes: z.array(z.string().min(1).max(64)).max(500).optional(),
    // "Add your timetable" put off until then (ISO time).
    timetablePromptAfter: z.string().max(40).optional(),
  })
  .strict();

export const updateProfileSchema = z.object({
  name: z
    .string()
    .trim()
    .max(60, "Name is too long")
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional(),
  preferences: preferencesSchema.optional(),
});

// A password reset link made by the superadmin (services/passwordReset.service.ts).
export const resetPasswordSchema = z.object({
  token: z.string().min(20).max(100),
  password: z.string().min(8, "Password must be at least 8 characters").max(200),
});

export const acceptTermsSchema = z.object({ accept: z.literal(true) });

export const deleteAccountSchema = z.object({ password: z.string().min(1, "Password is required").max(200) });

export const exportDataSchema = deleteAccountSchema;

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type Preferences = z.infer<typeof preferencesSchema>;
