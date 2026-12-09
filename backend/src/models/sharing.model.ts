import { z } from "zod";

export const shareRoleSchema = z.enum(["viewer", "editor"]);

const email = z.string().trim().toLowerCase().email("Enter a valid email address").max(254);

export const updateSharingSchema = z.object({
  // "restricted": only the people listed can open the link (signed in). "anyone": anyone with the
  // link can read the note, without an account; editing still needs to be one of the editors.
  linkAccess: z.enum(["restricted", "anyone"]),
  // What the link shows to viewers: the note as it is now ("live"), or the last version the owner
  // published ("published"). Omitted: unchanged.
  linkVersion: z.enum(["live", "published"]).optional(),
  // Whether viewers may select, copy and print the text. Omitted: unchanged (default true).
  allowCopy: z.boolean().optional(),
  // Whether people it's shared with see it under their subject with the same code. Omitted: unchanged.
  shareSubject: z.boolean().optional(),
  // People who may never open the note, even with an open link, and can't be added. Omitted: unchanged.
  blocked: z.array(email).max(200).optional(),
  // Classes the note is shared with: everyone in the class, or one group of it (an answer to one of
  // the class's questions), as long as they are in it. Omitted: unchanged.
  classes: z
    .array(
      z.object({
        classId: z.string().min(1).max(64),
        role: shareRoleSchema,
        group: z.object({ questionId: z.string().min(1).max(40), answerId: z.string().min(1).max(40) }).nullable().optional(),
      })
    )
    .max(20)
    .optional(),
  people: z
    .array(
      z.object({
        email: z.string().trim().toLowerCase().email("Enter a valid email address").max(254),
        role: shareRoleSchema,
      })
    )
    .max(50, "A note can be shared with at most 50 people"),
});

// What someone the note is shared with may change: the text and the title, never where it is filed.
export const updateSharedNoteSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  contentMarkdown: z.string().max(200_000).optional(),
});

export const blockPersonSchema = z.object({ email });

export type ShareRole = z.infer<typeof shareRoleSchema>;
export type UpdateSharingInput = z.infer<typeof updateSharingSchema>;
export type UpdateSharedNoteInput = z.infer<typeof updateSharedNoteSchema>;

// Your choice of subject for a note shared with you: a subject id, null for none, "auto" to match it again.
export const sharedNoteSubjectSchema = z.object({ subjectId: z.union([z.string().min(1).max(64), z.null(), z.literal("auto")]) });
