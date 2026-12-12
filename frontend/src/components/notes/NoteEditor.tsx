import { CircleHelp, ImagePlus } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { NoteInput } from "@/api/notes";
import { getErrorMessage } from "@/api/client";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Segmented } from "@/components/ui/segmented";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useClassSessions } from "@/hooks/useClassSessions";
import { useAutosave } from "@/hooks/useAutosave";
import { usePauseRefresh } from "@/hooks/usePauseRefresh";
import { useSubjects } from "@/hooks/useSubjects";
import { useT } from "@/i18n";
import { useCloseOnBack } from "@/lib/closeOnBack";
import { formatDateLong } from "@/lib/date";
import { serializeFigure, emptyFigure } from "@/lib/figure/spec";
import { cn } from "@/lib/utils";
import type { Attachment } from "@/types";
import { CopyPromptButton } from "./CopyPromptButton";
import { NOTE_GUIDE_TIP, NoteGuide } from "./NoteGuides";
import { usePreferences } from "@/hooks/usePreferences";
import { SaveStatus } from "./SaveStatus";
import { MarkdownRenderer } from "./MarkdownRenderer";

export interface NoteEditorValues extends NoteInput {}

interface NoteEditorProps {
  heading: string;
  initialValues: NoteEditorValues;
  /** Creating a note: the editor has a button that saves it. Not used with `onAutosave`. */
  onSubmit?: (values: NoteEditorValues) => void;
  onCancel?: () => void;
  /**
   * Editing a saved note: the editor saves as you type (hooks/useAutosave.ts) and has no Save or
   * Cancel. Receives only the fields that changed (and the text, when the editor is closing).
   */
  onAutosave?: (changes: Partial<NoteEditorValues>, info: { final: boolean }) => Promise<void>;
  /** The editor was closed with Done or Back (after everything was saved). */
  onDone?: () => void;
  isSubmitting?: boolean;
  submitLabel?: string;
  error?: string | null;
  /** The editor is a mode of a page: the system Back closes it (asking about unsaved changes when creating). */
  closeOnBack?: boolean;
  /** Stores a picture for the note and returns it. Absent for a note that isn't saved yet. */
  onUploadImage?: (file: File) => Promise<Attachment>;
  /** A new note: the guide to making one with an AI opens by itself the first time. */
  firstTimeGuide?: boolean;
}

type ViewMode = "write" | "split" | "preview";

// Writing a note is mostly pasting Markdown that ChatGPT or Claude produced from photos or
// PDFs of handwritten notes, then checking it. So: a large title, the few details that file
// the note, and a big Markdown field with a live preview beside it on wide screens. The save
// bar stays pinned to the top while scrolling a long note.
export function NoteEditor({ heading, initialValues, onSubmit, onCancel, onAutosave, onDone, isSubmitting, submitLabel, error, closeOnBack, onUploadImage, firstTimeGuide }: NoteEditorProps) {
  const { common: tc, notes: { editor: t, noteGuide: tg } } = useT();
  // The guide to making a note from handwritten notes with an AI: by itself the first time, then from its button.
  const { isTipDismissed, dismissTip } = usePreferences();
  const [guideOpen, setGuideOpen] = useState(() => Boolean(firstTimeGuide) && !isTipDismissed(NOTE_GUIDE_TIP));
  const live = Boolean(onAutosave);
  const [values, setValues] = useState<NoteEditorValues>(initialValues);
  usePauseRefresh();
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const dirty = JSON.stringify(values) !== JSON.stringify(initialValues);

  // Live saving. `read` and `save` are called later, from timers, so they look at the latest values.
  const latestValues = useRef(values);
  useEffect(() => {
    latestValues.current = values;
  });
  const autosave = useAutosave<NoteEditorValues>({
    initial: initialValues,
    read: () => {
      const v = latestValues.current;
      return v.title.trim() && v.subjectId && v.date ? v : null;
    },
    isEqual: (a, b) =>
      a.title === b.title && a.subjectId === b.subjectId && a.sessionId === b.sessionId && a.date === b.date && a.contentMarkdown === b.contentMarkdown,
    save: (next, { final, previous }) => {
      const changes: Partial<NoteEditorValues> = {};
      if (next.title !== previous.title) changes.title = next.title;
      if (next.subjectId !== previous.subjectId) changes.subjectId = next.subjectId;
      if (next.sessionId !== previous.sessionId) changes.sessionId = next.sessionId;
      if (next.date !== previous.date) changes.date = next.date;
      // When closing, the text goes along so the server can tidy up pictures it no longer uses.
      if (next.contentMarkdown !== previous.contentMarkdown || final) changes.contentMarkdown = next.contentMarkdown;
      return onAutosave ? onAutosave(changes, { final }) : Promise.resolve();
    },
  });
  const [closing, setClosing] = useState(false);
  async function finish() {
    if (closing) return;
    setClosing(true);
    const saved = await autosave.flush(true);
    setClosing(false);
    if (saved) onDone?.();
  }
  // One change to the fields: shown at once, and saved after a moment (sooner for a pick from a list).
  function change(update: (v: NoteEditorValues) => NoteEditorValues, quick = false) {
    setValues(update);
    if (live) autosave.notify(quick ? 250 : undefined);
  }

  // Editing inside a page (closeOnBack): the system Back leaves the editor. Live saving saves and
  // closes; creating a note asks first when there are unsaved changes.
  useCloseOnBack(Boolean(closeOnBack && (live || onCancel)), () => {
    if (live) {
      void finish();
      return false;
    }
    if (!dirty) return void onCancel?.();
    setConfirmDiscard(true);
    return false;
  });
  const [view, setView] = useState<ViewMode>(() => (window.matchMedia("(min-width: 1200px)").matches ? "split" : "write"));
  const titleRef = useRef<HTMLTextAreaElement>(null);
  // Where the cursor was last in the Markdown field (null until it has been used): where a picture goes.
  const caretRef = useRef<number | null>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const [imageBusy, setImageBusy] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const { data: subjects } = useSubjects();
  const { data: sessions } = useClassSessions(values.subjectId ? { subjectId: values.subjectId } : {});
  const selectedSubjectName = subjects?.find((s) => s.id === values.subjectId)?.name;

  // The title field wraps like a heading; grow it to fit instead of scrolling.
  useLayoutEffect(() => {
    const el = titleRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [values.title]);

  // Uploads a picture and writes its figure block into the text at the cursor.
  async function insertImage(file: File) {
    if (!onUploadImage) return;
    setImageBusy(true);
    setImageError(null);
    try {
      const attachment = await onUploadImage(file);
      const block = serializeFigure({ ...emptyFigure(), image: attachment.id });
      change((v) => {
        const at = Math.min(caretRef.current ?? v.contentMarkdown.length, v.contentMarkdown.length);
        const before = v.contentMarkdown.slice(0, at);
        const after = v.contentMarkdown.slice(at);
        const lead = before && !before.endsWith("\n\n") ? (before.endsWith("\n") ? "\n" : "\n\n") : "";
        const trail = after && !after.startsWith("\n\n") ? (after.startsWith("\n") ? "\n" : "\n\n") : "\n";
        return { ...v, contentMarkdown: `${before}${lead}${block}${trail}${after}` };
      });
    } catch (err) {
      setImageError(getErrorMessage(err, t.pictureFailed));
    } finally {
      setImageBusy(false);
    }
  }

  const canSubmit = values.title.trim().length > 0 && values.subjectId && values.date;
  const missing = !values.title.trim() ? t.missingTitle : !values.subjectId ? t.missingSubject : !values.date ? t.missingDate : null;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (live) void finish();
        else if (canSubmit) onSubmit?.(values);
      }}
    >
      <div className="sticky top-0 z-20 -mx-5 -mt-6 mb-8 flex items-center gap-3 border-b border-rule bg-canvas px-5 py-3 sm:-mx-8 sm:px-8 lg:-mx-12 lg:-mt-11 lg:px-12">
        <p className="min-w-0 flex-1 truncate text-sm font-medium text-fg-muted">{heading}</p>
        {live ? (
          <>
            <SaveStatus status={autosave.status} blockedHint={missing ?? undefined} onRetry={() => void autosave.flush()} className="shrink-0" />
            <Button type="submit" size="sm" disabled={closing}>
              {closing ? t.saving : t.done}
            </Button>
          </>
        ) : (
          <>
            {error ? (
              <p role="alert" className="hidden truncate text-[0.8125rem] text-bad sm:block">
                {error}
              </p>
            ) : (
              missing && <p className="hidden text-[0.8125rem] text-fg-faint md:block">{missing}</p>
            )}
            {onCancel && (
              <Button type="button" variant="ghost" size="sm" onClick={onCancel} disabled={isSubmitting}>
                {tc.cancel}
              </Button>
            )}
            <Button type="submit" size="sm" disabled={!canSubmit || isSubmitting}>
              {isSubmitting ? t.saving : (submitLabel ?? tc.save)}
            </Button>
          </>
        )}
      </div>
      {error && (
        <p role="alert" className="-mt-4 mb-6 text-sm text-bad sm:hidden">
          {error}
        </p>
      )}

      <div className="max-w-[46rem]">
        <label htmlFor="note-title" className="sr-only">
          {t.titleLabel}
        </label>
        <textarea
          id="note-title"
          rows={1}
          placeholder={t.titlePlaceholder}
          value={values.title}
          ref={titleRef}
          onChange={(e) => change((v) => ({ ...v, title: e.target.value.replace(/\n/g, " ") }))}
          required
          className="material-title block w-full resize-none overflow-hidden bg-transparent placeholder:text-fg-faint/70 focus:outline-none"
        />

        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Field label={t.subject}>
            <Select value={values.subjectId || undefined} onValueChange={(subjectId) => change((v) => ({ ...v, subjectId, sessionId: null }), true)}>
              <SelectTrigger aria-label={t.subject}>
                <SelectValue placeholder={t.chooseSubject} />
              </SelectTrigger>
              <SelectContent>
                {subjects?.map((subject) => (
                  <SelectItem key={subject.id} value={subject.id}>
                    {subject.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>

          <Field label={t.date} htmlFor="note-date">
            <Input id="note-date" type="date" value={values.date} onChange={(e) => change((v) => ({ ...v, date: e.target.value }), true)} required />
          </Field>

          <Field label={t.classSession}>
            <Select
              value={values.sessionId || "none"}
              onValueChange={(sessionId) => change((v) => ({ ...v, sessionId: sessionId === "none" ? null : sessionId }), true)}
              disabled={!values.subjectId}
            >
              <SelectTrigger aria-label={t.classSession}>
                <SelectValue placeholder={t.none} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">{t.none}</SelectItem>
                {sessions?.map((session) => (
                  <SelectItem key={session.id} value={session.id}>
                    {session.title || formatDateLong(session.date)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        </div>
      </div>

      <div className="mt-10">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <Segmented
            label={t.viewLabel}
            size="sm"
            value={view}
            onChange={setView}
            options={[
              { value: "write", label: t.viewMarkdown },
              { value: "split", label: t.viewSplit },
              { value: "preview", label: t.viewPreview },
            ]}
            className="[&>button:nth-child(2)]:hidden @4xl:[&>button:nth-child(2)]:block"
          />
          <div className="flex items-center gap-1">
            <input
              ref={imageInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void insertImage(file);
              }}
            />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={!onUploadImage || imageBusy}
              title={onUploadImage ? t.pictureTitle : t.pictureSaveFirst}
              onClick={() => imageInputRef.current?.click()}
            >
              <ImagePlus /> {imageBusy ? t.uploading : t.picture}
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => setGuideOpen(true)} title={tg.button}>
              <CircleHelp /> {tg.button}
            </Button>
            <CopyPromptButton subjectName={selectedSubjectName} className="-mr-2" />
            <NoteGuide open={guideOpen} onOpenChange={setGuideOpen} onDone={() => dismissTip(NOTE_GUIDE_TIP)} required={!isTipDismissed(NOTE_GUIDE_TIP)} />
          </div>
        </div>
        {imageError && (
          <p role="alert" className="mb-3 text-[0.8125rem] text-bad">
            {imageError}
          </p>
        )}

        {!values.contentMarkdown.trim() && view !== "preview" && (
          <p className="mb-3 max-w-[46rem] text-[0.8125rem] leading-relaxed text-fg-faint">
            {t.pasteHint}
          </p>
        )}

        <div className={cn("grid gap-4", view === "split" ? "@4xl:grid-cols-2" : "grid-cols-1", view !== "split" && "max-w-[46rem]")}>
          {view !== "preview" && (
            <textarea
              onSelect={(e) => {
                caretRef.current = e.currentTarget.selectionStart;
              }}
              aria-label={t.contentLabel}
              placeholder={t.contentPlaceholder}
              value={values.contentMarkdown}
              onChange={(e) => change((v) => ({ ...v, contentMarkdown: e.target.value }))}
              spellCheck
              className="min-h-[60vh] w-full resize-y rounded-md border border-rule-strong bg-panel px-4 py-3.5 font-mono text-[0.8125rem] leading-[1.7] text-fg transition-colors placeholder:text-fg-faint hover:border-fg-faint/60 focus-visible:border-accent focus-visible:outline-none"
            />
          )}
          {view !== "write" && (
            <div className={cn("min-h-[60vh] rounded-md border border-rule px-5 py-4 sm:px-7 sm:py-6", view === "split" && "@4xl:max-h-[75vh] @4xl:overflow-y-auto")}>
              <MarkdownRenderer content={values.contentMarkdown} emptyLabel={t.previewEmpty} />
            </div>
          )}
        </div>
      </div>
      <ConfirmDialog
        open={confirmDiscard}
        onOpenChange={setConfirmDiscard}
        title={t.discardTitle}
        description={t.discardDescription}
        confirmLabel={t.discard}
        onConfirm={() => {
          setConfirmDiscard(false);
          onCancel?.();
        }}
      />
    </form>
  );
}
