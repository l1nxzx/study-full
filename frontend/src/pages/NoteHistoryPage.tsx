import { format, isToday, isYesterday, parseISO } from "date-fns";
import { Ban, RotateCcw, Undo2 } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { getErrorMessage } from "@/api/client";
import { NoteAssetsProvider } from "@/components/notes/figure/NoteAssets";
import { MarkdownRenderer } from "@/components/notes/MarkdownRenderer";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { InlineError } from "@/components/shared/EmptyState";
import { Button } from "@/components/ui/button";
import { Page, PageHeader } from "@/components/layout/PageHeader";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton, SkeletonLines } from "@/components/ui/skeleton";
import { useAuth } from "@/hooks/useAuth";
import { useNote, useNoteVersion, useNoteVersions, useRestoreVersion, useUndoChanges } from "@/hooks/useNotes";
import { useBlockPerson, useNoteSharing } from "@/hooks/useSharing";
import { useToast } from "@/hooks/useToast";
import { diffNotes, diffStats, undoChangesIn, type DiffGap, type DiffLine, type UndoResult } from "@/lib/textDiff";
import { toDate } from "@/lib/date";
import { cn } from "@/lib/utils";
import type { NoteDetail, NoteVersionSummary } from "@/types";

function when(value: string | null): string {
  const d = value ? parseISO(value) : null;
  if (!d || Number.isNaN(d.getTime())) return "Unknown time";
  if (isToday(d)) return `Today, ${format(d, "HH:mm")}`;
  if (isYesterday(d)) return `Yesterday, ${format(d, "HH:mm")}`;
  return format(d, "d MMM yyyy, HH:mm");
}

const KIND_LABEL: Record<NoteVersionSummary["kind"], string | null> = {
  "before-sharing": "When first shared",
  "before-restore": "Before a restore",
  "before-undo": "Before an undo",
  edit: null,
};

type Editor = NoteVersionSummary["editedBy"];
interface Entry {
  /** null: the note as it is now. */
  id: string | null;
  at: string | null;
  editedBy: Editor;
  tag: string | null;
}

// The changes one version made, as lines: added, removed, and edited lines with the words that
// changed. Unchanged stretches are folded.
function ChangesView({ diff }: { diff: (DiffLine | DiffGap)[] }) {
  if (!diff.some((l) => l.kind !== "gap" && l.kind !== "same")) {
    return <p className="text-[0.8125rem] text-fg-muted">No changes to the text.</p>;
  }
  return (
    <div className="space-y-px whitespace-pre-wrap break-words text-sm leading-relaxed">
      {diff.map((line, k) =>
        line.kind === "gap" ? (
          <p key={k} className="py-1 text-meta text-fg-faint">
            {line.count} unchanged {line.count === 1 ? "line" : "lines"}
          </p>
        ) : (
          <p
            key={k}
            className={cn(
              "min-h-[1.4em] rounded-sm border-l-2 px-2",
              line.kind === "added" && "border-ok bg-ok/10 text-fg",
              line.kind === "removed" && "border-bad bg-bad/10 text-fg-muted line-through",
              line.kind === "changed" && "border-warn text-fg",
              line.kind === "same" && "border-transparent text-fg-muted"
            )}
          >
            {line.parts.map((part, i) => (
              <span
                key={i}
                className={cn(
                  line.kind === "changed" && part.kind === "added" && "rounded-sm bg-ok/20 text-fg",
                  line.kind === "changed" && part.kind === "removed" && "rounded-sm bg-bad/15 text-fg-muted line-through"
                )}
              >
                {part.text}
              </span>
            ))}
          </p>
        )
      )}
    </div>
  );
}

// A shared note's earlier versions, for its owner: a page of its own (/notes/:id/history), as it
// holds a lot to read. Each entry shows what its author changed (compared with the entry before
// it) or reads as the note; an entry can be restored, and the person who made it can be blocked
// from the note. Restoring keeps the current text as a version.
export function NoteHistoryPage() {
  const { id } = useParams<{ id: string }>();
  const { data: note, isLoading } = useNote(id);
  if (isLoading) {
    return (
      <Page width="wide">
        <Skeleton className="h-8 w-60" />
        <SkeletonLines lines={6} className="mt-10" />
      </Page>
    );
  }
  if (!note) return <Navigate to="/notes" replace />;
  return <VersionHistory note={note} />;
}

function VersionHistory({ note }: { note: NoteDetail }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const panelRef = useRef<HTMLDivElement>(null);
  const { data: versions, isLoading, error } = useNoteVersions(note.id, true);
  const { data: sharing } = useNoteSharing(note.id, true);
  const [selected, setSelected] = useState<string | null>(null); // null: the current version
  const [view, setView] = useState<"changes" | "read">("changes");
  const [confirmBlock, setConfirmBlock] = useState<string | null>(null);
  const restore = useRestoreVersion(note.id);
  const undo = useUndoChanges(note.id);
  // Undoing one person's changes: the note as it would be, shown for checking before it is saved.
  const [undoPreview, setUndoPreview] = useState<UndoResult | null>(null);
  const block = useBlockPerson(note.id);

  // Newest first: the note now, then the kept versions.
  const entries: Entry[] = [
    {
      id: null,
      at: toDate(note.lastEditedAt ?? note.updatedAt)?.toISOString() ?? null,
      editedBy: note.lastEditedBy ?? null,
      tag: null,
    },
    ...(versions ?? []).map((v) => ({ id: v.id, at: v.at, editedBy: v.editedBy, tag: KIND_LABEL[v.kind] })),
  ];
  const index = Math.max(0, entries.findIndex((e) => e.id === selected));
  const entry = entries[index];
  const previous = entries[index + 1] ?? null; // the version this one changed

  const { data: version, isLoading: versionLoading } = useNoteVersion(note.id, selected);
  const { data: before, isLoading: beforeLoading } = useNoteVersion(note.id, previous?.id ?? null);
  const shown = selected ? version : { title: note.title, contentMarkdown: note.contentMarkdown };

  const afterText = shown ? `# ${shown.title}\n\n${shown.contentMarkdown}` : null;
  const beforeText = before ? `# ${before.title}\n\n${before.contentMarkdown}` : null;
  const diff = useMemo(() => (afterText !== null && beforeText !== null ? diffNotes(beforeText, afterText) : null), [afterText, beforeText]);
  const stats = diff ? diffStats(diff) : null;

  const isMe = (e: Editor) => !e || e.userId === user?.id;
  const who = (e: Editor) => (isMe(e) ? "You" : (e?.email ?? "Someone"));
  const author = entry.editedBy && !isMe(entry.editedBy) ? entry.editedBy.email : null;
  const authorBlocked = author ? (sharing?.blocked ?? []).includes(author.toLowerCase()) : false;

  function handleRestore() {
    const v = versions?.find((x) => x.id === selected);
    if (!v) return;
    restore.mutate(v.id, {
      onSuccess: () => {
        toast({ title: `Restored the version from ${when(v.at)}`, description: "The text it replaced is kept in the history." });
        navigate(`/notes/${note.id}`);
      },
    });
  }

  function handleBlock() {
    const email = confirmBlock;
    if (!email) return;
    block.mutate(email, {
      onSuccess: () => {
        setConfirmBlock(null);
        toast({ title: `${email} is blocked`, description: "They can no longer open this note. Use Undo these changes to take back what they changed." });
      },
      onError: (err) => toast({ title: "Couldn't block them", description: getErrorMessage(err), variant: "destructive" }),
    });
  }

  const current = { title: note.title, contentMarkdown: note.contentMarkdown };
  const hasChanges = Boolean(stats && stats.added + stats.removed + stats.changed > 0);
  const undoDiff = useMemo(
    () => (undoPreview ? diffNotes(`# ${current.title}\n\n${current.contentMarkdown}`, `# ${undoPreview.title}\n\n${undoPreview.contentMarkdown}`) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [undoPreview, note.title, note.contentMarkdown]
  );

  function startUndo() {
    if (!shown || !before) return;
    setUndoPreview(undoChangesIn(before, shown, current));
  }

  function confirmUndo() {
    if (!undoPreview) return;
    const whose = who(entry.editedBy) === "You" ? "Your changes" : `${who(entry.editedBy)}'s changes`;
    undo.mutate(
      { title: undoPreview.title, contentMarkdown: undoPreview.contentMarkdown },
      {
        onSuccess: () => {
          toast({ title: `${whose} were undone`, description: "The text as it was is kept in the history." });
          setUndoPreview(null);
          setSelected(null);
        },
      }
    );
  }

  const busy = (selected && versionLoading) || (view === "changes" && previous && beforeLoading);

  return (
    <Page width="wide">
      <PageHeader
        title="Version history"
        description={
          <>
            <Link to={`/notes/${note.id}`} className="font-medium text-fg transition-colors hover:text-accent">
              {note.title}
            </Link>
            <span className="mt-1 block max-w-2xl text-[0.8125rem]">
              Kept once a note is shared: as it was when you first shared it, and before each person's editing session. Pick one to see what that person
              changed. Restoring keeps the current text too, so nothing is lost.
            </span>
          </>
        }
      />

        <div className="grid gap-6 lg:grid-cols-[16rem_minmax(0,1fr)]">
          <div className="min-w-0 lg:sticky lg:top-4 lg:self-start">
            {isLoading ? (
              <div className="space-y-2">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            ) : (
              <ul className="max-h-64 space-y-0.5 overflow-y-auto lg:max-h-[calc(100dvh-12rem)]">
                {entries.map((e) => {
                  const active = selected === e.id;
                  return (
                    <li key={e.id ?? "current"}>
                      <button
                        type="button"
                        onClick={() => {
                          setSelected(e.id);
                          setUndoPreview(null);
                          // On narrow screens the list is above the text: bring the text into view.
                          if (!window.matchMedia("(min-width: 64rem)").matches) panelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
                        }}
                        aria-pressed={active}
                        className={cn("w-full rounded-md px-3 py-2 text-left transition-colors", active ? "bg-tint" : "hover:bg-tint/60")}
                      >
                        <span className="block text-[0.8125rem] font-medium tabular text-fg">{e.id ? when(e.at) : "Current version"}</span>
                        <span className="block truncate text-meta text-fg-muted">
                          {who(e.editedBy)}
                          {!e.id && ` · ${when(e.at)}`}
                          {e.tag && <span className="text-fg-faint"> · {e.tag}</span>}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            {versions && versions.length === 0 && (
              <p className="mt-3 px-3 text-meta text-fg-faint">No earlier versions yet. They appear once the note is shared and changed.</p>
            )}
            <InlineError className="mt-2">{error ? getErrorMessage(error, "Couldn't load the history") : null}</InlineError>
          </div>

          <div ref={panelRef} className="flex min-w-0 scroll-mt-4 flex-col rounded-md border border-rule">
            <div className="flex flex-wrap items-center gap-2 border-b border-rule px-3 py-2">
              <Segmented
                label="Show"
                size="sm"
                value={view}
                onChange={setView}
                options={[
                  { value: "changes", label: "Changes" },
                  { value: "read", label: "Read" },
                ]}
              />
              <div className="ml-auto flex flex-wrap items-center gap-1">
                {author &&
                  (authorBlocked ? (
                    <span className="px-2 text-meta text-fg-faint">{author} is blocked</span>
                  ) : (
                    <Button size="sm" variant="ghost" className="text-bad hover:text-bad" onClick={() => setConfirmBlock(author)} title={`Block ${author} from this note`}>
                      <Ban /> Block {author.split("@")[0]}
                    </Button>
                  ))}
                {previous && hasChanges && !undoPreview && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={startUndo}
                    disabled={!before || (Boolean(selected) && !version)}
                    title="Take back only these changes, keeping everything changed since"
                  >
                    <Undo2 /> Undo these changes
                  </Button>
                )}
                {selected && !undoPreview && (
                  <Button size="sm" onClick={handleRestore} disabled={restore.isPending || !version}>
                    <RotateCcw /> {restore.isPending ? "Restoring..." : "Restore"}
                  </Button>
                )}
              </div>
            </div>
            {view === "changes" && stats && previous && !undoPreview && (
              <p className="border-b border-rule px-4 py-1.5 text-meta text-fg-muted">
                {who(entry.editedBy) === "You" ? "Your changes" : `Changes by ${who(entry.editedBy)}`} since {previous.id ? when(previous.at) : "then"}:{" "}
                <span className="text-ok">{stats.added} added</span>, <span className="text-bad">{stats.removed} removed</span>,{" "}
                <span className="text-warn">{stats.changed} edited</span> {stats.added + stats.removed + stats.changed === 1 ? "line" : "lines"}
              </p>
            )}
            {undoPreview && (
              <div className="border-b border-rule bg-tint/40 px-4 py-3">
                <p className="text-sm font-medium text-fg">
                  Undo {who(entry.editedBy) === "You" ? "your" : `${who(entry.editedBy)}'s`} changes{entry.id ? ` from ${when(entry.at)}` : ""}?
                </p>
                <p className="mt-0.5 text-[0.8125rem] text-fg-muted">
                  {undoPreview.undone === 0
                    ? "None of these changes can be undone: all of them were changed again since. Restore an earlier version instead."
                    : `This is how the note would read. ${undoPreview.undone} ${undoPreview.undone === 1 ? "change is" : "changes are"} taken back${
                        undoPreview.skipped ? `; ${undoPreview.skipped} ${undoPreview.skipped === 1 ? "was" : "were"} changed again since and ${undoPreview.skipped === 1 ? "stays" : "stay"} as ${undoPreview.skipped === 1 ? "it is" : "they are"}` : ""
                      }. Everything else, including later changes by others, stays.`}
                </p>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  <Button size="sm" onClick={confirmUndo} disabled={undo.isPending || undoPreview.undone === 0}>
                    {undo.isPending ? "Undoing..." : "Undo changes"}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setUndoPreview(null)} disabled={undo.isPending}>
                    Cancel
                  </Button>
                </div>
                <InlineError className="mt-2">{undo.error ? getErrorMessage(undo.error, "Couldn't undo the changes") : null}</InlineError>
              </div>
            )}
            <div className="px-4 py-5 sm:px-6">
              {undoPreview && undoDiff ? (
                <ChangesView diff={undoDiff} />
              ) : busy ? (
                <SkeletonLines lines={6} />
              ) : view === "changes" ? (
                !previous ? (
                  <p className="text-[0.8125rem] text-fg-muted">This is the oldest kept version, so there is nothing earlier to compare it with. Choose Read to see it.</p>
                ) : diff ? (
                  <ChangesView diff={diff} />
                ) : null
              ) : shown ? (
                <NoteAssetsProvider attachments={note.attachments}>
                  <h2 className="material-title mb-6">{shown.title}</h2>
                  <MarkdownRenderer content={shown.contentMarkdown} />
                </NoteAssetsProvider>
              ) : null}
            </div>
            <InlineError className="px-4 pb-3">{restore.error ? getErrorMessage(restore.error, "Couldn't restore this version") : null}</InlineError>
          </div>
        </div>

      <ConfirmDialog
        open={confirmBlock !== null}
        onOpenChange={(o) => !o && setConfirmBlock(null)}
        title={`Block ${confirmBlock ?? ""}?`}
        description="They lose access to this note at once, also through the link, and can't be added again until you unblock them in Share. Their changes stay until you undo them here."
        confirmLabel="Block"
        isLoading={block.isPending}
        onConfirm={handleBlock}
      />
    </Page>
  );
}
