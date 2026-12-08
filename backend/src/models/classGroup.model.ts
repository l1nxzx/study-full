import { z } from "zod";

const className = z.string().trim().min(1, "Give the class a name").max(60, "The name is too long");

export const createClassGroupSchema = z.object({ name: className });

export const updateClassGroupSchema = z.object({
  name: className.optional(),
  inviteEnabled: z.boolean().optional(),
  resetInvite: z.boolean().optional(),
});

export const transferAdminSchema = z.object({ userId: z.string().min(1) });

// Superadmin
export const suspendClassSchema = z.object({
  suspended: z.boolean(),
  reason: z.string().trim().max(200).nullable().optional(),
});
export const allowClassesSchema = z.object({ enabled: z.boolean() });
