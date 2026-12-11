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

// A class's groups: questions members answer (services/classQuestions.service.ts).
const id = z.string().trim().min(1).max(40);
export const classQuestionsSchema = z.object({
  allowSkip: z.boolean(),
  welcome: z.string().trim().max(1000).nullable(),
  questions: z
    .array(
      z.object({
        id,
        label: z.string().trim().min(1, "Give the question a name").max(80),
        answers: z
          .array(z.object({ id, label: z.string().trim().min(1, "Give the answer a name").max(60) }))
          .min(2, "A question needs at least two answers")
          .max(8),
        // A follow-up question, asked only after this answer to an earlier question.
        showIf: z.object({ questionId: id, answerId: id }).nullable().optional(),
      })
    )
    .max(12),
});
export const answersSchema = z.object({ answers: z.record(z.string().max(40), z.string().max(40)) });

// A class's subjects, kept by its admin (services/classShelf.service.ts), in order.
export const classSubjectsSchema = z.object({
  subjects: z
    .array(z.object({ id: z.string().max(40).nullable().optional(), code: z.string().trim().min(1, "Every subject needs a code").max(20), name: z.string().trim().max(60) }))
    .max(40),
});
// Moving a note or test to a class subject, to "other", or back to "auto".
export const classPlacementSchema = z.object({
  kind: z.enum(["note", "test"]),
  itemId: z.string().min(1).max(64),
  subjectId: z.string().min(1).max(40),
});
