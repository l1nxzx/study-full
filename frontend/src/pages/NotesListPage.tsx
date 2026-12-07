import { format, parseISO } from "date-fns";
import { Plus, Search, Users } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { Page, PageHeader } from "@/components/layout/PageHeader";
import { NoteRow } from "@/components/notes/NoteRow";
import { SavedNoteRow } from "@/components/notes/SavedNoteRow";
import { EmptyState } from "@/components/shared/EmptyState";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useNotes } from "@/hooks/useNotes";
import { useSavedSharedNotes, useSharedWithMe, useUnsaveSharedNote } from "@/hooks/useSharing";
import { useSubjects } from "@/hooks/useSubjects";
import type { Note, SavedSharedNote, SharedWithMeNote } from "@/types";

// A row of the list: one of your notes, or a shared note you added (by the note's date, or the day
// you added it once it can no longer be opened).
type ListItem = { kind: "own"; note: Note } | { kind: "shared"; note: SavedSharedNote };

function itemDate(item: ListItem): string {
  return item.kind === "own" ? item.note.date : (item.note.date ?? item.note.addedAt.slice(0, 10));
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
    .map(([key, list]) => ({ label: format(parseISO(`${key}-01`), "MMMM yyyy"), items: list }));
}

// Notes other people shared with you by email, under your own.
function SharedWithYou({ notes }: { notes: SharedWithMeNote[] }) {
  return (
    <section className="mt-12">
      <h2 className="group-label flex items-center gap-1.5 border-b border-rule pb-2">
        <Users className="size-3.5" /> Shared with you
      </h2>
      <div className="divide-y divide-rule">
        {notes.map((note) => (
          <Link key={note.id} to={`/shared/${note.token}`} className="flex items-baseline justify-between gap-4 py-3.5 transition-colors hover:bg-tint/40">
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium text-fg">{note.title}</span>
              <span className="mt-0.5 block truncate text-meta text-fg-muted">
                {note.owner.name || note.owner.email || "Someone"} · {format(parseISO(note.date), "d MMM yyyy")}
              </span>
            </span>
            <span className="shrink-0 text-meta text-fg-faint">{note.role === "editor" ? "Can edit" : "View only"}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}

export function NotesListPage() {
  const [subjectId, setSubjectId] = useState<string>("all");
  const [filter, setFilter] = useState("");
  const { data: subjects } = useSubjects();
  const { data: notes, isLoading } = useNotes(subjectId === "all" ? {} : { subjectId });
  const { data: sharedWithMe } = useSharedWithMe();
  const { data: savedShared } = useSavedSharedNotes();
  const unsave = useUnsaveSharedNote();

  const subjectById = new Map((subjects || []).map((s) => [s.id, s]));
  const needle = filter.trim().toLowerCase();
  const visible = (notes || []).filter((n) => !needle || n.title.toLowerCase().includes(needle));
  // Shared notes you added have no subject: they are listed only under "All subjects".
  const visibleShared = subjectId === "all" ? (savedShared || []).filter((n) => !needle || n.title.toLowerCase().includes(needle)) : [];
  const items: ListItem[] = [
    ...visible.map((note) => ({ kind: "own" as const, note })),
    ...visibleShared
      .map((note) => ({ kind: "shared" as const, note }))
      .sort((a, b) => itemDate(b).localeCompare(itemDate(a))),
  ];
  const groups = groupByMonth(items);
  const hasShared = (savedShared?.length ?? 0) > 0 && subjectId === "all";
  // Notes shared with you by email that you haven't added yet.
  const savedIds = new Set((savedShared || []).map((n) => n.noteId));
  const notAdded = (sharedWithMe || []).filter((n) => !savedIds.has(n.id));

  const newNoteButton = (
    <Button asChild>
      <Link to={subjectId === "all" ? "/notes/new" : `/notes/new?subjectId=${subjectId}`}>
        <Plus /> New note
      </Link>
    </Button>
  );

  return (
    <Page>
      <PageHeader
        title="Notes"
        description={notes && notes.length > 0 ? `${notes.length} ${notes.length === 1 ? "note" : "notes"}` : "Your class notes, cleaned up and searchable."}
        actions={newNoteButton}
      />

      {((notes && notes.length > 0) || subjectId !== "all") && (
        <div className="mb-8 flex flex-col gap-2 sm:flex-row">
          <div className="relative sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-fg-faint" />
            <Input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter by title" aria-label="Filter notes by title" className="pl-9" />
          </div>
          {subjects && subjects.length > 0 && (
            <Select value={subjectId} onValueChange={setSubjectId}>
              <SelectTrigger className="sm:w-52" aria-label="Subject">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All subjects</SelectItem>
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
          title={subjectId === "all" ? "No notes yet" : "No notes for this subject yet"}
          description="Photograph or scan your handwritten notes, turn them into Markdown with ChatGPT or Claude using the conversion prompt in the editor, and paste the result into a new note."
          action={newNoteButton}
        />
      )}

      {!isLoading && notes && (notes.length > 0 || hasShared) && items.length === 0 && (
        <EmptyState title={`No titles match "${filter.trim()}"`} description="Try another word, or search the content of every note with Ctrl+K." />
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
                ) : (
                  <SavedNoteRow
                    key={`shared-${item.note.noteId}`}
                    note={item.note}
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
    </Page>
  );
}
