import { format, parseISO } from "date-fns";
import { Plus, Search, Users } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { Page, PageHeader } from "@/components/layout/PageHeader";
import type { ClassFeedNote } from "@/api/classGroups";
import { ClassNoteRow } from "@/components/classes/ClassFeedRows";
import { NoteRow } from "@/components/notes/NoteRow";
import { SavedNoteRow } from "@/components/notes/SavedNoteRow";
import { EmptyState } from "@/components/shared/EmptyState";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useClassFeed } from "@/hooks/useClassGroups";
import { useNotes } from "@/hooks/useNotes";
import { usePreferences } from "@/hooks/usePreferences";
import { useSavedSharedNotes, useSharedWithMe, useUnsaveSharedNote } from "@/hooks/useSharing";
import { useSubjects } from "@/hooks/useSubjects";
import { dateLocale, getLocale, useT } from "@/i18n";
import { capitalize } from "@/lib/date";
import type { Note, SavedSharedNote, SharedWithMeNote } from "@/types";

// A row of the list: one of your notes, a shared note you added (by the note's date, or the day
// you added it once it can no longer be opened), or a note a classmate shared with your class or
// group (under your subject with the same code).
type ListItem = { kind: "own"; note: Note } | { kind: "shared"; note: SavedSharedNote } | { kind: "class"; note: ClassFeedNote };

function itemDate(item: ListItem): string {
  if (item.kind === "shared") return item.note.date ?? item.note.addedAt.slice(0, 10);
  return item.note.date;
}

// The month as a group heading. Slovak needs the nominative month name ("december"), capitalised.
function monthLabel(dateStr: string): string {
  if (getLocale() === "sk") return capitalize(format(parseISO(dateStr), "LLLL yyyy", { locale: dateLocale() }));
  return format(parseISO(dateStr), "MMMM yyyy", { locale: dateLocale() });
}

// Notes grouped by the month they were taken, newest first - the way a binder is organised.
function groupByMonth(items: ListItem[]): { label: string; items: ListItem[] }[] {
  const groups = new Map<string, ListItem[]>();
  for (const item of items) {
    const key = itemDate(item).slice(0, 7);
    const list = groups.get(key) ?? [];
    list.push(item);
    groups.set(key, list);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([key, list]) => ({ label: monthLabel(`${key}-01`), items: list }));
}

// Notes other people shared with you by email, under your own.
function SharedWithYou({ notes }: { notes: SharedWithMeNote[] }) {
  const t = useT();
  return (
    <section className="mt-12">
      <h2 className="group-label flex items-center gap-1.5 border-b border-rule pb-2">
        <Users className="size-3.5" /> {t.notes.list.sharedWithYou}
      </h2>
      <div className="divide-y divide-rule">
        {notes.map((note) => (
          <Link key={note.id} to={`/shared/${note.token}`} className="flex items-baseline justify-between gap-4 py-3.5 transition-colors hover:bg-tint/40">
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium text-fg">{note.title}</span>
              <span className="mt-0.5 block truncate text-meta text-fg-muted">
                {note.owner.name || note.owner.email || t.notes.list.someone} · {format(parseISO(note.date), getLocale() === "sk" ? "d. M. yyyy" : "d MMM yyyy", { locale: dateLocale() })}
              </span>
            </span>
            <span className="shrink-0 text-meta text-fg-faint">{note.role === "editor" ? t.notes.shared.canEdit : t.notes.shared.viewOnly}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}

export function NotesListPage() {
  const t = useT();
  const [subjectId, setSubjectId] = useState<string>("all");
  const [filter, setFilter] = useState("");
  const { data: subjects } = useSubjects();
  const { data: notes, isLoading } = useNotes(subjectId === "all" ? {} : { subjectId });
  const { data: sharedWithMe } = useSharedWithMe();
  const { data: savedShared } = useSavedSharedNotes();
  const { data: classFeed } = useClassFeed();
  // Class notes can be turned off (Settings) or hidden one by one.
  const { preferences, updatePreferences } = usePreferences();
  const showClassNotes = preferences.showClassNotes !== false;
  const hiddenIds = new Set(preferences.hiddenClassNotes ?? []);
  const hide = (id: string) => updatePreferences({ hiddenClassNotes: [...(preferences.hiddenClassNotes ?? []), id].slice(-500) });
  const unsave = useUnsaveSharedNote();

  const subjectById = new Map((subjects || []).map((s) => [s.id, s]));
  const needle = filter.trim().toLowerCase();
  const visible = (notes || []).filter((n) => !needle || n.title.toLowerCase().includes(needle));
  // A note reaching you in several ways (added to your list, shared with you, with your class) is
  // listed once: one you added stays as yours. Shared notes go under the subject the server places
  // them in (yours with the same code, or one you picked).
  const visibleShared = (savedShared || []).filter(
    (n) => (subjectId === "all" || n.subjectId === subjectId) && (!needle || n.title.toLowerCase().includes(needle))
  );
  // Classmates' notes for your classes and groups: under the subject chosen, if they match it; ones
  // you added to your list already show as those.
  const savedNoteIds = new Set((savedShared || []).map((n) => n.noteId));
  const visibleClass = showClassNotes
    ? (classFeed?.notes || []).filter(
        (n) => !savedNoteIds.has(n.id) && !hiddenIds.has(n.id) && (subjectId === "all" || n.subjectId === subjectId) && (!needle || n.title.toLowerCase().includes(needle))
      )
    : [];
  const hiddenCount = showClassNotes ? (classFeed?.notes || []).filter((n) => hiddenIds.has(n.id) && !savedNoteIds.has(n.id)).length : 0;
  const items: ListItem[] = [
    ...visible.map((note) => ({ kind: "own" as const, note })),
    ...visibleShared.map((note) => ({ kind: "shared" as const, note })),
    ...visibleClass.map((note) => ({ kind: "class" as const, note })),
  ].sort((a, b) => itemDate(b).localeCompare(itemDate(a)));
  const groups = groupByMonth(items);
  const hasShared = visibleShared.length > 0 || visibleClass.length > 0;
  // Notes shared with you by email that you haven't added yet.
  const savedIds = new Set((savedShared || []).map((n) => n.noteId));
  // Not already listed as a class note, nor hidden as one.
  const listedAsClass = new Set(visibleClass.map((n) => n.id));
  const notAdded = (sharedWithMe || []).filter((n) => !savedIds.has(n.id) && !listedAsClass.has(n.id) && !hiddenIds.has(n.id));

  const newNoteButton = (
    <Button asChild>
      <Link to={subjectId === "all" ? "/notes/new" : `/notes/new?subjectId=${subjectId}`}>
        <Plus /> {t.notes.list.newNote}
      </Link>
    </Button>
  );

  return (
    <Page>
      <PageHeader
        title={t.notes.list.title}
        description={notes && notes.length > 0 ? t.notes.list.noteCount(notes.length) : t.notes.list.description}
        actions={newNoteButton}
      />

      {((notes && notes.length > 0) || subjectId !== "all") && (
        <div className="mb-8 flex flex-col gap-2 sm:flex-row">
          <div className="relative sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-fg-faint" />
            <Input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder={t.notes.list.filterPlaceholder} aria-label={t.notes.list.filterLabel} className="pl-9" />
          </div>
          {subjects && subjects.length > 0 && (
            <Select value={subjectId} onValueChange={setSubjectId}>
              <SelectTrigger className="sm:w-52" aria-label={t.notes.list.subject}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t.notes.list.allSubjects}</SelectItem>
                {subjects.map((subject) => (
                  <SelectItem key={subject.id} value={subject.id}>
                    {subject.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>
      )}

      {isLoading && (
        <div className="divide-y divide-rule">
          {[...Array(6)].map((_, i) => (
            <div key={i} className="py-4">
              <Skeleton className="h-4 w-1/3" />
              <Skeleton className="mt-2.5 h-3 w-2/3" />
            </div>
          ))}
        </div>
      )}

      {!isLoading && notes?.length === 0 && !hasShared && (
        <EmptyState
          title={subjectId === "all" ? t.notes.list.emptyTitle : t.notes.list.emptyTitleSubject}
          description={t.notes.list.emptyDescription}
          action={newNoteButton}
        />
      )}

      {!isLoading && notes && (notes.length > 0 || hasShared) && items.length === 0 && (
        <EmptyState title={t.notes.list.noMatchTitle(filter.trim())} description={t.notes.list.noMatchDescription} />
      )}

      <div className="space-y-10">
        {groups.map((group) => (
          <section key={group.label}>
            <h2 className="group-label border-b border-rule pb-2">{group.label}</h2>
            <div className="divide-y divide-rule">
              {group.items.map((item) =>
                item.kind === "own" ? (
                  <NoteRow
                    key={item.note.id}
                    note={item.note}
                    subject={item.note.subjectId ? subjectById.get(item.note.subjectId) : undefined}
                    showSubject={subjectId === "all"}
                  />
                ) : item.kind === "class" ? (
                  <ClassNoteRow
                    key={`class-${item.note.id}`}
                    note={item.note}
                    subject={item.note.subjectId ? subjectById.get(item.note.subjectId) : undefined}
                    showSubject={subjectId === "all"}
                    onHide={() => hide(item.note.id)}
                  />
                ) : (
                  <SavedNoteRow
                    key={`shared-${item.note.noteId}`}
                    note={item.note}
                    subject={subjectId === "all" && item.note.subjectId ? subjectById.get(item.note.subjectId) : undefined}
                    onRemove={() => unsave.mutate(item.note.noteId)}
                    removing={unsave.isPending && unsave.variables === item.note.noteId}
                  />
                )
              )}
            </div>
          </section>
        ))}
      </div>

      {notAdded.length > 0 && subjectId === "all" && !needle && <SharedWithYou notes={notAdded} />}

      {hiddenCount > 0 && subjectId === "all" && !needle && (
        <p className="mt-10 text-meta text-fg-faint">
          {t.notes.list.hiddenClassNotes(hiddenCount)}{" "}
          <button type="button" className="text-accent hover:underline" onClick={() => updatePreferences({ hiddenClassNotes: [] })}>
            {t.notes.list.showHidden}
          </button>
        </p>
      )}
    </Page>
  );
}
