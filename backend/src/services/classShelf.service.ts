import { randomBytes } from "crypto";
import { db } from "../config/firebase";
import { AppError } from "../utils/AppError";
import type { AuthPayload } from "../types";
import { requireAdmin, requireMember } from "./classGroups.service";
import { listClassNotes } from "./sharing.service";
import { listClassTests } from "./tests.service";

// A class's page: its subjects, each with the notes and tests shared with the class (or your
// groups in it). The admin keeps the list of subjects, each with its EduPage code ("MAT"). A
// shared note goes under the class subject whose code (or name) matches its author's subject; a
// test the same way (its author's subject is set when all its notes are in one). Anything else is
// under "Other", where the admin sees which subjects people shared from and can add them. The
// author or the admin can move one item to another subject (or Other).
//
// Documents:
//   classGroups/<classId>                   + subjects: { id, code, name }[]  (in order)
//   classPlacements/<classId>_<kind>_<id>   { classId, kind, itemId, subjectId | "other", by, at }
//   classMembers/<classId>_<userId>         + seenAt (the last time they opened the class)

const placements = db.collection("classPlacements");
const members = db.collection("classMembers");
const subjects = db.collection("subjects");

export interface ClassSubject {
  id: string;
  code: string;
  name: string;
}

function norm(value: string | null | undefined) {
  return (value ?? "").trim().toLowerCase();
}

function newId() {
  return randomBytes(6).toString("hex");
}

export async function getShelf(user: AuthPayload, classId: string) {
  const { cls, me } = await requireMember(classId, user.userId);
  const isAdmin = me.role === "admin";
  const list = ((cls.data()!.subjects ?? []) as ClassSubject[]).slice();
  const [notes, tests, memberDoc] = await Promise.all([listClassNotes(user, classId), listClassTests(user, classId), members.doc(`${classId}_${user.userId}`).get()]);

  // The authors' subjects, read by id (only their code and name are used, and only when the
  // subject is the author's own).
  const authorSubjectIds = [
    ...new Set([...notes.map((n) => n.authorSubjectId), ...tests.map((t) => t.subjectId as string | null)].filter((x): x is string => !!x)),
  ];
  const subjectDocs = authorSubjectIds.length ? await db.getAll(...authorSubjectIds.map((id) => subjects.doc(id))) : [];
  const authorSubject = new Map(subjectDocs.filter((d) => d.exists).map((d) => [d.id, d.data() as { userId: string; code?: string | null; name: string }]));
  const placementDocs = [...notes.map((n) => `${classId}_note_${n.id}`), ...tests.map((t) => `${classId}_test_${t.id}`)];
  const placed = placementDocs.length ? await db.getAll(...placementDocs.map((id) => placements.doc(id))) : [];
  const chosen = new Map(placed.filter((d) => d.exists).map((d) => [`${d.data()!.kind}_${d.data()!.itemId}`, d.data()!.subjectId as string]));

  const byCode = new Map(list.map((s) => [norm(s.code), s.id]));
  const byName = new Map(list.map((s) => [norm(s.name), s.id]));
  const ids = new Set(list.map((s) => s.id));
  // Which class subject an item goes under, and the author's subject when none matches.
  function place(kind: "note" | "test", id: string, authorId: string, authorSubjectId: string | null) {
    const pick = chosen.get(`${kind}_${id}`);
    if (pick) return { subjectId: pick !== "other" && ids.has(pick) ? pick : null, moved: true, from: null };
    const s = authorSubjectId ? authorSubject.get(authorSubjectId) : undefined;
    if (!s || s.userId !== authorId) return { subjectId: null, moved: false, from: null };
    const found = byCode.get(norm(s.code || s.name)) ?? byName.get(norm(s.name)) ?? null;
    return { subjectId: found, moved: false, from: found ? null : { code: (s.code || s.name).trim(), name: s.name } };
  }

  const seenAt = (memberDoc.data()?.seenAt as string | undefined) ?? null;
  const isNew = (sharedAt: string | null, mine: boolean) => !mine && Boolean(sharedAt && (!seenAt || sharedAt > seenAt));
  const canMove = (authorId: string) => isAdmin || authorId === user.userId;

  // For the admin: subjects people shared from that aren't class subjects yet (under Other).
  const unmatched = new Map<string, { code: string; name: string; count: number }>();
  const outNotes = notes.map(({ authorSubjectId, ...n }) => {
    const p = place("note", n.id, n.authorId, authorSubjectId);
    if (p.from && isAdmin) {
      const k = norm(p.from.code);
      unmatched.set(k, { ...p.from, count: (unmatched.get(k)?.count ?? 0) + 1 });
    }
    return { ...n, classSubjectId: p.subjectId, moved: p.moved, isNew: isNew(n.sharedAt, n.mine), canMove: canMove(n.authorId) };
  });
  const outTests = tests.map((t) => {
    const p = place("test", t.id, t.authorId, (t.subjectId as string | null) ?? null);
    if (p.from && isAdmin) {
      const k = norm(p.from.code);
      unmatched.set(k, { ...p.from, count: (unmatched.get(k)?.count ?? 0) + 1 });
    }
    return { ...t, classSubjectId: p.subjectId, moved: p.moved, isNew: isNew(t.sharedAt, t.mine), canMove: canMove(t.authorId) };
  });

  return {
    subjects: list,
    notes: outNotes,
    tests: outTests,
    seenAt,
    unmatched: isAdmin ? [...unmatched.values()].sort((a, b) => b.count - a.count) : [],
  };
}

/** The admin's list of class subjects, in order. Ids are kept for subjects that stay. */
export async function setSubjects(user: AuthPayload, classId: string, input: { id?: string | null; code: string; name: string }[]) {
  const { cls } = await requireAdmin(classId, user.userId);
  const seen = new Set<string>();
  const out: ClassSubject[] = [];
  for (const s of input) {
    const code = s.code.trim();
    const name = s.name.trim() || code;
    if (!code) throw AppError.badRequest("Every subject needs a code.", "BAD_SUBJECTS");
    if (seen.has(norm(code))) throw AppError.badRequest("Two subjects have the same code.", "BAD_SUBJECTS");
    seen.add(norm(code));
    out.push({ id: s.id || newId(), code, name });
  }
  await cls.ref.update({ subjects: out });
  return getShelf(user, classId);
}

/** Moves a note or test to another class subject, to Other, or back to where it would go ("auto"). */
export async function placeItem(user: AuthPayload, classId: string, input: { kind: "note" | "test"; itemId: string; subjectId: string }) {
  const { cls, me } = await requireMember(classId, user.userId);
  const shelf = await getShelf(user, classId);
  const item = input.kind === "note" ? shelf.notes.find((n) => n.id === input.itemId) : shelf.tests.find((t) => t.id === input.itemId);
  if (!item) throw AppError.notFound(input.kind === "note" ? "note" : "test");
  if (me.role !== "admin" && item.authorId !== user.userId) throw AppError.forbidden("Only its author or the class admin can move it.");
  const ref = placements.doc(`${classId}_${input.kind}_${input.itemId}`);
  if (input.subjectId === "auto") await ref.delete();
  else {
    const ids = new Set(((cls.data()!.subjects ?? []) as ClassSubject[]).map((s) => s.id));
    if (input.subjectId !== "other" && !ids.has(input.subjectId)) throw AppError.notFound("subject");
    await ref.set({ classId, kind: input.kind, itemId: input.itemId, subjectId: input.subjectId, by: user.userId, at: new Date().toISOString() });
  }
  return getShelf(user, classId);
}

/** You opened the class: what was shared before now is no longer new. */
export async function markSeen(user: AuthPayload, classId: string) {
  await requireMember(classId, user.userId);
  await members.doc(`${classId}_${user.userId}`).update({ seenAt: new Date().toISOString() });
}
