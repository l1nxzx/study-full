import { formatDistanceToNow } from "date-fns";
import { ArrowLeft, BookOpenText, ChevronDown, ClipboardPen, Eye, History, MessagesSquare, Pencil, Trash2, Type, UserPlus, Wand2 } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { getErrorMessage } from "@/api/client";
import { Page } from "@/components/layout/PageHeader";
import { AiReviewBanner } from "@/components/notes/AiReviewBanner";
import { AiRewriteDialog } from "@/components/notes/AiRewriteDialog";
import { AttachmentList } from "@/components/notes/AttachmentList";
import { NoteAssetsProvider } from "@/components/notes/figure/NoteAssets";
import { NoteStatsSection } from "@/components/stats/EntityStats";
import { MarkdownRenderer } from "@/components/notes/MarkdownRenderer";
import { NoteEditor } from "@/components/notes/NoteEditor";
import { ShareDialog } from "@/components/notes/ShareDialog";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { usePressMenu } from "@/components/shared/PressMenu";
import { InlineError } from "@/components/shared/EmptyState";
import { SubjectLabel } from "@/components/shared/SubjectSwatch";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton, SkeletonLines } from "@/components/ui/skeleton";
import { useAiPanel } from "@/hooks/useAiPanel";
import { useAutosaveNote, useDeleteNote, useNote, useUpdateNote, useUploadAttachment } from "@/hooks/useNotes";
import { useSubject } from "@/hooks/useSubjects";
import { useToast } from "@/hooks/useToast";
import { dateLocale, useT } from "@/i18n";
import { findAdditions, findAlterations, removeAddition, resolveAlteration, resolveAllAlterations } from "@/lib/aiMarkup";
import { formatDateLong, toDate } from "@/lib/date";
import { withoutFigures } from "@/lib/figure/spec";
import { afterLayout, captureAnchor, restoreAnchor, type ScrollAnchor } from "@/lib/scrollAnchor";

// The rich WYSIWYG editor pulls in Tiptap/ProseMirror - lazy-loaded so that bundle only
// ships to users who actually open it, instead of growing the app's main chunk.
const RichNoteEditor = lazy(() => import("@/components/notes/rich-editor/RichNoteEditor"));

function readingMinutes(markdown: string): number {
  const words = withoutFigures(markdown).split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
}

function NotePageSkeleton() {
  return (
    <Page width="reading">
      <Skeleton className="mb-5 h-3 w-24" />
      <Skeleton className="h-8 w-3/4" />
      <Skeleton className="mt-3 h-3 w-48" />
      <SkeletonLines lines={5} className="mt-12" />
      <SkeletonLines lines={4} className="mt-8" />
    </Page>
  );
}

// Where a right click or a long press opens the note's edit menu: blank space, not text, a
// figure or anything that has an action of its own (a long press on text selects it).
const NOT_BLANK = "p, li, h1, h2, h3, h4, h5, h6, pre, code, blockquote, table, a, button, input, textarea, select, label, summary, img, svg, figure, .katex, [contenteditable], [role=menu], [role=dialog], [data-no-press-menu]";
function isBlankSpace(target: EventTarget | null): boolean {
  return target instanceof Element && !target.closest(NOT_BLANK);
}

export function NotePage() {
  const { id } = useParams<{ id: string }>();
  const t = useT();
  const navigate = useNavigate();
  const { data: note, isLoading } = useNote(id);
  const { data: subject } = useSubject(note?.subjectId ?? undefined);
  const updateNote = useUpdateNote();
  const deleteNote = useDeleteNote();
  const uploadAttachment = useUploadAttachment();
  const autosaveNote = useAutosaveNote(id);
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { setActiveNote, toolMode, setToolMode, isOpen: panelOpen, notesRevealed, toggleNotesRevealed, open: openAiPanel } = useAiPanel();

  const [isEditing, setIsEditing] = useState(false);
  const [isRichEditing, setIsRichEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [rewriteOpen, setRewriteOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Right click or long press on blank space: the same actions as the Edit menu, minus Delete.
  const hasPendingCorrections = note ? findAlterations(note.contentMarkdown).length > 0 : false;
  const { menu: blankSpaceMenu, bind: bindBlankSpaceMenu } = usePressMenu(
    [
      { label: t.notes.note.editMarkdown, icon: <Pencil />, onSelect: () => setIsEditing(true) },
      {
        label: hasPendingCorrections ? t.notes.note.formatVisuallyBlocked : t.notes.note.formatVisually,
        icon: <Type />,
        disabled: hasPendingCorrections,
        onSelect: () => openRichEditor(),
      },
      { label: t.notes.note.rewriteWithAi, icon: <Wand2 />, onSelect: () => setRewriteOpen(true) },
      { label: t.notes.note.makeTest, icon: <ClipboardPen />, onSelect: () => navigate(`/tests/new?noteIds=${id}`) },
    ],
    { accept: isBlankSpace }
  );
  const editingMode = isEditing || isRichEditing;
  const hasNote = Boolean(note);
  useEffect(() => {
    // The page scrolls inside <main>, so blank space includes the margins and what is below the note.
    const main = document.getElementById("main");
    if (!main || !hasNote || editingMode) return;
    return bindBlankSpaceMenu(main);
  }, [bindBlankSpaceMenu, hasNote, editingMode]);

  // An editor closed: everything it typed has been saved; load the note afresh once, so the page
  // matches the server (its files, and the housekeeping done as the editor closed).
  function closeEditor() {
    setIsEditing(false);
    setIsRichEditing(false);
    void queryClient.invalidateQueries({ queryKey: ["notes"] });
  }

  // The visual editor opens at the place being read, and reading continues where editing stopped.
  const [editorAnchor, setEditorAnchor] = useState<ScrollAnchor | null>(null);
  const readingAnchor = useRef<ScrollAnchor | null>(null);
  function openRichEditor() {
    setEditorAnchor(captureAnchor(document.querySelector("#note-text .study-prose")));
    setIsRichEditing(true);
  }
  // Done closes the editor at once. The note is loaded again only once the last change is stored
  // (an earlier load could bring back older text); if storing fails, it keeps trying and says so.
  function closeRichEditor(saved: Promise<boolean>, anchor: ScrollAnchor | null) {
    readingAnchor.current = anchor;
    setIsRichEditing(false);
    void saved.then((ok) => {
      if (ok) void queryClient.invalidateQueries({ queryKey: ["notes"] });
      else toast({ title: t.notes.note.notSavedTitle, description: t.notes.note.notSavedDescription, variant: "destructive" });
    });
  }
  useLayoutEffect(() => {
    const anchor = readingAnchor.current;
    if (isRichEditing || !anchor) return;
    readingAnchor.current = null;
    afterLayout(() => restoreAnchor(document.querySelector("#note-text .study-prose"), anchor));
  }, [isRichEditing]);

  // Registers this note as the AI panel's active context (quick actions + chat become
  // scoped to it) for as long as this page is mounted.
  useEffect(() => {
    if (!note) return;
    setActiveNote({ id: note.id, title: note.title });
    return () => setActiveNote(null);
  }, [note?.id, note?.title, setActiveNote]);

  if (isLoading) return <NotePageSkeleton />;

  if (!note) {
    return <Navigate to="/notes" replace />;
  }

  function handleDelete() {
    deleteNote.mutate(note!.id);
    navigate(note!.subjectId ? `/subjects/${note!.subjectId}` : "/notes");
  }

  // Saving shows the changed note at once (the cache is updated before the server answers);
  // if the server refuses, the note goes back and the message says so.
  function saveContent(nextContent: string) {
    setError(null);
    updateNote.mutate(
      { id: note!.id, input: { contentMarkdown: nextContent } },
      { onError: (err) => setError(getErrorMessage(err, t.notes.note.saveFailed)) }
    );
  }

  // A picture for the note's text (not one of the original files it was made from).
  function uploadFigureImage(file: File) {
    return uploadAttachment.mutateAsync({ noteId: note!.id, file, purpose: "figure" });
  }

  function openStudyTools() {
    if (toolMode === "quiz") setToolMode("none");
    openAiPanel();
  }

  // Shared notes: the last change was an editor's (who, and when, link to the history).
  const editedBySomeoneElse = Boolean(note.lastEditedBy && note.lastEditedBy.userId !== note.userId);
  const lastEdited = toDate(note.lastEditedAt ?? note.updatedAt);
  const alterations = findAlterations(note.contentMarkdown);
  const additions = findAdditions(note.contentMarkdown);
  const notesHiddenForQuiz = panelOpen && toolMode === "quiz" && !notesRevealed;

  if (isEditing) {
    return (
      <NoteAssetsProvider attachments={note.attachments}>
      <Page width="wide">
        <NoteEditor
          heading={t.notes.note.editingHeading}
          initialValues={{
            title: note.title,
            subjectId: note.subjectId ?? "",
            sessionId: note.sessionId,
            date: note.date,
            contentMarkdown: note.contentMarkdown,
          }}
          onAutosave={(changes, { final }) => autosaveNote(changes, { prune: final })}
          onDone={closeEditor}
          closeOnBack
          onUploadImage={uploadFigureImage}
        />
      </Page>
      </NoteAssetsProvider>
    );
  }

  if (isRichEditing) {
    return (
      <Page width="wide">
        <Suspense fallback={<SkeletonLines lines={6} className="max-w-[46rem]" />}>
          <RichNoteEditor
            content={note.contentMarkdown}
            attachments={note.attachments}
            onUploadImage={uploadFigureImage}
            onAutosave={(markdown, { final }) => autosaveNote({ contentMarkdown: markdown }, { prune: final })}
            onDone={closeRichEditor}
            scrollAnchor={editorAnchor}
          />
        </Suspense>
      </Page>
    );
  }

  return (
    <NoteAssetsProvider attachments={note.attachments}>
    {blankSpaceMenu}
    <Page width="reading">
      <header className="mb-10">
        <div className="flex items-start gap-1.5">
          <Button variant="ghost" size="icon-sm" className="-ml-2 mt-1.5 shrink-0" asChild>
            <Link to="/notes" aria-label={t.notes.note.allNotes} title={t.notes.note.allNotes}>
              <ArrowLeft />
            </Link>
          </Button>
          <h1 className="material-title min-w-0">{note.title}</h1>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.8125rem] text-fg-muted">
            {subject && (
              <Link to={`/subjects/${subject.id}`} className="min-w-0 rounded-sm transition-colors hover:text-fg">
                <SubjectLabel name={subject.name} color={subject.color} />
              </Link>
            )}
            {subject && <span aria-hidden className="text-fg-faint">·</span>}
            <span>{formatDateLong(note.date)}</span>
            <span aria-hidden className="text-fg-faint">·</span>
            <span>{t.notes.note.readingTime(readingMinutes(note.contentMarkdown))}</span>
            {editedBySomeoneElse && (
              <>
                <span aria-hidden className="text-fg-faint">·</span>
                <Link to={`/notes/${note.id}/history`} className="rounded-sm text-left transition-colors hover:text-fg" title={t.notes.note.seeHistory}>
                  {t.notes.note.editedBy(
                    note.lastEditedBy?.email ?? t.notes.note.someone,
                    lastEdited ? formatDistanceToNow(lastEdited, { addSuffix: true, locale: dateLocale() }) : null
                  )}
                </Link>
              </>
            )}
          </p>

          <div className="-ml-2.5 flex flex-wrap items-center gap-1 sm:ml-0">
            <Button variant="ghost" size="sm" asChild>
              <Link to={`/notes/${note.id}/read`} title={t.notes.note.notebookTitle}>
                <BookOpenText /> {t.notes.note.notebook}
              </Link>
            </Button>
            <Button variant="ghost" size="sm" onClick={openStudyTools}>
              <MessagesSquare /> {t.notes.note.studyWithAssistant}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setShareOpen(true)} title={t.notes.note.shareTitle}>
              <UserPlus /> {t.notes.note.share}
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="sm">
                  <Pencil /> {t.notes.note.edit} <ChevronDown className="!size-3.5 text-fg-faint" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60">
                <DropdownMenuItem onSelect={() => setIsEditing(true)}>
                  <Pencil /> {t.notes.note.editMarkdown}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => openRichEditor()} disabled={hasPendingCorrections}>
                  <Type />
                  <span className="flex-1">
                    {t.notes.note.formatVisually}
                    {hasPendingCorrections && <span className="block text-meta text-fg-faint">{t.notes.note.resolveCorrectionsFirst}</span>}
                  </span>
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setRewriteOpen(true)}>
                  <Wand2 /> {t.notes.note.rewriteWithAi}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => navigate(`/tests/new?noteIds=${note.id}`)}>
                  <ClipboardPen /> {t.notes.note.makeTest}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => navigate(`/notes/${note.id}/history`)}>
                  <History /> {t.notes.note.versionHistory}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onSelect={() => setConfirmDelete(true)}>
                  <Trash2 /> {t.notes.note.deleteNote}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </header>

      <InlineError className="mb-6">{error}</InlineError>

      <AiReviewBanner
        alterationCount={alterations.length}
        additionCount={additions.length}
        isSaving={updateNote.isPending}
        onAcceptAll={() => saveContent(resolveAllAlterations(note.contentMarkdown, "accept"))}
        onRejectAll={() => saveContent(resolveAllAlterations(note.contentMarkdown, "reject"))}
      />

      <article id="note-text" className="relative">
        <MarkdownRenderer
          content={note.contentMarkdown}
          onResolveAlteration={(index, action, manualText) => saveContent(resolveAlteration(note.contentMarkdown, index, action, manualText))}
          onRemoveAddition={(index) => saveContent(removeAddition(note.contentMarkdown, index))}
        />

        {notesHiddenForQuiz && (
          <div className="absolute inset-0 -mx-3 flex min-h-64 items-start justify-center bg-canvas px-3 pt-16">
            <div className="max-w-xs text-center">
              <p className="text-sm font-medium text-fg">{t.notes.note.hiddenTitle}</p>
              <Button size="sm" variant="outline" className="mt-4" onClick={toggleNotesRevealed}>
                <Eye /> {t.notes.note.showNote}
              </Button>
            </div>
          </div>
        )}
      </article>

      <div className="mt-16 space-y-14">
        <AttachmentList noteId={note.id} attachments={note.attachments} />
        <NoteStatsSection noteId={note.id} />
      </div>

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={t.notes.note.deleteTitle}
        description={t.notes.note.deleteDescription}
        confirmLabel={t.notes.note.deleteNote}
        isLoading={deleteNote.isPending}
        onConfirm={handleDelete}
      />

      <ShareDialog open={shareOpen} onOpenChange={setShareOpen} noteId={note.id} noteTitle={note.title} />

      <AiRewriteDialog
        open={rewriteOpen}
        onOpenChange={setRewriteOpen}
        noteId={note.id}
        contentMarkdown={note.contentMarkdown}
        onApply={saveContent}
      />
    </Page>
    </NoteAssetsProvider>
  );
}
