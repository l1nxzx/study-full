import { isNodeSelection, mergeAttributes, Node } from "@tiptap/core";
import { NodeViewWrapper, ReactNodeViewRenderer, type ReactNodeViewProps } from "@tiptap/react";
import { AlignCenter, AlignLeft, AlignRight, GripVertical, Pencil, StretchHorizontal, Trash2 } from "lucide-react";
import { useMemo, useState, type CSSProperties } from "react";
import { FigureContent } from "@/components/notes/figure/Figure";
import { FigureEditDialog } from "@/components/notes/figure/FigureEditDialog";
import { NO_TEST_TITLE } from "@/lib/aiMarkup";
import {
  DEFAULT_WIDTH,
  emptyFigure,
  normalizeFigure,
  parseFigure,
  serializeFigureBody,
  type FigureAlign,
  type FigureSpec,
} from "@/lib/figure/spec";
import { cn } from "@/lib/utils";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    figure: {
      /** Puts a figure (a drawing or an uploaded picture) in the note at the cursor. */
      insertFigure: (spec?: Partial<FigureSpec>) => ReturnType;
    };
  }
}

const ALIGN_BUTTONS: { value: FigureAlign; label: string; icon: typeof AlignLeft }[] = [
  { value: "left", label: "Float left, text on the right", icon: AlignLeft },
  { value: "right", label: "Float right, text on the left", icon: AlignRight },
  { value: "center", label: "Own row, centred", icon: AlignCenter },
  { value: "full", label: "Own row, full width", icon: StretchHorizontal },
];

function FigureNodeView({ node, updateAttributes, deleteNode, selected }: ReactNodeViewProps) {
  const spec = useMemo(() => normalizeFigure(node.attrs), [node.attrs]);
  const [editing, setEditing] = useState(false);

  function setAlign(align: FigureAlign) {
    // The width follows the layout until you've chosen your own.
    const width = spec.width === DEFAULT_WIDTH[spec.align] ? DEFAULT_WIDTH[align] : spec.width;
    updateAttributes({ align, width });
  }

  return (
    <NodeViewWrapper
      className="study-figure group"
      data-align={spec.align}
      data-labeled={spec.labels.length > 0 ? "" : undefined}
      data-selected={selected ? "" : undefined}
      data-no-test={spec.noTest ? "" : undefined}
      title={spec.noTest ? NO_TEST_TITLE : undefined}
      style={{ "--fig-w": `${spec.width}%` } as CSSProperties}
      onDoubleClick={() => setEditing(true)}
    >
      <FigureContent spec={spec} />

      <div
        contentEditable={false}
        className={cn(
          "absolute right-1 top-1 z-10 flex gap-0.5 rounded-md border border-rule bg-raised p-0.5 shadow-sm transition-opacity",
          "opacity-0 focus-within:opacity-100 group-hover:opacity-100 group-data-[selected]:opacity-100"
        )}
      >
        <span
          data-drag-handle
          title="Drag to move the figure"
          className="flex size-7 cursor-grab items-center justify-center rounded-sm text-fg-faint hover:text-fg"
        >
          <GripVertical className="size-3.5" />
        </span>
        {ALIGN_BUTTONS.map(({ value, label, icon: Icon }) => (
          <button
            key={value}
            type="button"
            title={label}
            aria-label={label}
            aria-pressed={spec.align === value}
            onClick={() => setAlign(value)}
            className={cn(
              "flex size-7 items-center justify-center rounded-sm text-fg-muted transition-colors hover:bg-tint hover:text-fg",
              spec.align === value && "bg-accent/12 text-accent"
            )}
          >
            <Icon className="size-3.5" />
          </button>
        ))}
        <span aria-hidden className="mx-0.5 my-1 w-px bg-rule" />
        <button
          type="button"
          title="Edit the figure"
          aria-label="Edit the figure"
          onClick={() => setEditing(true)}
          className="flex size-7 items-center justify-center rounded-sm text-fg-muted transition-colors hover:bg-tint hover:text-fg"
        >
          <Pencil className="size-3.5" />
        </button>
        <button
          type="button"
          title="Delete the figure"
          aria-label="Delete the figure"
          onClick={deleteNode}
          className="flex size-7 items-center justify-center rounded-sm text-fg-muted transition-colors hover:bg-bad/10 hover:text-bad"
        >
          <Trash2 className="size-3.5" />
        </button>
      </div>

      <FigureEditDialog
        open={editing}
        onOpenChange={setEditing}
        initial={spec}
        mode="edit"
        onSave={(next) => {
          updateAttributes({ ...next });
          setEditing(false);
        }}
      />
    </NodeViewWrapper>
  );
}

// A drawing or picture with labels, placed in the text. It is an atom (one unit to select, drag
// and delete) whose settings live in its attributes; tiptapToMarkdown.ts writes it back as a
// ```figure block (lib/figure/spec.ts). Whether it floats or sits on its own row is decided by
// CSS from its align attribute, so the same markup serves the editor and the read view.
export const FigureNode = Node.create({
  name: "figure",
  group: "block",
  atom: true,
  draggable: true,
  selectable: true,

  addAttributes() {
    const fresh = emptyFigure();
    return {
      align: { default: fresh.align, rendered: false },
      width: { default: fresh.width, rendered: false },
      caption: { default: fresh.caption, rendered: false },
      alt: { default: fresh.alt, rendered: false },
      image: { default: fresh.image, rendered: false },
      svg: { default: fresh.svg, rendered: false },
      labels: { default: fresh.labels, rendered: false },
    };
  },

  // Copying a figure inside the editor carries it as the same text the note stores.
  parseHTML() {
    return [
      {
        tag: "figure[data-figure]",
        getAttrs: (element) => {
          const spec = parseFigure((element as HTMLElement).getAttribute("data-figure") ?? "");
          return spec ?? false;
        },
      },
    ];
  },

  renderHTML({ node, HTMLAttributes }) {
    return ["figure", mergeAttributes(HTMLAttributes, { "data-figure": serializeFigureBody(normalizeFigure(node.attrs)) })];
  },

  addNodeView() {
    return ReactNodeViewRenderer(FigureNodeView);
  },

  addCommands() {
    return {
      insertFigure:
        (spec) =>
        ({ commands, state }) => {
          const content = { type: this.name, attrs: { ...emptyFigure(), ...spec } };
          // With a block selected (another figure, say) a plain insert would replace it.
          const { selection } = state;
          return isNodeSelection(selection) ? commands.insertContentAt(selection.to, content) : commands.insertContent(content);
        },
    };
  },
});
