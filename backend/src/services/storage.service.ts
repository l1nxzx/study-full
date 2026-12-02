import sharp from "sharp";
import { randomUUID } from "crypto";
import { bucket } from "../config/firebase";

const IMAGE_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"]);
const MAX_IMAGE_DIMENSION = 2000;

export type AttachmentPurpose = "source" | "figure";

interface UploadResult {
  storagePath: string;
  url: string;
  fileType: string;
  fileSize: number;
  /** Pixel size, for pictures. */
  width?: number;
  height?: number;
}

// Signed links last a week and are renewed on every read. The expiry is rounded up to the next
// midnight (UTC), so a link stays the same all day: the browser can then keep a picture it has
// already loaded instead of fetching it again each time the note is opened.
const LINK_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;
function linkExpiry(): number {
  return Math.ceil(Date.now() / DAY_MS) * DAY_MS + LINK_DAYS * DAY_MS;
}

// Optimizes images with Sharp before storing; PDFs are stored as-is (never processed with Sharp).
// A picture that is part of the note's text (purpose "figure") keeps transparency (a diagram
// on a see-through background is stored as PNG, not flattened onto black) and its size is kept.
export async function uploadNoteAttachment(
  userId: string,
  noteId: string,
  file: Express.Multer.File,
  purpose: AttachmentPurpose = "source"
): Promise<UploadResult> {
  const isImage = IMAGE_MIME_TYPES.has(file.mimetype);
  const safeId = randomUUID();

  let buffer = file.buffer;
  let contentType = file.mimetype;
  let extension = isImage ? "jpg" : "pdf";
  let width: number | undefined;
  let height: number | undefined;

  if (isImage) {
    const pipeline = sharp(file.buffer)
      .rotate()
      .resize({ width: MAX_IMAGE_DIMENSION, height: MAX_IMAGE_DIMENSION, fit: "inside", withoutEnlargement: true });
    const keepAlpha = purpose === "figure" && Boolean((await sharp(file.buffer).metadata()).hasAlpha);
    const { data, info } = await (keepAlpha ? pipeline.png({ compressionLevel: 9 }) : pipeline.jpeg({ quality: 82 })).toBuffer({
      resolveWithObject: true,
    });
    buffer = data;
    contentType = keepAlpha ? "image/png" : "image/jpeg";
    extension = keepAlpha ? "png" : "jpg";
    width = info.width;
    height = info.height;
  }

  const storagePath = `users/${userId}/notes/${noteId}/${safeId}.${extension}`;
  const fileRef = bucket.file(storagePath);

  await fileRef.save(buffer, {
    contentType,
    metadata: { cacheControl: "private, max-age=31536000" },
  });

  const [url] = await fileRef.getSignedUrl({ action: "read", expires: linkExpiry() });

  return { storagePath, url, fileType: contentType, fileSize: buffer.length, width, height };
}

export async function deleteAttachmentFile(storagePath: string) {
  await bucket.file(storagePath).delete({ ignoreNotFound: true });
}

export async function refreshSignedUrl(storagePath: string) {
  const [url] = await bucket.file(storagePath).getSignedUrl({ action: "read", expires: linkExpiry() });
  return url;
}
