import { format, parseISO } from "date-fns";
import { ArrowDown, ArrowUp, ChevronRight, FolderInput, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import * as api from "@/api/classGroups";
import type { ClassShelf, ShelfNote, ShelfTest } from "@/api/classGroups";
import { getErrorMessage } from "@/api/client";
import { Section } from "@/components/layout/PageHeader";
import { EmptyState, InlineError } from "@/components/shared/EmptyState";
import { SubjectSwatch } from "@/components/shared/SubjectSwatch";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useShelfAction } from "@/hooks/useClassGroups";
import { useOwnSubject } from "@/hooks/useOwnSubject";
import { useToast } from "@/hooks/useToast";
import { dateLocale, useT } from "@/i18n";
import { cn } from "@/lib/utils";

// The class page's shelf (backend services/classShelf.service.ts): the class's subjects, each
// with the notes and tests shared with the class or your groups, and Other for the rest. Each
// subject shows under your own name and colour for it when you have a subject with its code.

function NewDot({ label }: { label: string }) {
  return <span aria-label={label} title={label} className="inline-block size-1.5 shrink-0 rounded-full bg-accent" />;
}

/** The class's subjects, then Other (when it isn't empty). */
export function ShelfList({ shelf, onOpen, isAdmin, onEdit }: { shelf: ClassShelf; onOpen: (subjectId: string) => void; isAdmin: boolean; onEdit: () => void }) {
  const t = useT().account.classShelf;
  const own = useOwnSubject();
  const rows = [
    ...shelf.subjects.map((s) => ({ id: s.id, name: own(s)?.name ?? s.name, color: own(s)?.color ?? null, code: s.code })),
    { id: "other", name: t.other, color: null, code: "" },
  ];
  const items = (id: string) => {
    const match = (x: { classSubjectId: string | null }) => (id === "other" ? x.classSubjectId === null : x.classSubjectId === id);
    return { notes: shelf.notes.filter(match), tests: shelf.tests.filter(match) };
  };

  return (
    <Section
      title={t.subjects}
      action={
        isAdmin ? (
          <Button variant="ghost" size="sm" className="-mr-2.5" onClick={onEdit}>
            {t.editSubjects}
          </Button>
        ) : undefined
      }
    >
      {shelf.subjects.length === 0 && shelf.notes.length + shelf.tests.length === 0 ? (
        <EmptyState title={t.emptyTitle} description={isAdmin ? t.emptyAdmin : t.emptyMember} />
      ) : (
        <ul className="divide-y divide-rule">
          {rows.map((r) => {
            const { notes, tests } = items(r.id);
            if (r.id === "other" && notes.length + tests.length === 0) return null;
            const hasNew = [...notes, ...tests].some((x) => x.isNew);
            const newest = [...notes.map((n) => ({ title: n.title, at: n.updatedAt ?? n.date })), ...tests.map((x) => ({ title: x.title || t.testFallback, at: String(x.createdAt) }))].sort((a, b) =>
              b.at.localeCompare(a.at)
            )[0];
            return (
              <li key={r.id}>
                <button type="button" onClick={() => onOpen(r.id)} className="group flex w-full items-center gap-3 py-3 text-left transition-opacity active:opacity-60">
                  <SubjectSwatch color={r.id === "other" ? null : r.color} className={cn(r.id === "other" && "opacity-40")} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="truncate text-[0.9375rem] font-medium text-fg group-hover:text-accent">{r.name}</span>
                      {hasNew && <NewDot label={t.somethingNew} />}
                    </span>
                    <span className="mt-0.5 block truncate text-meta text-fg-muted">
                      {notes.length + tests.length === 0 ? t.nothingYet : `${t.counts(notes.length, tests.length)}${newest ? ` · ${newest.title}` : ""}`}
                    </span>
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-fg-faint" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Section>
  );
}

/** Move a note or test to another class subject (its author or the admin). */
function MoveMenu({ classId, shelf, kind, itemId }: { classId: string; shelf: ClassShelf; kind: "note" | "test"; itemId: string }) {
  const t = useT().account.classShelf;
  const { toast } = useToast();
  const own = useOwnSubject();
  const move = useShelfAction(classId, (subjectId: string) => api.placeItem(classId, { kind, itemId, subjectId }));
  const pick = (subjectId: string) =>
    move.mutate(subjectId, { onError: (err) => toast({ title: t.couldNotMove, description: getErrorMessage(err), variant: "destructive" }) });
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" className="mt-2 shrink-0 text-fg-faint" aria-label={t.moveTo} title={t.moveTo} disabled={move.isPending}>
          <FolderInput />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-80 w-60 overflow-y-auto">
        <DropdownMenuItem onSelect={() => pick("auto")}>{t.automatic}</DropdownMenuItem>
        <DropdownMenuSeparator />
        {shelf.subjects.map((s) => (
          <DropdownMenuItem key={s.id} onSelect={() => pick(s.id)}>
            <SubjectSwatch color={own(s)?.color ?? null} /> <span className="truncate">{own(s)?.name ?? s.name}</span>
          </DropdownMenuItem>
        ))}
        <DropdownMenuItem onSelect={() => pick("other")}>{t.other}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function NoteItem({ classId, shelf, note }: { classId: string; shelf: ClassShelf; note: ShelfNote }) {
  const c = useT().account.classPage;
  const t = useT().account.classShelf;
  return (
    <li className="flex items-start gap-1">
      <Link to={note.mine ? `/notes/${note.id}` : `/shared/${note.token}`} className="group flex min-w-0 flex-1 items-baseline justify-between gap-4 py-3 transition-opacity active:opacity-60">
        <span className="min-w-0">
          <span className="flex items-center gap-2">
            <span className="truncate font-serif text-[1.0625rem] font-medium text-fg group-hover:text-accent">{note.title}</span>
            {note.isNew && <NewDot label={t.isNew} />}
          </span>
          <span className="mt-0.5 block truncate text-meta text-fg-muted">
            {note.mine ? c.yours : (note.owner.name ?? note.owner.email ?? c.aClassmate)} · {format(parseISO(note.date), c.datePattern, { locale: dateLocale() })}
            {note.group && <span className="text-accent"> · {note.group}</span>}
          </span>
        </span>
      </Link>
      {note.canMove && <MoveMenu classId={classId} shelf={shelf} kind="note" itemId={note.id} />}
    </li>
  );
}

function TestItem({ classId, shelf, test }: { classId: string; shelf: ClassShelf; test: ShelfTest }) {
  const c = useT().account.classPage;
  const t = useT().account.classShelf;
  return (
    <li className="flex items-start gap-1">
      <Link to={test.openAttemptId ? `/tests/attempts/${test.openAttemptId}` : `/tests/${test.id}`} className="group flex min-w-0 flex-1 items-baseline justify-between gap-4 py-3 transition-opacity active:opacity-60">
        <span className="min-w-0">
          <span className="flex items-center gap-2">
            <span className="truncate text-[0.9375rem] font-medium text-fg group-hover:text-accent">{test.title || c.testFallback}</span>
            {test.isNew && <NewDot label={t.isNew} />}
          </span>
          <span className="mt-0.5 block truncate text-meta text-fg-muted">
            {c.testMeta(test.mine ? c.yours : test.authorName, test.questionCount, test.estimatedMinutes)}
            {test.group && <span className="text-accent"> · {test.group}</span>}
          </span>
        </span>
        <span className="shrink-0 text-meta tabular text-fg-muted">
          {test.openAttemptId ? c.inProgress : test.bestPercent !== null ? c.best(Math.round(test.bestPercent)) : c.notTaken}
        </span>
      </Link>
      {test.canMove && <MoveMenu classId={classId} shelf={shelf} kind="test" itemId={test.id} />}
    </li>
  );
}

/** One class subject (or Other): its notes, then its tests. */
export function ShelfSubject({ classId, shelf, subjectId, isAdmin }: { classId: string; shelf: ClassShelf; subjectId: string; isAdmin: boolean }) {
  const t = useT().account.classShelf;
  const c = useT().account.classPage;
  const match = (x: { classSubjectId: string | null }) => (subjectId === "other" ? x.classSubjectId === null : x.classSubjectId === subjectId);
  const notes = shelf.notes.filter(match);
  const tests = shelf.tests.filter(match);
  const add = useShelfAction(classId, (s: { code: string; name: string }) => api.setClassSubjects(classId, [...shelf.subjects, { code: s.code, name: s.name }]));
  return (
    <div className="space-y-10">
      {/* Under Other, the admin adds the subjects people shared from. */}
      {subjectId === "other" && isAdmin && shelf.unmatched.length > 0 && (
        <div className="rounded-md border border-rule bg-tint/40 px-4 py-3">
          <p className="text-[0.8125rem] font-medium text-fg">{t.notClassSubjects}</p>
          <ul className="mt-1.5 space-y-1">
            {shelf.unmatched.map((u) => (
              <li key={u.code} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[0.8125rem]">
                <span className="text-fg-muted">
                  {u.name}
                  {u.code !== u.name && <span className="text-fg-faint"> · {u.code}</span>} <span className="text-fg-faint">({u.count})</span>
                </span>
                <Button variant="link" size="sm" className="h-auto p-0 text-[0.8125rem]" onClick={() => add.mutate({ code: u.code, name: u.name })} disabled={add.isPending}>
                  <Plus className="!size-3.5" /> {t.addAsSubject}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <Section title={c.notes}>
        {notes.length === 0 ? (
          <p className="py-3 text-sm text-fg-faint">{t.noNotes}</p>
        ) : (
          <ul className="divide-y divide-rule">
            {notes.map((n) => (
              <NoteItem key={n.id} classId={classId} shelf={shelf} note={n} />
            ))}
          </ul>
        )}
      </Section>
      <Section title={c.tests}>
        {tests.length === 0 ? (
          <p className="py-3 text-sm text-fg-faint">{t.noTests}</p>
        ) : (
          <ul className="divide-y divide-rule">
            {tests.map((x) => (
              <TestItem key={x.id} classId={classId} shelf={shelf} test={x} />
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}

/** The admin's list of class subjects: name and EduPage code, in order. */
export function SubjectsEditor({ classId, shelf, onDone }: { classId: string; shelf: ClassShelf; onDone: () => void }) {
  const t = useT().account.classShelf;
  const tc = useT().common;
  const [rows, setRows] = useState<{ id?: string; code: string; name: string }[]>(() => shelf.subjects.map((s) => ({ ...s })));
  const save = useShelfAction(classId, () => api.setClassSubjects(classId, rows.filter((r) => r.code.trim() || r.name.trim()).map((r) => ({ id: r.id ?? null, code: r.code.trim() || r.name.trim(), name: r.name.trim() }))));
  const update = (i: number, patch: Partial<{ code: string; name: string }>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const move = (i: number, by: -1 | 1) =>
    setRows((rs) => {
      const j = i + by;
      if (j < 0 || j >= rs.length) return rs;
      const next = [...rs];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  return (
    <Section title={t.editSubjects}>
      <div className="space-y-2 pt-1">
        <div className="flex gap-2 px-0.5 text-meta text-fg-faint">
          <span className="flex-1">{t.name}</span>
          <span className="w-24 sm:w-28">{t.code}</span>
          <span className="w-[5.5rem]" />
        </div>
        {rows.map((r, i) => (
          <div key={r.id ?? `new-${i}`} className="flex items-center gap-2">
            <Input value={r.name} onChange={(e) => update(i, { name: e.target.value })} placeholder={t.namePlaceholder} aria-label={t.name} maxLength={60} className="h-9 min-w-0 flex-1 sm:h-8" />
            <Input value={r.code} onChange={(e) => update(i, { code: e.target.value })} placeholder={t.codePlaceholder} aria-label={t.code} maxLength={20} className="h-9 w-24 sm:h-8 sm:w-28" />
            <span className="flex w-[5.5rem] shrink-0">
              <Button variant="ghost" size="icon-sm" onClick={() => move(i, -1)} disabled={i === 0} aria-label={t.moveUp} title={t.moveUp}>
                <ArrowUp />
              </Button>
              <Button variant="ghost" size="icon-sm" onClick={() => move(i, 1)} disabled={i === rows.length - 1} aria-label={t.moveDown} title={t.moveDown}>
                <ArrowDown />
              </Button>
              <Button variant="ghost" size="icon-sm" onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))} aria-label={t.remove} title={t.remove}>
                <Trash2 />
              </Button>
            </span>
          </div>
        ))}
        <Button variant="link" size="sm" className="h-8 px-0 text-[0.8125rem]" onClick={() => setRows((rs) => [...rs, { code: "", name: "" }])}>
          <Plus className="!size-3.5" /> {t.addSubject}
        </Button>
        <InlineError>{save.error ? getErrorMessage(save.error, t.couldNotSave) : null}</InlineError>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="ghost" size="sm" onClick={onDone}>
            {tc.cancel}
          </Button>
          <Button size="sm" disabled={save.isPending} onClick={() => save.mutate(undefined, { onSuccess: onDone })}>
            {tc.save}
          </Button>
        </div>
      </div>
    </Section>
  );
}

export function ShelfSkeleton() {
  return (
    <div className="space-y-3">
      <Skeleton className="h-12 w-full" />
      <Skeleton className="h-12 w-full" />
      <Skeleton className="h-12 w-full" />
    </div>
  );
}
