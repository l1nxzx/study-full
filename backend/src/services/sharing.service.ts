import { randomBytes } from "crypto";
import { db } from "../config/firebase";
import { AppError } from "../utils/AppError";
import type { AuthPayload } from "../types";
import type { ShareRole, UpdateSharedNoteInput, UpdateSharingInput } from "../models/sharing.model";
import { getNoteRaw, setNoteSharing, updateNote } from "./notes.service";
import { addAttachment, listAttachmentsForNote } from "./attachments.service";
import { keepVersion } from "./noteVersions.service";
import { activeClassIds } from "./classGroups.service";
import { getConfig as getClassQuestions, groupKey, groupLabel, groupsOf } from "./classQuestions.service";
import { chooseSubject, placeSharedNotes } from "./sharedSubjects.service";
import { invalidateStatsAnswers } from "../utils/statsCache";
import { isHiddenOwner, refreshHiddenOwners } from "../utils/hiddenOwners";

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
//   linkVersion   "live" (default): the link shows the note as it is now; "published": viewers see
//                 the version the owner last published, until they publish again
//   published     { version, publishedAt, sourceUpdatedMs } of that version (its count goes up by one
//                 each time); the text itself is in noteSnapshots/<noteId>
// Editors always work on the live note, and the owner always sees it.
//   allowCopy     false: viewers can't select, copy or print the text (default true)
//   blockedEmails people who may never open the note (not even with an open link) or be added
//
// Signed-in people can add a shared note to their own list (savedNotes/<userId>_<noteId>). That is a
// bookmark, not a copy: opening it goes through the same access check, so it stops working the
// moment the owner withdraws access, and the list then says so.

const notes = db.collection("notes");
const users = db.collection("users");
const snapshots = db.collection("noteSnapshots");
const saved = db.collection("savedNotes");
const groupsCollection = db.collection("classGroups");

function savedId(userId: string, noteId: string) {
  return `${userId}_${noteId}`;
}

type LinkVersion = "live" | "published";
interface PublishedMeta {
  version: number;
  publishedAt: string;
  /** The note's updatedAt (ms) when this version was taken: later edits are unpublished changes. */
  sourceUpdatedMs: number;
}

export type AccessRole = "owner" | ShareRole;
// `classIds`: the classes the person is in (not suspended), and `groups`: the groups they're in in
// each ("questionId:answerId", classQuestions.service.ts); loaded by `withClasses` where access is decided.
type Viewer = (Pick<AuthPayload, "userId" | "email"> & { classIds?: string[]; groups?: Map<string, Set<string>> }) | undefined;

interface SharedClass {
  classId: string;
  role: ShareRole;
  /** Only this group of the class (an answer to one of its questions); absent: the whole class. */
  group?: { questionId: string; answerId: string } | null;
  /** When it was shared with this class or group (for "new since your last visit"). */
  sharedAt?: string;
}

async function withClasses<T extends Pick<AuthPayload, "userId" | "email"> | undefined>(
  viewer: T
): Promise<T & { classIds?: string[]; groups?: Map<string, Set<string>> }> {
  if (!viewer) return viewer as T & { classIds?: string[] };
  const [classIds, groups] = await Promise.all([activeClassIds(viewer.userId), groupsOf(viewer.userId)]);
  return { ...viewer, classIds, groups };
}

/** Whether a class (or group of a class) the note is shared with includes this person. */
function reaches(c: SharedClass, viewer: Viewer): boolean {
  if (!viewer?.classIds?.includes(c.classId)) return false;
  return !c.group || Boolean(viewer.groups?.get(c.classId)?.has(groupKey(c.group.questionId, c.group.answerId)));
}

interface SharedPerson {
  email: string;
  role: ShareRole;
}

function newToken() {
  return randomBytes(16).toString("base64url");
}

function roleFor(note: any, viewer: Viewer): AccessRole | null {
  if (viewer && note.userId === viewer.userId) return "owner";
  // The owner's account is suspended or waiting to be deleted: nobody else can open it for now.
  if (isHiddenOwner(note.userId)) return null;
  const email = viewer?.email?.toLowerCase();
  if (email && ((note.blockedEmails ?? []) as string[]).includes(email)) return null;
  const person = email ? (note.sharedWith as SharedPerson[] | undefined)?.find((p) => p.email === email) : undefined;
  // A class (or a group of one) the note is shared with and the person is in; an editor role wins over a viewer one.
  const classRoles = ((note.sharedClasses ?? []) as SharedClass[]).filter((c) => reaches(c, viewer)).map((c) => c.role);
  if (person?.role === "editor" || classRoles.includes("editor")) return "editor";
  if (person || classRoles.length) return "viewer";
  if (note.linkAccess === "anyone") return "viewer";
  return null;
}

function updatedMs(note: any): number {
  return note.updatedAt?.toMillis?.() ?? 0;
}

// Viewers of a note in "published" mode see the published version; everyone else the live note.
function showsPublished(note: any, role: AccessRole): boolean {
  return role === "viewer" && note.linkVersion === "published" && Boolean(note.published);
}

// Only what the owner entered: whether an address has an account is never revealed.
async function sharingView(note: any) {
  const classes = (note.sharedClasses ?? []) as SharedClass[];
  const classDocs = classes.length ? await db.getAll(...classes.map((c) => groupsCollection.doc(c.classId))) : [];
  const classNames = new Map(classDocs.filter((d) => d.exists).map((d) => [d.id, d.data()!.name as string]));
  const published = note.published as PublishedMeta | undefined;
  return {
    token: (note.shareToken as string | undefined) ?? null,
    linkAccess: (note.linkAccess as "restricted" | "anyone" | undefined) ?? "restricted",
    linkVersion: ((note.linkVersion as LinkVersion | undefined) ?? "live") as LinkVersion,
    allowCopy: note.allowCopy !== false,
    // Whether people it's shared with see it under their subject with the same code.
    shareSubject: note.shareSubject !== false,
    blocked: ((note.blockedEmails ?? []) as string[]).slice(),
    people: ((note.sharedWith ?? []) as SharedPerson[]).map(({ email, role }) => ({ email, role })),
    // Classes (or groups of them) it is shared with: everyone in it, as long as they are in it.
    classes: await Promise.all(
      classes
        .filter((c) => classNames.has(c.classId))
        .map(async (c) => ({
          classId: c.classId,
          role: c.role,
          group: c.group ?? null,
          name: classNames.get(c.classId)!,
          groupName: c.group ? await groupLabel(c.classId, c.group.questionId, c.group.answerId) : null,
        }))
    ),
    published: published
      ? { version: published.version, publishedAt: published.publishedAt, hasChanges: updatedMs(note) > published.sourceUpdatedMs }
      : null,
  };
}

// Takes a copy of the note as it is now as the next published version.
async function writeSnapshot(note: any): Promise<PublishedMeta> {
  const meta: PublishedMeta = {
    version: ((note.published as PublishedMeta | undefined)?.version ?? 0) + 1,
    publishedAt: new Date().toISOString(),
    sourceUpdatedMs: updatedMs(note),
  };
  await snapshots.doc(note.id).set({
    userId: note.userId,
    noteId: note.id,
    version: meta.version,
    publishedAt: meta.publishedAt,
    title: note.title,
    date: note.date,
    contentMarkdown: note.contentMarkdown ?? "",
  });
  return meta;
}

// The text viewers see: the published version where the link shows one, otherwise the live note.
async function viewedText(note: any, role: AccessRole): Promise<{ title: string; date: string; contentMarkdown: string }> {
  if (showsPublished(note, role)) {
    const snap = (await snapshots.doc(note.id).get()).data();
    if (snap) return { title: snap.title, date: snap.date, contentMarkdown: snap.contentMarkdown ?? "" };
  }
  return { title: note.title, date: note.date, contentMarkdown: note.contentMarkdown ?? "" };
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
  const blocked = [...new Set((input.blocked ?? note.blockedEmails ?? []) as string[])].filter((e) => e !== ownerEmail);
  const clash = people.find((p) => blocked.includes(p.email));
  if (clash) throw AppError.badRequest(`${clash.email} is blocked from this note. Unblock them first.`, "EMAIL_BLOCKED");
  // Classes: only ones the owner is in. Omitted: unchanged.
  let sharedClasses = (note.sharedClasses ?? []) as SharedClass[];
  if (input.classes) {
    const mine = await activeClassIds(owner.userId);
    // One entry per class or group of a class (the last role given wins).
    const byKey = new Map<string, SharedClass>();
    const keyOf = (c: { classId: string; group?: { questionId: string; answerId: string } | null }) =>
      c.group ? `${c.classId}:${groupKey(c.group.questionId, c.group.answerId)}` : c.classId;
    const since = new Map(((note.sharedClasses ?? []) as SharedClass[]).map((c) => [keyOf(c), c.sharedAt]));
    const now = new Date().toISOString();
    for (const c of input.classes) {
      if (!mine.includes(c.classId)) throw AppError.badRequest("You can only share with a class you're in.", "NOT_IN_CLASS");
      if (c.group) {
        const q = (await getClassQuestions(c.classId)).questions.find((x) => x.id === c.group!.questionId);
        if (!q || !q.answers.some((a) => a.id === c.group!.answerId)) throw AppError.badRequest("This group isn't in the class anymore.", "NO_GROUP");
      }
      const key = keyOf(c);
      byKey.set(key, { classId: c.classId, role: c.role, group: c.group ?? null, sharedAt: since.get(key) ?? now });
    }
    sharedClasses = [...byKey.values()];
  }
  const linkVersion: LinkVersion = input.linkVersion ?? note.linkVersion ?? "live";
  const fields: Record<string, unknown> = {
    shareToken: note.shareToken ?? newToken(),
    linkAccess: input.linkAccess,
    linkVersion,
    allowCopy: input.allowCopy ?? note.allowCopy !== false,
    shareSubject: input.shareSubject ?? note.shareSubject !== false,
    sharedWith: people,
    sharedEmails: people.map((p) => p.email),
    blockedEmails: blocked,
    sharedClasses,
    sharedClassIds: [...new Set(sharedClasses.map((c) => c.classId))],
  };
  // Shared for the first time: the note as it is now is kept for good, whatever editors do later.
  if (!note.shareToken) await keepVersion(note, "before-sharing");
  // Switching to a published version for the first time publishes version 1.
  if (linkVersion === "published" && !note.published) fields.published = await writeSnapshot(note);
  await setNoteSharing(owner.userId, noteId, fields);
  return sharingView({ ...note, ...fields });
}

// Blocks someone at once: they lose any access (also through an open link) and can't be added again
// until unblocked. Their earlier changes stay; the version history can undo them.
export async function blockPerson(owner: AuthPayload, noteId: string, email: string) {
  const note = await getNoteRaw(owner.userId, noteId);
  if (email === owner.email.toLowerCase()) throw AppError.badRequest("You can't block yourself.", "OWN_EMAIL");
  const people = ((note.sharedWith ?? []) as SharedPerson[]).filter((p) => p.email !== email);
  const fields = {
    sharedWith: people,
    sharedEmails: people.map((p) => p.email),
    blockedEmails: [...new Set([...((note.blockedEmails ?? []) as string[]), email])],
  };
  await setNoteSharing(owner.userId, noteId, fields);
  return sharingView({ ...note, ...fields });
}

// Publishes the note as it is now as the link's next version (and makes the link show it).
export async function publishVersion(owner: AuthPayload, noteId: string) {
  const note = await getNoteRaw(owner.userId, noteId);
  if (!note.shareToken) await keepVersion(note, "before-sharing");
  const fields = { shareToken: note.shareToken ?? newToken(), linkVersion: "published", published: await writeSnapshot(note) };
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
  viewer = await withClasses(viewer);
  const note = await noteByToken(token);
  const role = roleFor(note, viewer);
  if (!role) throw denied(viewer);

  const [owner, attachments, text, savedDoc] = await Promise.all([
    users.doc(note.userId).get(),
    listAttachmentsForNote(note.id),
    viewedText(note, role),
    viewer && role !== "owner" ? saved.doc(savedId(viewer.userId, note.id)).get() : null,
  ]);
  const published = note.linkVersion === "published" ? (note.published as PublishedMeta | undefined) : undefined;
  const ownerData = owner.data();
  // Reaching you through a class (or a group of one): which, and the subject it goes under for you
  // (a class share always carries its subject; otherwise only when the owner shares it).
  const via = role !== "owner" ? ((note.sharedClasses ?? []) as SharedClass[]).find((c) => reaches(c, viewer)) : undefined;
  const viaClassDoc = via ? await groupsCollection.doc(via.classId).get() : null;
  const placement =
    viewer && role !== "owner"
      ? (await placeSharedNotes(viewer.userId, [{ id: note.id, userId: note.userId, subjectId: note.subjectId ?? null, shareSubject: Boolean(via) || note.shareSubject !== false }])).get(note.id)
      : undefined;
  // The owner's address is shown only to people the note was shared with by name, never on an open link.
  const listed = role !== "owner" && (note.sharedEmails ?? []).includes(viewer?.email?.toLowerCase());
  return {
    role,
    signedIn: Boolean(viewer),
    owner: { name: ownerData?.name ?? null, email: listed ? (ownerData?.email ?? null) : null },
    // Viewers may select, copy and print the text (editors and the owner always may).
    allowCopy: role !== "viewer" || note.allowCopy !== false,
    // In this account's own notes list.
    saved: Boolean(savedDoc?.exists),
    viaClass: via && viaClassDoc?.exists
      ? { classId: via.classId, name: viaClassDoc.data()!.name as string, groupName: via.group ? await groupLabel(via.classId, via.group.questionId, via.group.answerId) : null }
      : null,
    // Your subject it goes under, if any.
    subjectId: placement?.subjectId ?? null,
    // "published": this is the version the owner published; "live": the note as it is now.
    showing: showsPublished(note, role) ? ("published" as const) : ("live" as const),
    // The published version, when the link shows one (editors are told viewers see it).
    published: published ? { version: published.version, publishedAt: published.publishedAt } : null,
    note: {
      id: note.id,
      ...text,
      // A published version doesn't reveal when the live note last changed.
      updatedAt: showsPublished(note, role) ? null : (note.updatedAt?.toDate?.().toISOString() ?? null),
      // Only the pictures placed in the text; the owner's original source files stay private.
      attachments: role === "owner" ? attachments : attachments.filter((a: any) => a.purpose === "figure"),
    },
  };
}

async function editableByToken(token: string, viewer: AuthPayload) {
  viewer = await withClasses(viewer);
  const note = await noteByToken(token);
  const role = roleFor(note, viewer);
  if (!role) throw denied(viewer);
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
  const result = await updateNote(note.userId, note.id, input, { ...options, by: { userId: viewer.userId, email: viewer.email } });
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
    .select("userId", "title", "date", "updatedAt", "shareToken", "sharedWith", "subjectId", "shareSubject")
    .get();
  const docs = snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }) as any).filter((n) => n.userId !== viewer.userId && !isHiddenOwner(n.userId));
  const placed = await placeSharedNotes(viewer.userId, docs);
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
      subjectId: placed.get(n.id)?.subjectId ?? null,
      subjectChosen: placed.get(n.id)?.chosen ?? false,
    }))
    .sort((a, b) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? ""));
}

// Adds a shared note to this account's notes list (only while it can open it).
export async function saveSharedNote(viewer: AuthPayload, token: string) {
  viewer = await withClasses(viewer);
  const note = await noteByToken(token);
  const role = roleFor(note, viewer);
  if (!role) throw denied(viewer);
  if (role === "owner") throw AppError.badRequest("This is your own note; it is already in your notes.", "OWN_NOTE");
  const text = await viewedText(note, role);
  await saved.doc(savedId(viewer.userId, note.id)).set({
    userId: viewer.userId,
    noteId: note.id,
    token,
    title: text.title,
    addedAt: new Date().toISOString(),
  });
  invalidateStatsAnswers(viewer.userId); // statistics list it by name now
}

// Removes it from the list. Works whether or not the note can still be opened.
export async function unsaveSharedNote(viewer: AuthPayload, noteId: string) {
  await saved.doc(savedId(viewer.userId, noteId)).delete();
  invalidateStatsAnswers(viewer.userId);
}

// The shared notes this account added to its list, each with whether it can still be opened. Only
// what the link allows is returned: the title of a note no longer accessible is the one it had when
// it was added.
export async function listSavedSharedNotes(viewer: AuthPayload) {
  viewer = await withClasses(viewer);
  const refs = (await saved.where("userId", "==", viewer.userId).get()).docs.map((d) => d.data());
  if (refs.length === 0) return [];
  const noteDocs = await db.getAll(...refs.map((r) => notes.doc(r.noteId)));
  const byId = new Map(noteDocs.filter((d) => d.exists).map((d) => [d.id, { id: d.id, ...d.data() } as any]));
  const ownerIds = [...new Set([...byId.values()].map((n) => n.userId as string))];
  const ownerDocs = ownerIds.length ? await db.getAll(...ownerIds.map((id) => users.doc(id))) : [];
  const owners = new Map(ownerDocs.map((d) => [d.id, (d.data()?.name as string | undefined) ?? null]));
  // A note that also reaches you through a class always carries its subject.
  const placed = await placeSharedNotes(
    viewer.userId,
    [...byId.values()]
      .filter((n) => n.userId !== viewer.userId)
      .map((n) => ({ ...n, shareSubject: ((n.sharedClasses ?? []) as SharedClass[]).some((c) => reaches(c, viewer)) || n.shareSubject !== false }))
  );

  return Promise.all(
    refs.map(async (ref) => {
      const note = byId.get(ref.noteId);
      const role = note ? roleFor(note, viewer) : null;
      const base = { noteId: ref.noteId as string, token: ref.token as string, addedAt: ref.addedAt as string };
      if (!note || !role || role === "owner") {
        return { ...base, access: "lost" as const, title: ref.title as string, date: null, role: null, ownerName: null, subjectId: null, subjectChosen: false };
      }
      const text = await viewedText(note, role);
      return {
        ...base,
        access: "ok" as const,
        title: text.title,
        date: text.date,
        role: role as ShareRole,
        ownerName: owners.get(note.userId) ?? null,
        subjectId: placed.get(note.id)?.subjectId ?? null,
        subjectChosen: placed.get(note.id)?.chosen ?? false,
      };
    })
  );
}

// A note this account may read: its own, one shared with its email, or one open to anyone with the
// link. Used by the study assistant, so signed-in people a note is shared with can study it too.
export async function getReadableNote(viewer: AuthPayload, noteId: string) {
  viewer = await withClasses(viewer);
  await refreshHiddenOwners();
  const doc = await notes.doc(noteId).get();
  const note = doc.exists ? ({ id: doc.id, ...doc.data() } as any) : null;
  const role = note ? roleFor(note, viewer) : null;
  if (!note || !role) throw AppError.notFound("note");
  // A viewer studies what they can read: the published version where the link shows one.
  return showsPublished(note, role) ? { ...note, ...(await viewedText(note, role)) } : note;
}

// Shared notes this account studied that it can still open (whether or not it added them to its
// list), with the title it sees and the link's token: statistics name and link them. A note it
// can no longer open is left out, so its title isn't shown after access was withdrawn.
export async function readableSharedNotes(userId: string, noteIds: string[]) {
  const found = new Map<string, { title: string; sharedToken: string }>();
  if (noteIds.length === 0) return found;
  const email = (await users.doc(userId).get()).data()?.email as string | undefined;
  if (!email) return found;
  const viewer = await withClasses({ userId, email });
  const docs = await db.getAll(...noteIds.map((id) => notes.doc(id)));
  await Promise.all(
    docs.map(async (doc) => {
      if (!doc.exists) return;
      const note = { id: doc.id, ...doc.data() } as any;
      const role = roleFor(note, viewer);
      if (!role || role === "owner" || !note.shareToken) return;
      found.set(doc.id, { title: (await viewedText(note, role)).title, sharedToken: note.shareToken });
    })
  );
  return found;
}

// The notes shared with a class, for its members. Nothing of anyone's own notes beyond these.
export async function listClassNotes(user: AuthPayload, classId: string) {
  const viewer = await withClasses(user);
  if (!viewer.classIds?.includes(classId)) throw AppError.notFound("class");
  const snapshot = await notes
    .where("sharedClassIds", "array-contains", classId)
    .select("userId", "title", "date", "updatedAt", "shareToken", "subjectId", "sharedClasses", "sharedWith", "blockedEmails", "linkAccess", "linkVersion", "published")
    .get();
  const docs = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }) as any);
  const ownerIds = [...new Set(docs.map((n) => n.userId as string))];
  const ownerDocs = ownerIds.length ? await db.getAll(...ownerIds.map((id) => users.doc(id))) : [];
  // Classmates see each other's names, not their addresses.
  const owners = new Map(ownerDocs.map((d) => [d.id, { name: (d.data()?.name as string | undefined) ?? null, email: null as string | null }]));
  const rows = await Promise.all(
    docs.map(async (n) => {
      const role = roleFor(n, viewer);
      if (!role) return null; // blocked
      // Shared with this class only for a group you're not in: not yours to see here.
      const entries = ((n.sharedClasses ?? []) as SharedClass[]).filter((c) => c.classId === classId);
      if (role !== "owner" && !entries.some((c) => reaches(c, viewer))) return null;
      const groupEntry = entries.find((c) => c.group && (role === "owner" || reaches(c, viewer)));
      const reached = entries.filter((c) => role === "owner" || reaches(c, viewer));
      return {
        authorId: n.userId as string,
        authorSubjectId: (n.subjectId as string | null | undefined) ?? null,
        // The earliest it reached you in this class (for "new since your last visit").
        sharedAt: reached.map((c) => c.sharedAt).filter((x): x is string => !!x).sort()[0] ?? null,
        // Shared with a group of the class rather than all of it: its name.
        group: groupEntry?.group ? await groupLabel(classId, groupEntry.group.questionId, groupEntry.group.answerId) : null,
        id: n.id as string,
        token: n.shareToken as string,
        title: showsPublished(n, role) ? (await viewedText({ ...n, contentMarkdown: "" }, role)).title : (n.title as string),
        date: n.date as string,
        updatedAt: n.updatedAt?.toDate?.().toISOString() ?? null,
        role,
        mine: role === "owner",
        owner: owners.get(n.userId) ?? { name: null, email: null },
      };
    })
  );
  return rows.filter((r) => r !== null).sort((a, b) => (b!.updatedAt ?? "").localeCompare(a!.updatedAt ?? ""));
}

/**
 * Notes shared with a class (or a group of one) you're in, other people's: for listing them with
 * your own notes, under your subject with the same code (classFeed.service.ts).
 */
export async function classNotesForMe(user: AuthPayload) {
  const viewer = await withClasses(user);
  const classIds = viewer.classIds ?? [];
  const found = new Map<string, any>();
  // array-contains-any takes at most 30 values.
  for (let i = 0; i < classIds.length; i += 30) {
    const snap = await notes
      .where("sharedClassIds", "array-contains-any", classIds.slice(i, i + 30))
      .select("userId", "title", "date", "updatedAt", "shareToken", "subjectId", "shareSubject", "sharedClasses", "sharedWith", "blockedEmails", "linkAccess", "linkVersion", "published")
      .get();
    snap.docs.forEach((d) => found.set(d.id, { id: d.id, ...d.data() }));
  }
  const docs = [...found.values()].filter((n) => n.userId !== viewer.userId);
  const ownerIds = [...new Set(docs.map((n) => n.userId as string))];
  const ownerDocs = ownerIds.length ? await db.getAll(...ownerIds.map((id) => users.doc(id))) : [];
  // Classmates see each other's names, not their addresses.
  const owners = new Map(ownerDocs.map((d) => [d.id, { name: (d.data()?.name as string | undefined) ?? null, email: null as string | null }]));
  const rows = await Promise.all(
    docs.map(async (n) => {
      const via = ((n.sharedClasses ?? []) as SharedClass[]).find((c) => reaches(c, viewer));
      const role = roleFor(n, viewer);
      if (!via || !role || role === "owner") return null;
      return {
        id: n.id as string,
        token: n.shareToken as string,
        title: showsPublished(n, role) ? (await viewedText({ ...n, contentMarkdown: "" }, role)).title : (n.title as string),
        date: n.date as string,
        updatedAt: n.updatedAt?.toDate?.().toISOString() ?? null,
        role: role as ShareRole,
        owner: owners.get(n.userId) ?? { name: null, email: null },
        classId: via.classId,
        groupName: via.group ? await groupLabel(via.classId, via.group.questionId, via.group.answerId) : null,
        authorId: n.userId as string,
        authorSubjectId: (n.subjectId as string | null | undefined) ?? null,
        shareSubject: n.shareSubject !== false,
      };
    })
  );
  return rows.filter((r): r is NonNullable<typeof r> => r !== null);
}

/** Your choice of subject for a note shared with you: one of yours, none (null), or automatic (undefined). */
export async function chooseSharedNoteSubject(user: AuthPayload, noteId: string, subjectId: string | null | undefined) {
  await getReadableNote(user, noteId);
  await chooseSubject(user.userId, noteId, subjectId);
}

/**
 * Where each of these notes opens for this person: their own (`own`), through its share link
 * (`token`), or nowhere (`none`: they may take a class test without being able to open its notes).
 */
export async function noteAccessFor(userId: string, noteIds: string[]) {
  const out = new Map<string, { kind: "own" | "shared" | "none"; token: string | null }>();
  if (!noteIds.length) return out;
  const email = (await users.doc(userId).get()).data()?.email as string | undefined;
  const viewer = await withClasses({ userId, email: email ?? "" });
  const docs = await db.getAll(...noteIds.map((id) => notes.doc(id)));
  for (const doc of docs) {
    const note = doc.exists ? ({ id: doc.id, ...doc.data() } as any) : null;
    const role = note ? roleFor(note, viewer) : null;
    if (role === "owner") out.set(doc.id, { kind: "own", token: null });
    else if (role && note.shareToken) out.set(doc.id, { kind: "shared", token: note.shareToken as string });
    else out.set(doc.id, { kind: "none", token: null });
  }
  return out;
}
