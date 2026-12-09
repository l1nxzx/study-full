import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { getErrorMessage } from "@/api/client";
import { FigureEditDialog } from "@/components/notes/figure/FigureEditDialog";
import { NoteAssetsProvider } from "@/components/notes/figure/NoteAssets";
import { SaveStatus } from "@/components/notes/SaveStatus";
import { EditorToolbar } from "@/components/notes/rich-editor/EditorToolbar";
import { InlineError } from "@/components/shared/EmptyState";
import { Button } from "@/components/ui/button";
import { useAutosave } from "@/hooks/useAutosave";
import { useT } from "@/i18n";
import { usePauseRefresh } from "@/hooks/usePauseRefresh";
import { useCloseOnBack } from "@/lib/closeOnBack";
import { emptyFigure, FIGURE_BLOCK_PATTERN } from "@/lib/figure/spec";
import { buildRichEditorExtensions } from "@/lib/richEditor/extensions";
import { markdownToTiptap } from "@/lib/richEditor/markdownToTiptap";
import { tiptapToMarkdown } from "@/lib/richEditor/tiptapToMarkdown";
import type { TiptapNode } from "@/lib/richEditor/markdownToTiptap";
import { PROSE_CLASSES } from "@/lib/proseClasses";
import { afterLayout, captureAnchor, restoreAnchor, type ScrollAnchor } from "@/lib/scrollAnchor";
import { cn } from "@/lib/utils";
import type { Attachment } from "@/types";

interface RichNoteEditorProps {
  /** The note's text when the editor opens. */
  content: string;
  /** Stores the text. Called by live saving, a few times while typing goes on and once as the editor closes. */
  onAutosave: (markdown: string, info: { final: boolean }) => Promise<void>;
  /**
   * The editor was closed. It closes at once: `saved` settles when everything typed has been stored
   * (true) or a save failed (false; it keeps trying in the background). `anchor` is the place in the
   * text that was at the top of the screen, so the reading view can open there.
   */
  onDone: (saved: Promise<boolean>, anchor: ScrollAnchor | null) => void;
  /** Where to open: the place in the text that was at the top of the screen (lib/scrollAnchor.ts). */
  scrollAnchor?: ScrollAnchor | null;
  /** The note's files, so its pictures can be shown. */
  attachments?: Attachment[];
  /** Stores a picture for the note and returns it. Without it, pictures can't be added. */
  onUploadImage?: (file: File) => Promise<Attachment>;
}

// A true WYSIWYG surface for editing just a note's content (title/subject/date stay in
// the existing NoteEditor's raw-text "Edit" flow) - converts this app's Markdown into a
// Tiptap document on open and back as it is saved. See lib/richEditor/ for the bidirectional
// conversion and the custom callout/highlight/math/figure node types.
//
// Changes are saved as you make them (hooks/useAutosave.ts): after a moment of stillness, and
// when you leave. Done closes the editor at once; what was typed last is still sent (after a save
// already on its way, if there is one), and nothing is sent when everything is already stored. The note keeps its reading typography while being formatted;
// only the toolbar, pinned to the top of the page, says you're editing.
// The ids of the pictures a note's Markdown shows (`image: <id>` lines of its figures).
function pictureIds(markdown: string): string[] {
  return [...markdown.matchAll(/^[ \t]*image:[ \t]*(\S+)/gim)].map((m) => m[1]);
}

function RichNoteEditor({ content, onAutosave, onDone, attachments = [], onUploadImage, scrollAnchor }: RichNoteEditorProps) {
  const t = useT();
  const extensions = useMemo(() => buildRichEditorExtensions(), []);
  // The note changes under us as it is saved; the editor holds its own text from here on.
  const [initialDoc] = useState(() => markdownToTiptap(content));
  usePauseRefresh();

  // Declared before the editor, so when this goes away it saves the editor's text before the editor is torn down.
  const editorRef = useRef<Editor | null>(null);
  // The note as the editor writes it back. It can differ from the stored text in ways that don't
  // matter (spacing, a final line break), so changes are measured against this, not `content`:
  // otherwise opening and closing the editor would save the note though nothing was changed.
  const [opened] = useState(() => tiptapToMarkdown(initialDoc as TiptapNode));
  const lastRead = useRef(opened);
  const autosave = useAutosave<string>({
    initial: opened,
    read: () => {
      const current = editorRef.current;
      if (current && !current.isDestroyed) lastRead.current = tiptapToMarkdown(current.getJSON() as TiptapNode);
      return lastRead.current;
    },
    save: (markdown, info) => onAutosave(markdown, { final: info.final }),
    // Closing only needs a request of its own when a picture was taken out (the server then deletes
    // its file); otherwise the live saves already stored everything.
    finalNeeded: (markdown, start) => pictureIds(start).some((id) => !markdown.includes(id)),
  });
  const toolbarRef = useRef<HTMLDivElement>(null);
  const closedRef = useRef(false);
  function finish() {
    if (closedRef.current) return;
    closedRef.current = true;
    // Read the text now, while the editor is still here: a save already on its way sends the
    // rest after it finishes, from this copy.
    const current = editorRef.current;
    if (current && !current.isDestroyed) lastRead.current = tiptapToMarkdown(current.getJSON() as TiptapNode);
    const anchor = captureAnchor(document.querySelector(".ProseMirror"), toolbarRef.current?.offsetHeight ?? 0);
    onDone(autosave.flush(true), anchor);
  }
  // Back leaves the editor like Done; if saving fails it stays open.
  useCloseOnBack(true, () => {
    void finish();
    return false;
  });

  // Pictures uploaded in this session show at once, before the note has been loaded again.
  const [uploaded, setUploaded] = useState<Attachment[]>([]);
  const knownAttachments = useMemo(() => {
    const ids = new Set(attachments.map((a) => a.id));
    return [...attachments, ...uploaded.filter((a) => !ids.has(a.id))];
  }, [attachments, uploaded]);
  const [imageBusy, setImageBusy] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const [drawingOpen, setDrawingOpen] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  // The editor's paste and drop handlers are created once; they call whatever is current.
  const addImagesRef = useRef<(files: File[], pos?: number) => void>(() => {});

  const editor = useEditor({
    extensions,
    content: initialDoc,
    onUpdate: () => autosave.notify(),
    // The toolbar shows which formats apply at the cursor, so it follows every selection change.
    shouldRerenderOnTransaction: true,
    editorProps: {
      attributes: {
        class: cn(PROSE_CLASSES, "min-h-[50vh] py-2 focus:outline-none"),
      },
      // A picture pasted or dropped into the text becomes a figure.
      handlePaste: (_view, event) => {
        // Text with a ```figure block in it (as ChatGPT or Claude write it) pastes as the figure, not as code text.
        const text = event.clipboardData?.getData("text/plain") ?? "";
        if (text && new RegExp(FIGURE_BLOCK_PATTERN.source, "im").test(text) && editorRef.current) {
          event.preventDefault();
          editorRef.current.chain().focus().insertContent(markdownToTiptap(text).content ?? []).run();
          return true;
        }
        const files = Array.from(event.clipboardData?.files ?? []).filter((f) => f.type.startsWith("image/"));
        if (files.length === 0 || !onUploadImage) return false;
        event.preventDefault();
        addImagesRef.current(files);
        return true;
      },
      handleDrop: (view, event, _slice, moved) => {
        if (moved) return false;
        const files = Array.from(event.dataTransfer?.files ?? []).filter((f) => f.type.startsWith("image/"));
        if (files.length === 0 || !onUploadImage) return false;
        event.preventDefault();
        const at = view.posAtCoords({ left: event.clientX, top: event.clientY });
        addImagesRef.current(files, at?.pos);
        return true;
      },
    },
  });

  async function addImages(files: File[], pos?: number) {
    if (!editor || !onUploadImage) return;
    setImageBusy(true);
    setImageError(null);
    try {
      let at = pos;
      for (const file of files) {
        const attachment = await onUploadImage(file);
        setUploaded((prev) => [...prev, attachment]);
        const chain = editor.chain().focus();
        if (at === undefined) chain.insertFigure({ image: attachment.id }).run();
        else {
          chain.insertContentAt(at, { type: "figure", attrs: { ...emptyFigure(), image: attachment.id } }).run();
          // The next picture goes after this one.
          at = editor.state.selection.to;
        }
      }
    } catch (err) {
      setImageError(getErrorMessage(err, t.editor.richEditor.uploadFailed));
    } finally {
      setImageBusy(false);
    }
  }
  useEffect(() => {
    addImagesRef.current = (files, pos) => void addImages(files, pos);
  });

  useEffect(() => {
    editorRef.current = editor;
  }, [editor]);

  // Open at the place that was being read (once the editor's text is laid out).
  const placed = useRef(false);
  useEffect(() => {
    if (!editor || placed.current || !scrollAnchor) return;
    placed.current = true;
    afterLayout(() => restoreAnchor(document.querySelector(".ProseMirror"), scrollAnchor, toolbarRef.current?.offsetHeight ?? 0));
  }, [editor, scrollAnchor]);

  return (
    <NoteAssetsProvider attachments={knownAttachments}>
    <div>
      <div ref={toolbarRef} className="sticky top-0 z-20 -mx-5 -mt-6 border-b border-rule bg-canvas sm:-mx-8 lg:-mx-12 lg:-mt-11">
        <div className="flex items-center gap-3 px-5 pb-1 pt-3 sm:px-8 lg:px-12">
          <p className="min-w-0 flex-1 truncate text-sm font-medium text-fg-muted">{t.editor.richEditor.formattingThisNote}</p>
          <SaveStatus status={autosave.status} onRetry={() => void autosave.flush()} className="shrink-0" />
          <Button size="sm" onClick={finish} disabled={!editor}>
            {t.editor.richEditor.done}
          </Button>
        </div>
        {editor && (
          <EditorToolbar
            editor={editor}
            onInsertImage={onUploadImage ? () => fileInput.current?.click() : undefined}
            onInsertDrawing={() => setDrawingOpen(true)}
            imageBusy={imageBusy}
          />
        )}
      </div>
      <input
        ref={fileInput}
        type="file"
        multiple
        accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (files.length > 0) void addImages(files);
        }}
      />
      <div className="max-w-[46rem] pt-8">
        <InlineError className="mb-4">{imageError}</InlineError>
        <EditorContent editor={editor} />
      </div>
      <FigureEditDialog
        open={drawingOpen}
        onOpenChange={setDrawingOpen}
        initial={emptyFigure()}
        mode="new"
        onSave={(spec) => {
          editor?.chain().focus().insertFigure(spec).run();
          setDrawingOpen(false);
        }}
      />
    </div>
    </NoteAssetsProvider>
  );
}

export default RichNoteEditor;
