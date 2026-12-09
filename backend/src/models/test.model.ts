import { z } from "zod";

export const testSettingsSchema = z.object({
  difficulty: z.enum(["easy", "medium", "hard", "very_hard"]),
  thinking: z.enum(["recall", "understanding", "deep"]),
  logic: z.enum(["low", "medium", "high"]),
  durationMinutes: z.number().int().min(10).max(120),
  instructions: z.string().trim().max(3000).optional(),
  // The student's own number of questions; absent (or null) means it is worked out from the settings.
  questionCount: z.number().int().min(3).max(40).nullable().optional(),
  // How many of the questions are multiple choice (A-D); the rest are written. Absent means none.
  choiceQuestions: z.number().int().min(0).max(40).optional(),
});

export const createTestSchema = z.object({
  noteIds: z.array(z.string().min(1)).min(1).max(15),
  title: z.string().trim().max(200).optional(),
  settings: testSettingsSchema,
  // Share it with a class you're in as soon as it is written (its members can take it).
  shareWithClassId: z.string().min(1).max(64).optional(),
  // Only one group of that class (an answer to one of its questions); absent: the whole class.
  shareWithGroup: z.object({ questionId: z.string().min(1).max(40), answerId: z.string().min(1).max(40) }).nullable().optional(),
});

export const shareTestSchema = z.object({ classId: z.string().min(1).max(64), group: z.object({ questionId: z.string().min(1).max(40), answerId: z.string().min(1).max(40) }).nullable().optional() });

export const saveTestAnswersSchema = z.object({
  answers: z.record(z.string().max(20), z.string().max(20000)),
  elapsedSeconds: z.number().int().min(0).max(60 * 60 * 24).optional(),
});

export type CreateTestInput = z.infer<typeof createTestSchema>;
export type SaveTestAnswersInput = z.infer<typeof saveTestAnswersSchema>;
