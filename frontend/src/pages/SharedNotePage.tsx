import { formatDistanceToNow, parseISO } from "date-fns";
import { BookmarkMinus, BookmarkPlus, Eye, Lock, MessagesSquare, Pencil, Sparkles } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import axios from "axios";
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import { uploadSharedFigure } from "@/api/sharing";
import { Page } from "@/components/layout/PageHeader";
import { NoteAssetsProvider } from "@/components/notes/figure/NoteAssets";
import { MarkdownRenderer } from "@/components/notes/MarkdownRenderer";
import { NoteStatsSection } from "@/components/stats/EntityStats";
import { StartupScreen } from "@/components/shared/StartupScreen";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton, SkeletonLines } from "@/components/ui/skeleton";
import { useAiPanel } from "@/hooks/useAiPanel";
import { useAuth } from "@/hooks/useAuth";
import { useAutosaveSharedNote, useSavedSharedNotes, useSaveSharedNote, useSharedNote, useUnsaveSharedNote } from "@/hooks/useSharing";
import { useToast } from "@/hooks/useToast";
import { getErrorMessage } from "@/api/client";
import { findAlterations } from "@/lib/aiMarkup";
import { formatDateLong } from "@/lib/date";
import { afterLayout, captureAnchor, restoreAnchor, type ScrollAnchor } from "@/lib/scrollAnchor";
import type { SharedNote } from "@/types";

const RichNoteEditor = lazy(() => import("@/components/notes/rich-editor/RichNoteEditor"));

// A note someone shared by link. Two ways in, one address (/s/<token>):
// - without an account (or signed out): a page of its own, read-only, no assistant;
// - signed in: inside the app (/shared/<token>), with the assistant, and editing for editors.

function errorCode(error: unknown): string | null {
  if (axios.isAxiosError(error)) return error.response?.data?.error?.code ?? (error.response ? `HTTP_${error.response.status}` : null);
  return null;
}

function ownerLabel(owner: SharedNote["owner"]) {
  return owner.name || owner.email;
}

function Meta({ data }: { data: SharedNote }) {
  const owner = ownerLabel(data.owner);
  const updated = data.note.updatedAt ? formatDistanceToNow(parseISO(data.note.updatedAt), { addSuffix: true }) : null;
  return (
    <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.8125rem] text-fg-muted">
      {owner && (
        <>
          <span>Shared by {owner}</span>
          <span aria-hidden className="text-fg-faint">·</span>
        </>
      )}
      <span>{formatDateLong(data.note.date)}</span>
      {data.showing === "published" && data.published ? (
        <>
          <span aria-hidden className="text-fg-faint">·</span>
          <span title="The owner published this version of the note; later changes appear when they publish again">
            Version {data.published.version}, published {formatDistanceToNow(parseISO(data.published.publishedAt), { addSuffix: true })}
          </span>
        </>
      ) : (
        updated && (
          <>
            <span aria-hidden className="text-fg-faint">·</span>
            <span>Updated {updated}</span>
          </>
        )
      )}
    </p>
  );
}

function AccessBadge({ role }: { role: SharedNote["role"] }) {
  const canEdit = role === "editor" || role === "owner";
  return (
    <span
      className="inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[0.8125rem] text-fg-muted"
      title={canEdit ? "You can edit this note" : "You can read this note but not change it"}
    >
      {canEdit ? <Pencil className="size-3.5" /> : <Eye className="size-3.5" />}
      {canEdit ? "Can edit" : "View only"}
    </span>
  );
}

// When the owner turned copying off, the text can't be selected, copied, dragged or printed here.
// That deters copying; it can't prevent it (the text is on the screen).
function blockEvent(e: { preventDefault: () => void }) {
  e.preventDefault();
}

function NoteBody({ data }: { data: SharedNote }) {
  const locked = !data.allowCopy;
  return (
    <NoteAssetsProvider attachments={data.note.attachments}>
      <article
        id="note-text"
        // The app blocks selecting text outside notes (index.css); `copyable` lets it here when allowed.
        className={locked ? "select-none [-webkit-touch-callout:none] print:hidden" : "copyable"}
        onCopy={locked ? blockEvent : undefined}
        onCut={locked ? blockEvent : undefined}
        onDragStart={locked ? blockEvent : undefined}
        onContextMenu={locked ? blockEvent : undefined}
      >
        <MarkdownRenderer content={data.note.contentMarkdown} />
      </article>
      {locked && <p className="hidden text-sm print:block">The owner of this note turned printing off.</p>}
    </NoteAssetsProvider>
  );
}

function LoadingNote() {
  return (
    <>
      <Skeleton className="h-8 w-3/4" />
      <Skeleton className="mt-3 h-3 w-48" />
      <SkeletonLines lines={5} className="mt-12" />
    </>
  );
}

// Why the note can't be shown, and the one thing to do about it.
function Problem({ error, token }: { error: unknown; token: string }) {
  const { user, isAuthenticated, logout } = useAuth();
  const next = encodeURIComponent(`/s/${token}`);
  const code = errorCode(error);
  const { data: savedNotes } = useSavedSharedNotes(isAuthenticated);
  const savedEntry = savedNotes?.find((n) => n.token === token);
  const unsave = useUnsaveSharedNote();

  let title = "This note couldn't be loaded";
  let text: ReactNode = "Check your connection and try again.";
  let action: ReactNode = (
    <Button variant="outline" onClick={() => window.location.reload()}>
      Try again
    </Button>
  );

  if (code === "SIGN_IN_REQUIRED") {
    title = "Sign in to open this note";
    text = "It is shared only with specific people. Sign in with the email address it was shared with.";
    action = (
      <Button asChild>
        <Link to={`/login?next=${next}`}>Sign in</Link>
      </Button>
    );
  } else if (code === "NO_ACCESS") {
    title = "You don't have access to this note";
    text = (
      <>
        You're signed in as <span className="font-medium text-fg">{user?.email}</span>. Ask the owner to share it with this address, or sign in with the
        account it was shared with.
      </>
    );
    action = (
      <div className="flex flex-wrap gap-2">
        <Button asChild variant="outline">
          <Link to="/dashboard">Go to your notes</Link>
        </Button>
        <Button
          variant="ghost"
          onClick={() => {
            logout();
            window.location.href = `/login?next=${next}`;
          }}
        >
          Switch account
        </Button>
      </div>
    );
  } else if (code === "NOTE_NOT_FOUND" || code === "HTTP_404") {
    title = "This link doesn't work";
    text = "The note may have been deleted, or the link was copied incompletely. Ask the person who sent it for a new link.";
    action = isAuthenticated ? (
      <Button asChild variant="outline">
        <Link to="/dashboard">Go to your notes</Link>
      </Button>
    ) : null;
  }

  return (
    <div className="max-w-md py-6">
      <Lock className="mb-4 size-5 text-fg-faint" />
      <h1 className="text-lg font-semibold text-fg">{title}</h1>
      <p className="mt-1 text-sm leading-relaxed text-fg-muted">{text}</p>
      {action && <div className="mt-5">{action}</div>}
      {savedEntry && (
        <p className="mt-6 border-t border-rule pt-4 text-[0.8125rem] text-fg-muted">
          It's still in your notes list.{" "}
          <button
            type="button"
            className="font-medium text-accent underline-offset-4 hover:underline"
            onClick={() => unsave.mutate(savedEntry.noteId, { onSuccess: () => (window.location.href = "/notes") })}
            disabled={unsave.isPending}
          >
            Remove it from my notes
          </button>
        </p>
      )}
    </div>
  );
}

// /s/<token>: signed-in people continue inside the app; everyone else gets the public page.
export function SharedLinkPage() {
  const { token = "" } = useParams<{ token: string }>();
  const { isAuthenticated, isLoading, connectionError } = useAuth();
  if (isLoading || connectionError) return <StartupScreen />;
  if (isAuthenticated) return <Navigate to={`/shared/${token}`} replace />;
  return <PublicSharedNote token={token} />;
}

function PublicSharedNote({ token }: { token: string }) {
  const { data, isLoading, error } = useSharedNote(token);
  const [assistantInfo, setAssistantInfo] = useState(false);
  const next = encodeURIComponent(`/s/${token}`);

  useEffect(() => {
    if (data) document.title = `${data.note.title} · Study`;
  }, [data]);

  return (
    <div className="min-h-dvh bg-canvas">
      <header className="sticky top-0 z-10 border-b border-rule bg-canvas/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-[46rem] items-center justify-between gap-4 px-5">
          <span className="text-[0.9375rem] font-semibold tracking-[-0.01em] text-fg">Study</span>
          <Button asChild variant="outline" size="sm">
            <Link to={`/login?next=${next}`}>Sign in</Link>
          </Button>
        </div>
      </header>

      <main className="mx-auto max-w-[46rem] px-5 pb-24 pt-10">
        {isLoading && <LoadingNote />}
        {error && <Problem error={error} token={token} />}
        {data && (
          <>
            <header className="mb-10">
              <h1 className="material-title">{data.note.title}</h1>
              <Meta data={data} />
              <div className="-ml-2.5 mt-3 flex flex-wrap items-center gap-1">
                <AccessBadge role="viewer" />
                <Button variant="ghost" size="sm" onClick={() => setAssistantInfo(true)}>
                  <Lock className="text-fg-faint" /> Study with assistant
                </Button>
              </div>
            </header>
            <NoteBody data={data} />
          </>
        )}
      </main>

      <Dialog open={assistantInfo} onOpenChange={setAssistantInfo}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>The study assistant needs an account</DialogTitle>
            <DialogDescription>
              The assistant summarises, explains, quizzes you and answers questions about this note. It runs on AI with a limit per account, so it's only
              available when you're signed in.
            </DialogDescription>
          </DialogHeader>
          <p className="text-[0.8125rem] text-fg-muted">
            No account? Accounts are made with a referral code.{" "}
            <Link to={`/register?next=${next}`} className="font-medium text-accent underline-offset-4 hover:underline">
              Create one
            </Link>
          </p>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setAssistantInfo(false)}>
              Not now
            </Button>
            <Button asChild>
              <Link to={`/login?next=${next}`}>Sign in</Link>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// /shared/<token>, inside the app for a signed-in account.
export function SharedNotePage() {
  const { token = "" } = useParams<{ token: string }>();
  const { data, isLoading, error } = useSharedNote(token);
  const autosave = useAutosaveSharedNote(token);
  const queryClient = useQueryClient();
  const { setActiveNote, open: openAiPanel, toolMode, setToolMode } = useAiPanel();
  const [isEditing, setIsEditing] = useState(false);
  // The editor opens at the place being read, and reading continues where editing stopped.
  const [editorAnchor, setEditorAnchor] = useState<ScrollAnchor | null>(null);
  const readingAnchor = useRef<ScrollAnchor | null>(null);
  useLayoutEffect(() => {
    const anchor = readingAnchor.current;
    if (isEditing || !anchor) return;
    readingAnchor.current = null;
    afterLayout(() => restoreAnchor(document.querySelector("#note-text .study-prose"), anchor));
  }, [isEditing]);
  const save = useSaveSharedNote();
  const unsave = useUnsaveSharedNote();
  const { toast } = useToast();

  const noteId = data?.note.id;
  const noteTitle = data?.note.title;
  const isOwner = data?.role === "owner";
  useEffect(() => {
    if (!noteId || !noteTitle || isOwner) return;
    setActiveNote({ id: noteId, title: noteTitle, shared: true });
    return () => setActiveNote(null);
  }, [noteId, noteTitle, isOwner, setActiveNote]);

  if (data?.role === "owner") return <Navigate to={`/notes/${data.note.id}`} replace />;

  if (isLoading || error || !data) {
    return <Page width="reading">{error ? <Problem error={error} token={token} /> : <LoadingNote />}</Page>;
  }

  const canEdit = data.role === "editor";
  const hasPendingCorrections = findAlterations(data.note.contentMarkdown).length > 0;

  if (isEditing) {
    return (
      <Page width="wide">
        <Suspense fallback={<SkeletonLines lines={6} className="max-w-[46rem]" />}>
          <RichNoteEditor
            content={data.note.contentMarkdown}
            attachments={data.note.attachments}
            onUploadImage={(file) => uploadSharedFigure(token, file)}
            onAutosave={(markdown, { final }) => autosave({ contentMarkdown: markdown }, { prune: final })}
            scrollAnchor={editorAnchor}
            onDone={(saved, anchor) => {
              readingAnchor.current = anchor;
              setIsEditing(false);
              // Loaded again once the last change is stored, so an earlier load can't bring back older text.
              void saved.then((ok) => {
                if (ok) void queryClient.invalidateQueries({ queryKey: ["shared", token] });
                else toast({ title: "Your last changes aren't saved yet", description: "Trying again. Keep this page open until it works.", variant: "destructive" });
              });
            }}
          />
        </Suspense>
      </Page>
    );
  }

  return (
    <Page width="reading">
      <header className="mb-10">
        <h1 className="material-title">{data.note.title}</h1>
        <Meta data={data} />
        <div className="-ml-2.5 mt-3 flex flex-wrap items-center gap-1">
          {!canEdit && <AccessBadge role={data.role} />}
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              if (toolMode === "quiz") setToolMode("none");
              openAiPanel();
            }}
          >
            <MessagesSquare /> Study with assistant
          </Button>
          {canEdit && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setEditorAnchor(captureAnchor(document.querySelector("#note-text .study-prose")));
                setIsEditing(true);
              }}
              disabled={hasPendingCorrections}
              title={hasPendingCorrections ? "The owner has AI corrections to accept or reject first" : "Edit this note"}
            >
              <Pencil /> Edit
            </Button>
          )}
          {data.saved ? (
            <Button
              variant="ghost"
              size="sm"
              disabled={unsave.isPending}
              title="Take it out of your notes list. The link keeps working."
              onClick={() =>
                unsave.mutate(data.note.id, {
                  onSuccess: () => toast({ title: "Removed from your notes" }),
                  onError: (err) => toast({ title: "Couldn't remove it", description: getErrorMessage(err), variant: "destructive" }),
                })
              }
            >
              <BookmarkMinus /> Remove from my notes
            </Button>
          ) : (
            <Button
              variant="ghost"
              size="sm"
              disabled={save.isPending}
              title="List it with your own notes. It stays the owner's note and shows only what they share."
              onClick={() =>
                save.mutate(token, {
                  onSuccess: () => toast({ title: "Added to your notes", description: "It stays the owner's note and shows only what they share." }),
                  onError: (err) => toast({ title: "Couldn't add it", description: getErrorMessage(err), variant: "destructive" }),
                })
              }
            >
              <BookmarkPlus /> Add to my notes
            </Button>
          )}
        </div>
        {canEdit && data.published && (
          <p className="mt-3 text-[0.8125rem] text-fg-faint">
            You're editing the latest version. Viewers see version {data.published.version} until the owner publishes your changes.
          </p>
        )}
        {!canEdit && (
          <p className="mt-3 text-[0.8125rem] text-fg-faint">
            <Sparkles className="mr-1 inline size-3.5 align-[-2px]" />
            You can read this note and study it with the assistant. To change it, ask the owner to make you an editor.
          </p>
        )}
      </header>
      <NoteBody data={data} />
      {/* Your own study of it (time, sessions, quizzes), counted like your own notes, added to your list or not. */}
      <div className="mt-16">
        <NoteStatsSection noteId={data.note.id} />
      </div>
    </Page>
  );
}
