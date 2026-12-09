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
import { dateLocale, getLocale, tr, useT } from "@/i18n";
import { diffNotes, diffStats, undoChangesIn, type DiffGap, type DiffLine, type UndoResult } from "@/lib/textDiff";
import { toDate } from "@/lib/date";
import { cn } from "@/lib/utils";
import type { NoteDetail, NoteVersionSummary } from "@/types";

function when(value: string | null): string {
  const d = value ? parseISO(value) : null;
  const t = tr().notes.history;
  const sk = getLocale() === "sk";
  if (!d || Number.isNaN(d.getTime())) return t.unknownTime;
  const time = format(d, sk ? "H:mm" : "HH:mm", { locale: dateLocale() });
  if (isToday(d)) return t.today(time);
  if (isYesterday(d)) return t.yesterday(time);
  return format(d, sk ? "d. M. yyyy, H:mm" : "d MMM yyyy, HH:mm", { locale: dateLocale() });
}

// Getters, so they are read in the current language each time.
const KIND_LABEL: Record<NoteVersionSummary["kind"], string | null> = {
  get "before-sharing"() { return tr().notes.history.kinds.beforeSharing; },
  get "before-restore"() { return tr().notes.history.kinds.beforeRestore; },
  get "before-undo"() { return tr().notes.history.kinds.beforeUndo; },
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
  const t = useT();
  if (!diff.some((l) => l.kind !== "gap" && l.kind !== "same")) {
    return <p className="text-[0.8125rem] text-fg-muted">{t.notes.history.noTextChanges}</p>;
  }
  return (
    <div className="space-y-px whitespace-pre-wrap break-words text-sm leading-relaxed">
      {diff.map((line, k) =>
        line.kind === "gap" ? (
          <p key={k} className="py-1 text-meta text-fg-faint">
            {t.notes.history.unchangedLines(line.count)}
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
  const t = useT();
  const th = t.notes.history;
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
  const who = (e: Editor) => (isMe(e) ? th.you : (e?.email ?? th.someone));
  // For sentences: null is you, undefined someone whose email is unknown.
  const whoName = (e: Editor) => (isMe(e) ? null : (e?.email ?? undefined));
  const author = entry.editedBy && !isMe(entry.editedBy) ? entry.editedBy.email : null;
  const authorBlocked = author ? (sharing?.blocked ?? []).includes(author.toLowerCase()) : false;

  function handleRestore() {
    const v = versions?.find((x) => x.id === selected);
    if (!v) return;
    restore.mutate(v.id, {
      onSuccess: () => {
        toast({ title: th.restored(when(v.at)), description: th.restoredDescription });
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
        toast({ title: th.blocked(email), description: th.blockedDescription });
      },
      onError: (err) => toast({ title: th.blockFailed, description: getErrorMessage(err), variant: "destructive" }),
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
    const whose = whoName(entry.editedBy);
    undo.mutate(
      { title: undoPreview.title, contentMarkdown: undoPreview.contentMarkdown },
      {
        onSuccess: () => {
          toast({ title: th.undone(whose), description: th.undoneDescription });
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
        title={th.title}
        description={
          <>
            <Link to={`/notes/${note.id}`} className="font-medium text-fg transition-colors hover:text-accent">
              {note.title}
            </Link>
            <span className="mt-1 block max-w-2xl text-[0.8125rem]">
              {th.intro}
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
                        <span className="block text-[0.8125rem] font-medium tabular text-fg">{e.id ? when(e.at) : th.currentVersion}</span>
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
              <p className="mt-3 px-3 text-meta text-fg-faint">{th.noVersions}</p>
            )}
            <InlineError className="mt-2">{error ? getErrorMessage(error, th.loadFailed) : null}</InlineError>
          </div>

          <div ref={panelRef} className="flex min-w-0 scroll-mt-4 flex-col rounded-md border border-rule">
            <div className="flex flex-wrap items-center gap-2 border-b border-rule px-3 py-2">
              <Segmented
                label={th.show}
                size="sm"
                value={view}
                onChange={setView}
                options={[
                  { value: "changes", label: th.changes },
                  { value: "read", label: th.read },
                ]}
              />
              <div className="ml-auto flex flex-wrap items-center gap-1">
                {author &&
                  (authorBlocked ? (
                    <span className="px-2 text-meta text-fg-faint">{th.blocked(author)}</span>
                  ) : (
                    <Button size="sm" variant="ghost" className="text-bad hover:text-bad" onClick={() => setConfirmBlock(author)} title={th.blockTitle(author)}>
                      <Ban /> {th.block(author.split("@")[0])}
                    </Button>
                  ))}
                {previous && hasChanges && !undoPreview && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={startUndo}
                    disabled={!before || (Boolean(selected) && !version)}
                    title={th.undoTitle}
                  >
                    <Undo2 /> {th.undoTheseChanges}
                  </Button>
                )}
                {selected && !undoPreview && (
                  <Button size="sm" onClick={handleRestore} disabled={restore.isPending || !version}>
                    <RotateCcw /> {restore.isPending ? th.restoring : th.restore}
                  </Button>
                )}
              </div>
            </div>
            {view === "changes" && stats && previous && !undoPreview && (
              <p className="border-b border-rule px-4 py-1.5 text-meta text-fg-muted">
                {th.statsSince(whoName(entry.editedBy), previous.id ? when(previous.at) : null)}{" "}
                <span className="text-ok">{th.statsAdded(stats.added)}</span>, <span className="text-bad">{th.statsRemoved(stats.removed)}</span>,{" "}
                <span className="text-warn">{th.statsEdited(stats.changed)}</span> {th.statsLines(stats.added + stats.removed + stats.changed, stats.changed)}
              </p>
            )}
            {undoPreview && (
              <div className="border-b border-rule bg-tint/40 px-4 py-3">
                <p className="text-sm font-medium text-fg">
                  {th.undoQuestion(whoName(entry.editedBy), entry.id ? when(entry.at) : null)}
                </p>
                <p className="mt-0.5 text-[0.8125rem] text-fg-muted">
                  {undoPreview.undone === 0
                    ? th.nothingToUndo
                    : th.undoPreview(undoPreview.undone, undoPreview.skipped)}
                </p>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  <Button size="sm" onClick={confirmUndo} disabled={undo.isPending || undoPreview.undone === 0}>
                    {undo.isPending ? th.undoing : th.undoChanges}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setUndoPreview(null)} disabled={undo.isPending}>
                    {t.common.cancel}
                  </Button>
                </div>
                <InlineError className="mt-2">{undo.error ? getErrorMessage(undo.error, th.undoFailed) : null}</InlineError>
              </div>
            )}
            <div className="px-4 py-5 sm:px-6">
              {undoPreview && undoDiff ? (
                <ChangesView diff={undoDiff} />
              ) : busy ? (
                <SkeletonLines lines={6} />
              ) : view === "changes" ? (
                !previous ? (
                  <p className="text-[0.8125rem] text-fg-muted">{th.oldest}</p>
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
            <InlineError className="px-4 pb-3">{restore.error ? getErrorMessage(restore.error, th.restoreFailed) : null}</InlineError>
          </div>
        </div>

      <ConfirmDialog
        open={confirmBlock !== null}
        onOpenChange={(o) => !o && setConfirmBlock(null)}
        title={th.blockQuestion(confirmBlock ?? "")}
        description={th.blockDescription}
        confirmLabel={th.blockConfirm}
        isLoading={block.isPending}
        onConfirm={handleBlock}
      />
    </Page>
  );
}
