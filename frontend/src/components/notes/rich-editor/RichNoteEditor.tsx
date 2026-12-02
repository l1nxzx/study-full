import { EditorContent, useEditor } from "@tiptap/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { getErrorMessage } from "@/api/client";
import { FigureEditDialog } from "@/components/notes/figure/FigureEditDialog";
import { NoteAssetsProvider } from "@/components/notes/figure/NoteAssets";
import { EditorToolbar } from "@/components/notes/rich-editor/EditorToolbar";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { InlineError } from "@/components/shared/EmptyState";
import { Button } from "@/components/ui/button";
import { usePauseRefresh } from "@/hooks/usePauseRefresh";
import { useCloseOnBack } from "@/lib/closeOnBack";
import { emptyFigure } from "@/lib/figure/spec";
import { buildRichEditorExtensions } from "@/lib/richEditor/extensions";
import { markdownToTiptap } from "@/lib/richEditor/markdownToTiptap";
import { tiptapToMarkdown } from "@/lib/richEditor/tiptapToMarkdown";
import { PROSE_CLASSES } from "@/lib/proseClasses";
import { cn } from "@/lib/utils";
import type { Attachment } from "@/types";

interface RichNoteEditorProps {
  content: string;
  onSave: (markdown: string) => void;
  onCancel: () => void;
  isSaving?: boolean;
  /** The note's files, so its pictures can be shown. */
  attachments?: Attachment[];
  /** Stores a picture for the note and returns it. Without it, pictures can't be added. */
  onUploadImage?: (file: File) => Promise<Attachment>;
}

// A true WYSIWYG surface for editing just a note's content (title/subject/date stay in
// the existing NoteEditor's raw-text "Edit" flow) - converts this app's Markdown into a
// Tiptap document on open and back on Save. See lib/richEditor/ for the bidirectional
// conversion and the custom callout/highlight/math node types.
//
// The note keeps its reading typography while being formatted; only the toolbar, pinned to
// the top of the page, says you're editing.
function RichNoteEditor({ content, onSave, onCancel, isSaving, attachments = [], onUploadImage }: RichNoteEditorProps) {
  const extensions = useMemo(() => buildRichEditorExtensions(), []);
  const initialDoc = useMemo(() => markdownToTiptap(content), [content]);
  const [dirty, setDirty] = useState(false);
  usePauseRefresh();
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  // Formatting is a mode of the note page: the system Back leaves it like Cancel, but asks
  // first when there are unsaved changes.
  useCloseOnBack(true, () => {
    if (!dirty) return void onCancel();
    setConfirmDiscard(true);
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
    onUpdate: () => setDirty(true),
    // The toolbar shows which formats apply at the cursor, so it follows every selection change.
    shouldRerenderOnTransaction: true,
    editorProps: {
      attributes: {
        class: cn(PROSE_CLASSES, "min-h-[50vh] py-2 focus:outline-none"),
      },
      // A picture pasted or dropped into the text becomes a figure.
      handlePaste: (_view, event) => {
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
      setImageError(getErrorMessage(err, "Could not upload the picture"));
    } finally {
      setImageBusy(false);
    }
  }
  useEffect(() => {
    addImagesRef.current = (files, pos) => void addImages(files, pos);
  });

  function handleSave() {
    if (!editor) return;
    onSave(tiptapToMarkdown(editor.getJSON()));
  }

  return (
    <NoteAssetsProvider attachments={knownAttachments}>
    <div>
      <div className="sticky top-0 z-20 -mx-5 -mt-6 border-b border-rule bg-canvas sm:-mx-8 lg:-mx-12 lg:-mt-11">
        <div className="flex items-center gap-3 px-5 pb-1 pt-3 sm:px-8 lg:px-12">
          <p className="min-w-0 flex-1 truncate text-sm font-medium text-fg-muted">Formatting this note</p>
          <Button variant="ghost" size="sm" onClick={onCancel}>
            Cancel
          </Button>
          <Button size="sm" onClick={handleSave} disabled={isSaving || !editor}>
            {isSaving ? "Saving..." : "Save"}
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
      <ConfirmDialog
        open={confirmDiscard}
        onOpenChange={setConfirmDiscard}
        title="Discard your changes?"
        description="Your edits to this note haven't been saved."
        confirmLabel="Discard"
        onConfirm={() => {
          setConfirmDiscard(false);
          onCancel();
        }}
      />
    </div>
    </NoteAssetsProvider>
  );
}

export default RichNoteEditor;
