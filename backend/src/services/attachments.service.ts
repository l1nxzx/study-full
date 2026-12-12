import { AggregateField } from "firebase-admin/firestore";
import { db, FieldValue } from "../config/firebase";
import { AppError } from "../utils/AppError";
import { deleteAttachmentFile, refreshSignedUrl, uploadNoteAttachment, type AttachmentPurpose } from "./storage.service";

const collection = db.collection("attachments");

// What one account may keep: files in all, and per note.
export const MAX_ACCOUNT_BYTES = 300 * 1024 * 1024;
export const MAX_FILES_PER_NOTE = 30;

/** Refuses an upload that would go over the account's storage or the note's number of files. */
async function checkStorageRoom(userId: string, noteId: string, incomingBytes: number) {
  const [perNote, perAccount] = await Promise.all([
    collection.where("noteId", "==", noteId).count().get(),
    collection.where("userId", "==", userId).aggregate({ bytes: AggregateField.sum("fileSize") }).get(),
  ]);
  if (perNote.data().count >= MAX_FILES_PER_NOTE) {
    throw AppError.badRequest(`A note can have at most ${MAX_FILES_PER_NOTE} files.`, "TOO_MANY_FILES");
  }
  if ((perAccount.data().bytes ?? 0) + incomingBytes > MAX_ACCOUNT_BYTES) {
    throw AppError.badRequest("Your storage is full (300 MB). Delete some files to add more.", "STORAGE_FULL");
  }
}

// Signed URLs expire (see storage.service.ts), so every read regenerates a fresh one
// rather than trusting whatever was stored at upload time.
export async function listAttachmentsForNote(noteId: string) {
  const snapshot = await collection.where("noteId", "==", noteId).get();
  const attachments = snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }) as any);
  attachments.sort((a, b) => a.createdAt?.toMillis?.() - b.createdAt?.toMillis?.());
  await Promise.all(
    attachments.map(async (attachment) => {
      attachment.url = await refreshSignedUrl(attachment.storagePath);
    })
  );
  return attachments;
}

export async function addAttachment(
  userId: string,
  noteId: string,
  file: Express.Multer.File,
  purpose: AttachmentPurpose = "source"
) {
  await checkStorageRoom(userId, noteId, file.size);
  const uploaded = await uploadNoteAttachment(userId, noteId, file, purpose);

  const docRef = collection.doc();
  const payload = {
    userId,
    noteId,
    storagePath: uploaded.storagePath,
    fileName: file.originalname,
    fileType: uploaded.fileType,
    fileSize: uploaded.fileSize,
    url: uploaded.url,
    purpose,
    ...(uploaded.width && uploaded.height ? { width: uploaded.width, height: uploaded.height } : {}),
    createdAt: FieldValue.serverTimestamp(),
  };
  await docRef.set(payload);
  return { id: docRef.id, ...payload };
}

export async function deleteAttachment(userId: string, noteId: string, attachmentId: string) {
  const doc = await collection.doc(attachmentId).get();
  const data = doc.data();

  if (!doc.exists || data?.userId !== userId || data?.noteId !== noteId) {
    throw AppError.notFound("attachment");
  }

  await deleteAttachmentFile(data.storagePath);
  await collection.doc(attachmentId).delete();
}

export async function deleteAllAttachmentsForNote(noteId: string) {
  const snapshot = await collection.where("noteId", "==", noteId).get();
  await Promise.all(
    snapshot.docs.map(async (doc) => {
      await deleteAttachmentFile(doc.data().storagePath);
      await doc.ref.delete();
    })
  );
}

// Pictures placed in a note's text are referred to by id from its Markdown. Once the saved text
// no longer mentions one, the file is deleted. A picture uploaded in the last hour is kept
// whatever the text says: it may belong to an edit that hasn't been saved yet.
const UNSAVED_GRACE_MS = 60 * 60 * 1000;

export async function pruneUnusedFigureImages(noteId: string, markdown: string): Promise<void> {
  const snapshot = await collection.where("noteId", "==", noteId).get();
  const now = Date.now();
  await Promise.all(
    snapshot.docs.map(async (doc) => {
      const data = doc.data();
      if (data.purpose !== "figure" || markdown.includes(doc.id)) return;
      const created = data.createdAt?.toMillis?.() ?? now;
      if (now - created < UNSAVED_GRACE_MS) return;
      await deleteAttachmentFile(data.storagePath);
      await doc.ref.delete();
    })
  );
}
