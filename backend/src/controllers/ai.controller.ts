import { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import { protectFigures, restoreFigures } from "../utils/figures";
import { markNotExamined, stripForTesting, stripReviewMarkup, stripReviewTagsOnly } from "../utils/noteMarkup";
import { getReadableNote } from "../services/sharing.service";
import type { AuthPayload } from "../types";
import { aiUsageFor } from "../middleware/aiLimit";
import * as aiService from "../services/openai.service";
import { buildCacheKey, getCached, hashText, ONE_HOUR_MS, setCached } from "../services/aiCache.service";

// Notes as quizzes and flashcards see them: without the text marked as not examined.
// Readable notes: the user's own, and notes shared with them.
export async function loadReadableNotes(user: AuthPayload, noteIds: string[]) {
  const notes = await Promise.all(noteIds.map((id) => getReadableNote(user, id)));
  return notes.map((n) => ({ title: n.title, contentMarkdown: stripForTesting(n.contentMarkdown) }));
}

export const summary = asyncHandler(async (req: Request, res: Response) => {
  const note = await getReadableNote(req.user!, req.body.noteId);
  const cleanContent = stripReviewMarkup(note.contentMarkdown);
  const cacheKey = buildCacheKey(["summary", req.user!.userId, req.body.noteId, hashText(cleanContent)]);

  if (!req.body.forceRefresh) {
    const cached = getCached(cacheKey);
    if (cached) return res.json(cached);
  }

  const result = await aiService.generateSummary({ title: note.title, contentMarkdown: cleanContent });
  setCached(cacheKey, result, ONE_HOUR_MS);
  res.json(result);
});

export const explain = asyncHandler(async (req: Request, res: Response) => {
  const note = await getReadableNote(req.user!, req.body.noteId);
  const cleanContent = stripReviewMarkup(note.contentMarkdown);
  const cacheKey = buildCacheKey([
    "explain",
    req.user!.userId,
    req.body.noteId,
    req.body.mode,
    hashText(cleanContent + req.body.text),
  ]);

  if (!req.body.forceRefresh) {
    const cached = getCached(cacheKey);
    if (cached) return res.json(cached);
  }

  const result = await aiService.explainText({ title: note.title, contentMarkdown: cleanContent }, req.body.text, req.body.mode);
  setCached(cacheKey, result, ONE_HOUR_MS);
  res.json(result);
});

export const quiz = asyncHandler(async (req: Request, res: Response) => {
  const notes = await loadReadableNotes(req.user!, req.body.noteIds);
  const result = await aiService.generateQuiz(notes, {
    numQuestions: req.body.numQuestions,
    difficulty: req.body.difficulty,
    questionTypes: req.body.questionTypes,
    includeBeyondNotes: req.body.includeBeyondNotes,
    instructions: req.body.instructions,
  });
  res.json(result);
});

export const flashcards = asyncHandler(async (req: Request, res: Response) => {
  const notes = await loadReadableNotes(req.user!, req.body.noteIds);
  const result = await aiService.generateFlashcards(notes, req.body.count);
  res.json(result);
});

export const ask = asyncHandler(async (req: Request, res: Response) => {
  const note = await getReadableNote(req.user!, req.body.noteId);
  const result = await aiService.askNote(
    { title: note.title, contentMarkdown: markNotExamined(note.contentMarkdown) },
    req.body.question,
    req.body.history
  );
  res.json(result);
});

export const chat = asyncHandler(async (req: Request, res: Response) => {
  const result = await aiService.generalChat(req.body.message, req.body.history, req.body.context);
  res.json(result);
});

export const rewrite = asyncHandler(async (req: Request, res: Response) => {
  const note = await getReadableNote(req.user!, req.body.noteId);
  // The AI rewrites the words; the drawings and pictures wait outside and are put back after.
  const figures: string[] = [];
  const cleanContent = protectFigures(stripReviewTagsOnly(note.contentMarkdown), figures);
  const selection = req.body.selectionText ? protectFigures(req.body.selectionText, figures) : null;
  const result = await aiService.rewriteNote(
    { title: note.title, contentMarkdown: cleanContent.text },
    { scope: req.body.scope, selectionText: selection?.text, instructions: req.body.instructions }
  );
  const expected = req.body.scope === "selection" ? (selection?.used ?? []) : cleanContent.used;
  res.json({ ...result, rewritten: restoreFigures(result.rewritten, figures, expected) });
});

export const usage = asyncHandler(async (req: Request, res: Response) => {
  res.json(await aiUsageFor(req.user!.userId));
});
