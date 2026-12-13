import { z } from "zod";

export const SUPPORT_CATEGORIES = ["login", "recovery", "bug", "other"] as const;
export const SUPPORT_STATUSES = ["new", "answered", "closed"] as const;

// What someone remembers about the account, for the superadmin to compare with what Study recorded
// at sign-up. Only asked for in the "recovery" category. The country is a two-letter code picked
// from a list in the app.
const recoverySchema = z.object({
  accountEmail: z.string().email().toLowerCase().trim().max(200),
  device: z.string().trim().min(2).max(120),
  country: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/),
  signupMonth: z.number().int().min(1).max(12),
  signupYear: z.number().int().min(2020).max(2100),
});

// Open to people who aren't signed in, so it is validated strictly. `website` is a hidden field a
// person never fills in: a script that does is answered as if it worked, and nothing is saved.
export const supportRequestSchema = z
  .object({
    category: z.enum(SUPPORT_CATEGORIES),
    replyEmail: z.string().email().toLowerCase().trim().max(200),
    message: z.string().trim().min(10, "Write a few words about what happened").max(4000),
    recovery: recoverySchema.optional(),
    website: z.string().max(200).optional(),
  })
  .refine((v) => v.category !== "recovery" || Boolean(v.recovery), { message: "Fill in the account details", path: ["recovery"] });

export const supportUpdateSchema = z.object({
  status: z.enum(SUPPORT_STATUSES),
  note: z.string().trim().max(2000).optional(),
});

export type SupportRequestInput = z.infer<typeof supportRequestSchema>;
export type SupportUpdateInput = z.infer<typeof supportUpdateSchema>;
