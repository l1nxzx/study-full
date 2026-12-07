import { format, isToday, isYesterday, parseISO } from "date-fns";
import { Ban, RotateCcw } from "lucide-react";
import { useMemo, useState } from "react";
import { getErrorMessage } from "@/api/client";
import { NoteAssetsProvider } from "@/components/notes/figure/NoteAssets";
import { MarkdownRenderer } from "@/components/notes/MarkdownRenderer";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { InlineError } from "@/components/shared/EmptyState";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton, SkeletonLines } from "@/components/ui/skeleton";
import { useAuth } from "@/hooks/useAuth";
import { useNoteVersion, useNoteVersions, useRestoreVersion } from "@/hooks/useNotes";
import { useBlockPerson, useNoteSharing } from "@/hooks/useSharing";
import { useToast } from "@/hooks/useToast";
import { diffNotes, diffStats, type DiffGap, type DiffLine } from "@/lib/textDiff";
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
    <div className="space-y-px whitespace-pre-wrap break-words text-[0.8125rem] leading-relaxed">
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

// The owner's view of a shared note's earlier versions. Each entry shows what its author changed
// (compared with the entry before it) or reads as the note; an entry can be restored, and the
// person who made it can be blocked from the note. Restoring keeps the current text as a version.
export function VersionHistoryDialog({ open, onOpenChange, note }: { open: boolean; onOpenChange: (open: boolean) => void; note: NoteDetail }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const { data: versions, isLoading, error } = useNoteVersions(note.id, open);
  const { data: sharing } = useNoteSharing(note.id, open);
  const [selected, setSelected] = useState<string | null>(null); // null: the current version
  const [view, setView] = useState<"changes" | "read">("changes");
  const [confirmBlock, setConfirmBlock] = useState<string | null>(null);
  const restore = useRestoreVersion(note.id);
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
        setSelected(null);
        onOpenChange(false);
      },
    });
  }

  function handleBlock() {
    const email = confirmBlock;
    if (!email) return;
    block.mutate(email, {
      onSuccess: () => {
        setConfirmBlock(null);
        toast({ title: `${email} is blocked`, description: "They can no longer open this note. Restore an earlier version to undo their changes." });
      },
      onError: (err) => toast({ title: "Couldn't block them", description: getErrorMessage(err), variant: "destructive" }),
    });
  }

  const busy = (selected && versionLoading) || (view === "changes" && previous && beforeLoading);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setSelected(null);
        onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>Version history</DialogTitle>
          <DialogDescription>
            Kept once a note is shared: as it was when you first shared it, and before each person's editing session. Pick one to see what that person
            changed. Restoring keeps the current text too.
          </DialogDescription>
        </DialogHeader>

        <div className="grid min-h-0 gap-4 sm:grid-cols-[15rem_minmax(0,1fr)]">
          <div className="min-w-0">
            {isLoading ? (
              <div className="space-y-2">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            ) : (
              <ul className="max-h-48 space-y-0.5 overflow-y-auto sm:max-h-[28rem]">
                {entries.map((e) => {
                  const active = selected === e.id;
                  return (
                    <li key={e.id ?? "current"}>
                      <button
                        type="button"
                        onClick={() => setSelected(e.id)}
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

          <div className="flex min-w-0 flex-col rounded-md border border-rule">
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
                {selected && (
                  <Button size="sm" onClick={handleRestore} disabled={restore.isPending || !version}>
                    <RotateCcw /> {restore.isPending ? "Restoring..." : "Restore"}
                  </Button>
                )}
              </div>
            </div>
            {view === "changes" && stats && previous && (
              <p className="border-b border-rule px-4 py-1.5 text-meta text-fg-muted">
                {who(entry.editedBy) === "You" ? "Your changes" : `Changes by ${who(entry.editedBy)}`} since {previous.id ? when(previous.at) : "then"}:{" "}
                <span className="text-ok">{stats.added} added</span>, <span className="text-bad">{stats.removed} removed</span>,{" "}
                <span className="text-warn">{stats.changed} edited</span> {stats.added + stats.removed + stats.changed === 1 ? "line" : "lines"}
              </p>
            )}
            <div className="max-h-[50dvh] overflow-y-auto px-4 py-4 sm:max-h-[26rem]">
              {busy ? (
                <SkeletonLines lines={6} />
              ) : view === "changes" ? (
                !previous ? (
                  <p className="text-[0.8125rem] text-fg-muted">This is the oldest kept version, so there is nothing earlier to compare it with. Choose Read to see it.</p>
                ) : diff ? (
                  <ChangesView diff={diff} />
                ) : null
              ) : shown ? (
                <NoteAssetsProvider attachments={note.attachments}>
                  <h3 className="mb-3 font-serif text-lg font-medium text-fg">{shown.title}</h3>
                  <MarkdownRenderer content={shown.contentMarkdown} variant="compact" />
                </NoteAssetsProvider>
              ) : null}
            </div>
            <InlineError className="px-4 pb-3">{restore.error ? getErrorMessage(restore.error, "Couldn't restore this version") : null}</InlineError>
          </div>
        </div>
      </DialogContent>

      <ConfirmDialog
        open={confirmBlock !== null}
        onOpenChange={(o) => !o && setConfirmBlock(null)}
        title={`Block ${confirmBlock ?? ""}?`}
        description="They lose access to this note at once, also through the link, and can't be added again until you unblock them in Share. Their changes stay until you restore an earlier version."
        confirmLabel="Block"
        isLoading={block.isPending}
        onConfirm={handleBlock}
      />
    </Dialog>
  );
}
