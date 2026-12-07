import { format, isToday, isYesterday, parseISO } from "date-fns";
import { RotateCcw } from "lucide-react";
import { useState } from "react";
import { getErrorMessage } from "@/api/client";
import { NoteAssetsProvider } from "@/components/notes/figure/NoteAssets";
import { MarkdownRenderer } from "@/components/notes/MarkdownRenderer";
import { InlineError } from "@/components/shared/EmptyState";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton, SkeletonLines } from "@/components/ui/skeleton";
import { useAuth } from "@/hooks/useAuth";
import { useNoteVersion, useNoteVersions, useRestoreVersion } from "@/hooks/useNotes";
import { useToast } from "@/hooks/useToast";
import { cn } from "@/lib/utils";
import type { NoteDetail, NoteVersionSummary } from "@/types";

function when(iso: string): string {
  const d = parseISO(iso);
  if (isToday(d)) return `Today, ${format(d, "HH:mm")}`;
  if (isYesterday(d)) return `Yesterday, ${format(d, "HH:mm")}`;
  return format(d, "d MMM yyyy, HH:mm");
}

const KIND_LABEL: Record<NoteVersionSummary["kind"], string | null> = {
  "before-sharing": "When first shared",
  "before-restore": "Before a restore",
  edit: null,
};

// The owner's view of a shared note's earlier versions: pick one to read it, and restore it if
// someone spoiled the note. Restoring keeps the current text as a version too, so it can be undone.
export function VersionHistoryDialog({ open, onOpenChange, note }: { open: boolean; onOpenChange: (open: boolean) => void; note: NoteDetail }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const { data: versions, isLoading, error } = useNoteVersions(note.id, open);
  const [selected, setSelected] = useState<string | null>(null); // null: the current version
  const { data: version, isLoading: versionLoading } = useNoteVersion(note.id, selected);
  const restore = useRestoreVersion(note.id);

  const who = (editedBy: NoteVersionSummary["editedBy"]) => (!editedBy || editedBy.userId === user?.id ? "You" : (editedBy.email ?? "Someone"));
  const currentAt = note.lastEditedAt ? new Date(note.lastEditedAt).toISOString() : note.updatedAt;
  const shown = selected ? version : { title: note.title, contentMarkdown: note.contentMarkdown };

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

  function row(key: string, { id, primary, secondary, tag }: { id: string | null; primary: string; secondary: string; tag?: string | null }) {
    const active = selected === id;
    return (
      <li key={key}>
        <button
          type="button"
          onClick={() => setSelected(id)}
          aria-pressed={active}
          className={cn(
            "w-full rounded-md px-3 py-2 text-left transition-colors",
            active ? "bg-tint text-fg" : "text-fg-muted hover:bg-tint/60 hover:text-fg"
          )}
        >
          <span className="block text-[0.8125rem] font-medium tabular text-fg">{primary}</span>
          <span className="block truncate text-meta">
            {secondary}
            {tag && <span className="text-fg-faint"> · {tag}</span>}
          </span>
        </button>
      </li>
    );
  }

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
            Kept once a note is shared: the note as it was when you first shared it, and before each person's editing session. Restoring keeps the current
            text too, so nothing is lost.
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
              <ul className="max-h-56 space-y-0.5 overflow-y-auto sm:max-h-[26rem]">
                {row("current", { id: null, primary: "Current version", secondary: `${who(note.lastEditedBy ?? null)} · ${when(currentAt)}` })}
                {versions?.map((v) => row(v.id, { id: v.id, primary: when(v.at), secondary: who(v.editedBy), tag: KIND_LABEL[v.kind] }))}
              </ul>
            )}
            {versions && versions.length === 0 && (
              <p className="mt-3 px-3 text-meta text-fg-faint">No earlier versions yet. They appear once the note is shared and changed.</p>
            )}
            <InlineError className="mt-2">{error ? getErrorMessage(error, "Couldn't load the history") : null}</InlineError>
          </div>

          <div className="flex min-w-0 flex-col rounded-md border border-rule">
            <div className="flex items-center justify-between gap-3 border-b border-rule px-4 py-2.5">
              <p className="min-w-0 truncate text-[0.8125rem] text-fg-muted">{selected ? "Earlier version" : "Current version"}</p>
              {selected && (
                <Button size="sm" onClick={handleRestore} disabled={restore.isPending || !version}>
                  <RotateCcw /> {restore.isPending ? "Restoring..." : "Restore this version"}
                </Button>
              )}
            </div>
            <div className="max-h-[50dvh] overflow-y-auto px-4 py-4 sm:max-h-[26rem]">
              {selected && versionLoading ? (
                <SkeletonLines lines={6} />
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
    </Dialog>
  );
}
