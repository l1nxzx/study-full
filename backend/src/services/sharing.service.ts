import { randomBytes } from "crypto";
import { db } from "../config/firebase";
import { AppError } from "../utils/AppError";
import type { AuthPayload } from "../types";
import type { ShareRole, UpdateSharedNoteInput, UpdateSharingInput } from "../models/sharing.model";
import { getNoteRaw, setNoteSharing, updateNote } from "./notes.service";
import { addAttachment, listAttachmentsForNote } from "./attachments.service";

// Sharing a note, the way a shared document works: the owner lists people by email, each a viewer
// or an editor, and chooses whether anyone with the link may read it too. The link carries a
// random token, not the note's id. Access is decided on every request from the note itself, so
// removing someone or turning the link off takes effect at once.
//
// Fields on the note document (all optional; a note never shared has none):
//   shareToken    random id used in the link (/s/<token>), made the first time sharing is set up
//   linkAccess    "restricted" (default) or "anyone"
//   sharedWith    [{ email, role }]
//   sharedEmails  the same emails, for the "shared with me" query (array-contains)

const notes = db.collection("notes");
const users = db.collection("users");

export type AccessRole = "owner" | ShareRole;
type Viewer = Pick<AuthPayload, "userId" | "email"> | undefined;

interface SharedPerson {
  email: string;
  role: ShareRole;
}

function newToken() {
  return randomBytes(16).toString("base64url");
}

function roleFor(note: any, viewer: Viewer): AccessRole | null {
  if (viewer && note.userId === viewer.userId) return "owner";
  const email = viewer?.email?.toLowerCase();
  const person = email ? (note.sharedWith as SharedPerson[] | undefined)?.find((p) => p.email === email) : undefined;
  if (person) return person.role;
  if (note.linkAccess === "anyone") return "viewer";
  return null;
}

async function accountsByEmail(emails: string[]): Promise<Map<string, { name: string | null }>> {
  const found = new Map<string, { name: string | null }>();
  for (let i = 0; i < emails.length; i += 30) {
    const chunk = emails.slice(i, i + 30);
    const snapshot = await users.where("email", "in", chunk).select("email", "name").get();
    for (const doc of snapshot.docs) found.set(doc.data().email, { name: doc.data().name ?? null });
  }
  return found;
}

async function sharingView(note: any) {
  const people = (note.sharedWith ?? []) as SharedPerson[];
  const accounts = people.length ? await accountsByEmail(people.map((p) => p.email)) : new Map();
  return {
    token: (note.shareToken as string | undefined) ?? null,
    linkAccess: (note.linkAccess as "restricted" | "anyone" | undefined) ?? "restricted",
    people: people.map((p) => ({ ...p, hasAccount: accounts.has(p.email), name: accounts.get(p.email)?.name ?? null })),
  };
}

export async function getSharing(userId: string, noteId: string) {
  return sharingView(await getNoteRaw(userId, noteId));
}

export async function updateSharing(owner: AuthPayload, noteId: string, input: UpdateSharingInput) {
  const note = await getNoteRaw(owner.userId, noteId);
  const ownerEmail = owner.email.toLowerCase();
  // One entry per address (the last role given wins); the owner is never listed.
  const byEmail = new Map<string, ShareRole>();
  for (const person of input.people) if (person.email !== ownerEmail) byEmail.set(person.email, person.role);
  const people = [...byEmail].map(([email, role]) => ({ email, role }));
  const fields = {
    shareToken: note.shareToken ?? newToken(),
    linkAccess: input.linkAccess,
    sharedWith: people,
    sharedEmails: people.map((p) => p.email),
  };
  await setNoteSharing(owner.userId, noteId, fields);
  return sharingView({ ...note, ...fields });
}

async function noteByToken(token: string) {
  if (!/^[A-Za-z0-9_-]{10,64}$/.test(token)) throw AppError.notFound("note");
  const snapshot = await notes.where("shareToken", "==", token).limit(1).get();
  const doc = snapshot.docs[0];
  if (!doc) throw AppError.notFound("note");
  return { id: doc.id, ...doc.data() } as any;
}

function denied(viewer: Viewer): AppError {
  return viewer
    ? new AppError(403, "NO_ACCESS", "You don't have access to this note. Ask its owner to share it with your email address.")
    : new AppError(403, "SIGN_IN_REQUIRED", "Sign in to open this note. It is shared only with specific people.");
}

// Opening a shared link. Visitors without an account see the note only if the link is open to anyone.
export async function openSharedNote(token: string, viewer: Viewer) {
  const note = await noteByToken(token);
  const role = roleFor(note, viewer);
  if (!role) throw denied(viewer);

  const [owner, attachments] = await Promise.all([users.doc(note.userId).get(), listAttachmentsForNote(note.id)]);
  const ownerData = owner.data();
  // The owner's address is shown only to people the note was shared with by name, never on an open link.
  const listed = role !== "owner" && (note.sharedEmails ?? []).includes(viewer?.email?.toLowerCase());
  return {
    role,
    signedIn: Boolean(viewer),
    owner: { name: ownerData?.name ?? null, email: listed ? (ownerData?.email ?? null) : null },
    note: {
      id: note.id,
      title: note.title,
      date: note.date,
      contentMarkdown: note.contentMarkdown ?? "",
      updatedAt: note.updatedAt?.toDate?.().toISOString() ?? null,
      // Only the pictures placed in the text; the owner's original source files stay private.
      attachments: role === "owner" ? attachments : attachments.filter((a: any) => a.purpose === "figure"),
    },
  };
}

async function editableByToken(token: string, viewer: AuthPayload) {
  const note = await noteByToken(token);
  const role = roleFor(note, viewer);
  if (role !== "owner" && role !== "editor") {
    throw new AppError(403, "VIEW_ONLY", "You can view this note but not edit it. Ask its owner to make you an editor.");
  }
  return note;
}

export async function updateSharedNote(
  viewer: AuthPayload,
  token: string,
  input: UpdateSharedNoteInput,
  options: { lean?: boolean; prune?: boolean }
) {
  const note = await editableByToken(token, viewer);
  const result = await updateNote(note.userId, note.id, input, options);
  if (options.lean) return result;
  return { ...result, attachments: (result as any).attachments?.filter((a: any) => a.purpose === "figure") ?? [] };
}

// A picture an editor places in the note's text. It belongs to the note, so it is stored with the owner's files.
export async function addSharedFigure(viewer: AuthPayload, token: string, file: Express.Multer.File) {
  const note = await editableByToken(token, viewer);
  if (!file.mimetype.startsWith("image/")) {
    throw AppError.badRequest("Only pictures can be placed in a note", "UNSUPPORTED_FILE_TYPE");
  }
  return addAttachment(note.userId, note.id, file, "figure");
}

// Notes other people shared with this account by email.
export async function listSharedWithMe(viewer: AuthPayload) {
  const snapshot = await notes
    .where("sharedEmails", "array-contains", viewer.email.toLowerCase())
    .select("userId", "title", "date", "updatedAt", "shareToken", "sharedWith")
    .get();
  const docs = snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }) as any).filter((n) => n.userId !== viewer.userId);
  const ownerIds = [...new Set(docs.map((n) => n.userId as string))];
  const owners = new Map<string, { name: string | null; email: string | null }>();
  await Promise.all(
    ownerIds.map(async (id) => {
      const data = (await users.doc(id).get()).data();
      owners.set(id, { name: data?.name ?? null, email: data?.email ?? null });
    })
  );
  return docs
    .map((n) => ({
      id: n.id,
      token: n.shareToken as string,
      title: n.title as string,
      date: n.date as string,
      updatedAt: n.updatedAt?.toDate?.().toISOString() ?? null,
      role: roleFor(n, viewer) as ShareRole,
      owner: owners.get(n.userId) ?? { name: null, email: null },
    }))
    .sort((a, b) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? ""));
}

// A note this account may read: its own, one shared with its email, or one open to anyone with the
// link. Used by the study assistant, so signed-in people a note is shared with can study it too.
export async function getReadableNote(viewer: AuthPayload, noteId: string) {
  const doc = await notes.doc(noteId).get();
  const note = doc.exists ? ({ id: doc.id, ...doc.data() } as any) : null;
  if (!note || !roleFor(note, viewer)) throw AppError.notFound("note");
  return note;
}
