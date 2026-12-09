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

// Class timetable (services/classTimetable.service.ts)
const id = z.string().trim().min(1).max(40);
export const timetableConfigSchema = z.object({
  enabled: z.boolean(),
  allowSkip: z.boolean(),
  welcome: z.string().trim().max(1000).nullable(),
  questions: z
    .array(
      z.object({
        id,
        label: z.string().trim().min(1, "Give the question a name").max(80),
        answers: z
          .array(z.object({ id, label: z.string().trim().min(1, "Give the answer a name").max(60), groups: z.array(z.string().max(120)).max(20) }))
          .min(2, "A question needs at least two answers")
          .max(8),
        // A follow-up question, asked only after this answer to an earlier question.
        showIf: z.object({ questionId: id, answerId: id }).nullable().optional(),
      })
    )
    .max(12),
});
export const answersSchema = z.object({ answers: z.record(z.string().max(40), z.string().max(40)) });
export const timetableSourceSchema = z.object({ source: z.string().trim().min(1).max(64) });
