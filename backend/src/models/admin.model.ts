import { z } from "zod";

export const createReferralCodeSchema = z.object({
  maxUses: z.coerce.number().int().min(1).max(100),
  expiresAt: z
    .string()
    .datetime()
    .optional()
    .refine((v) => !v || Date.parse(v) > Date.now(), "Expiry must be in the future"),
  note: z.string().trim().max(100).optional(),
});

export const setPasswordSchema = z.object({
  password: z.string().min(8, "Password must be at least 8 characters").max(200),
});

export const setDisabledSchema = z.object({
  disabled: z.boolean(),
  /** Why (for the admin panel and the alert); optional. */
  reason: z.string().trim().max(200).optional(),
});

export const trustedSchema = z.object({ trusted: z.boolean() });

// Automatic suspension by the detection rules (services/detection.service.ts).
export const detectionSchema = z.object({ autoSuspend: z.boolean() });

export type CreateReferralCodeInput = z.infer<typeof createReferralCodeSchema>;

// Turning an emergency switch off or back on (services/security.service.ts).
export const switchSchema = z.object({
  name: z.enum(["uploads", "notes", "sharing", "signups", "ai", "classes", "timetable", "writes"]),
  on: z.boolean(),
  /** Why (only in the admin panel and the alert). */
  reason: z.string().trim().max(300).optional(),
  /** Shown to everyone in a banner while it is off. */
  message: z.string().trim().max(300).optional(),
});

export const announcementSchema = z.object({ message: z.string().trim().max(300).nullable() });
