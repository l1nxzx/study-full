import { isNodeSelection, mergeAttributes, Node } from "@tiptap/core";
import { NodeViewWrapper, ReactNodeViewRenderer, type ReactNodeViewProps } from "@tiptap/react";
import { AlignCenter, AlignLeft, AlignRight, GripVertical, Pencil, SlidersHorizontal, StretchHorizontal, Trash2 } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import { FigureContent } from "@/components/notes/figure/Figure";
import { FigureEditDialog } from "@/components/notes/figure/FigureEditDialog";
import { FigureStyleControls } from "@/components/notes/figure/FigureStyleControls";
import { NO_TEST_TITLE } from "@/lib/aiMarkup";
import {
  clampWidth,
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
  const [styleOpen, setStyleOpen] = useState(false);
  // The width while the corner is being dragged; the note changes once, when it is let go.
  const [dragWidth, setDragWidth] = useState<number | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const abortResize = useRef<(() => void) | null>(null);
  const panelId = useId().replace(/[^A-Za-z0-9]/g, "");

  // A full-width figure made narrower becomes a centred one.
  const shown: FigureSpec =
    dragWidth === null ? spec : { ...spec, width: dragWidth, align: spec.align === "full" && dragWidth < 100 ? "center" : spec.align };

  // A drag in progress ends if the figure is removed.
  useEffect(() => () => abortResize.current?.(), []);

  useEffect(() => {
    if (!styleOpen) return;
    const close = (e: PointerEvent) => {
      const target = e.target as HTMLElement;
      if (!panelRef.current?.contains(target) && !target.closest("[data-figure-style-toggle]")) setStyleOpen(false);
    };
    const escape = (e: KeyboardEvent) => e.key === "Escape" && setStyleOpen(false);
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", escape);
    };
  }, [styleOpen]);

  function setAlign(align: FigureAlign) {
    // The width follows the layout until you've chosen your own.
    const width = spec.width === DEFAULT_WIDTH[spec.align] ? DEFAULT_WIDTH[align] : spec.width;
    updateAttributes({ align, width });
  }

  // Dragging the corner changes the width (a share of the text column). The handle is on the
  // side the figure grows towards: the left corner of a right-floated figure, the right one
  // otherwise. A centred figure grows on both sides, so it follows the pointer at half the pace.
  //
  // The drag listens on the window and ends in every way it can end: the button is released
  // (anywhere, even outside the window), the pointer is cancelled, the window loses focus, or the
  // component goes away. A move with the button no longer held ends it too, so a release that the
  // browser never reported can't leave the figure following the mouse. Escape puts the width back.
  function startResize(e: ReactPointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const handle = e.currentTarget;
    const columnWidth = handle.closest(".study-figure")?.parentElement?.clientWidth ?? 0;
    if (columnWidth < 1) return;

    abortResize.current?.();
    const { pointerId, clientX: startX } = e;
    const startWidth = spec.width;
    const direction = spec.align === "right" ? -1 : spec.align === "center" ? 2 : 1;
    const becomesCentred = spec.align === "full";
    const controller = new AbortController();
    const { signal } = controller;
    let latest = startWidth;
    let frame = 0;

    const body = document.body;
    const previous = { cursor: body.style.cursor, userSelect: body.style.userSelect };
    body.style.cursor = spec.align === "right" ? "nesw-resize" : "nwse-resize";
    body.style.userSelect = "none";
    try {
      handle.setPointerCapture(pointerId);
    } catch {
      // The pointer is already gone; the window listeners still end the drag.
    }

    const end = (commit: boolean) => {
      controller.abort();
      cancelAnimationFrame(frame);
      abortResize.current = null;
      body.style.cursor = previous.cursor;
      body.style.userSelect = previous.userSelect;
      setDragWidth(null);
      if (commit && latest !== startWidth) updateAttributes(becomesCentred && latest < 100 ? { width: latest, align: "center" } : { width: latest });
    };
    abortResize.current = () => end(false);

    window.addEventListener(
      "pointermove",
      (ev) => {
        if (ev.pointerId !== pointerId) return;
        if (ev.pointerType === "mouse" && (ev.buttons & 1) === 0) return end(true);
        latest = clampWidth(startWidth + (direction * (ev.clientX - startX) * 100) / columnWidth);
        if (!frame) {
          frame = requestAnimationFrame(() => {
            frame = 0;
            setDragWidth(latest);
          });
        }
      },
      { signal }
    );
    window.addEventListener("pointerup", (ev) => ev.pointerId === pointerId && end(true), { signal });
    window.addEventListener("pointercancel", (ev) => ev.pointerId === pointerId && end(true), { signal });
    window.addEventListener("blur", () => end(true), { signal });
    window.addEventListener("keydown", (ev) => ev.key === "Escape" && end(false), { signal });
    // The figure itself can be dragged elsewhere; while resizing, that must not start.
    document.addEventListener("dragstart", (ev) => ev.preventDefault(), { capture: true, signal });
    document.addEventListener("selectstart", (ev) => ev.preventDefault(), { capture: true, signal });
    setDragWidth(startWidth);
  }

  const reveal = "opacity-0 focus-within:opacity-100 group-hover:opacity-100 group-data-[selected]:opacity-100";
  const toolButton = "flex size-7 items-center justify-center rounded-sm text-fg-muted transition-colors hover:bg-tint hover:text-fg";

  return (
    <NodeViewWrapper
      className="study-figure group"
      data-align={shown.align}
      data-labeled={spec.labels.length > 0 ? "" : undefined}
      data-selected={selected ? "" : undefined}
      data-no-test={spec.noTest ? "" : undefined}
      title={spec.noTest ? NO_TEST_TITLE : undefined}
      style={{ "--fig-w": `${shown.width}%` } as CSSProperties}
      onDoubleClick={() => setEditing(true)}
    >
      <FigureContent spec={shown} />

      <div
        contentEditable={false}
        className={cn(
          "absolute right-1 top-1 z-10 flex gap-0.5 rounded-md border border-rule bg-raised p-0.5 shadow-sm transition-opacity",
          reveal,
          styleOpen && "opacity-100"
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
            className={cn(toolButton, spec.align === value && "bg-accent/12 text-accent")}
          >
            <Icon className="size-3.5" />
          </button>
        ))}
        <span aria-hidden className="mx-0.5 my-1 w-px bg-rule" />
        {spec.labels.length > 0 && (
          <button
            type="button"
            data-figure-style-toggle
            title="Size and colour of the labels and arrows"
            aria-label="Size and colour of the labels and arrows"
            aria-expanded={styleOpen}
            onClick={() => setStyleOpen((open) => !open)}
            className={cn(toolButton, styleOpen && "bg-accent/12 text-accent")}
          >
            <SlidersHorizontal className="size-3.5" />
          </button>
        )}
        <button type="button" title="Edit the figure" aria-label="Edit the figure" onClick={() => setEditing(true)} className={toolButton}>
          <Pencil className="size-3.5" />
        </button>
        <button
          type="button"
          title="Delete the figure"
          aria-label="Delete the figure"
          onClick={deleteNode}
          className={cn(toolButton, "hover:bg-bad/10 hover:text-bad")}
        >
          <Trash2 className="size-3.5" />
        </button>
      </div>

      {styleOpen && (
        <div
          ref={panelRef}
          contentEditable={false}
          role="group"
          aria-label="Label and arrow style"
          className={cn(
            "absolute top-full z-20 mt-2 w-64 max-w-[calc(100vw-2rem)] rounded-md border border-rule bg-raised p-3 font-sans shadow-md",
            // Below the figure, so its changes stay in view while you adjust them.
            spec.align === "left" ? "left-0" : "right-0"
          )}
        >
          <FigureStyleControls spec={spec} idPrefix={`fig-${panelId}`} onChange={(patch) => updateAttributes(patch)} />
        </div>
      )}

      <div
        contentEditable={false}
        draggable={false}
        role="separator"
        aria-orientation="vertical"
        aria-label="Drag to resize the figure"
        title="Drag to resize"
        onPointerDown={startResize}
        onMouseDown={(e) => e.preventDefault()}
        className={cn(
          "absolute bottom-0 z-10 flex size-5 touch-none select-none items-center justify-center rounded-sm border border-rule bg-raised text-fg-muted shadow-sm transition-opacity hover:text-fg",
          reveal,
          dragWidth !== null && "opacity-100",
          spec.align === "right" ? "left-0 cursor-nesw-resize" : "right-0 cursor-nwse-resize"
        )}
      >
        <svg viewBox="0 0 10 10" width="10" height="10" aria-hidden className={spec.align === "right" ? "-scale-x-100" : undefined}>
          <path d="M9 3 L3 9 M9 6.5 L6.5 9" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
        </svg>
        {dragWidth !== null && (
          <span className="pointer-events-none absolute -top-6 whitespace-nowrap rounded-sm bg-raised px-1.5 py-0.5 text-meta tabular text-fg shadow-sm">
            {dragWidth}%
          </span>
        )}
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
      textSize: { default: fresh.textSize, rendered: false },
      arrowSize: { default: fresh.arrowSize, rendered: false },
      textColor: { default: fresh.textColor, rendered: false },
      arrowColor: { default: fresh.arrowColor, rendered: false },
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
