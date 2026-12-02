import { Check, ClipboardCopy, Crosshair, Plus, Trash2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { FigureContent } from "@/components/notes/figure/Figure";
import { FigureStyleControls } from "@/components/notes/figure/FigureStyleControls";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Segmented } from "@/components/ui/segmented";
import { Textarea } from "@/components/ui/textarea";
import {
  clampWidth,
  DEFAULT_WIDTH,
  MAX_FIGURE_WIDTH,
  MAX_LABELS,
  MAX_LABEL_LENGTH,
  MIN_FIGURE_WIDTH,
  hasFigureSettings,
  parseFigure,
  serializeFigure,
  serializeFigureBody,
  unfence,
  type FigureAlign,
  type FigureLabel,
  type FigureSpec,
  type LabelSide,
} from "@/lib/figure/spec";
import { buildFigurePrompt } from "@/lib/figure/prompt";
import { parseDrawing } from "@/lib/figure/svg";

interface FigureEditDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initial: FigureSpec;
  /** "new": a drawing is being added (its SVG is pasted in); "edit": an existing figure. */
  mode: "new" | "edit";
  onSave: (spec: FigureSpec) => void;
}

const ALIGN_OPTIONS: { value: FigureAlign; label: string }[] = [
  { value: "left", label: "Left" },
  { value: "right", label: "Right" },
  { value: "center", label: "Centre" },
  { value: "full", label: "Full" },
];

const SIDE_OPTIONS: { value: "auto" | LabelSide; label: string }[] = [
  { value: "auto", label: "Auto" },
  { value: "left", label: "Left" },
  { value: "right", label: "Right" },
];

const ALIGN_HINT: Record<FigureAlign, string> = {
  left: "Floats to the left; the text flows around it.",
  right: "Floats to the right; the text flows around it.",
  center: "On a row of its own, centred.",
  full: "On a row of its own, the full width.",
};

function oneDecimal(n: number): number {
  return Math.round(n * 10) / 10;
}

function cloneSpec(spec: FigureSpec): FigureSpec {
  return { ...spec, labels: spec.labels.map((l) => ({ ...l, anchor: { ...l.anchor } })) };
}

// Everything about one figure in a dialog: where it sits and how wide it is, its caption, and
// its labels (placed by clicking on the preview). Drawings also show their SVG source, which is
// where AI-written code is pasted. Nothing is applied until Done.
export function FigureEditDialog({ open, onOpenChange, initial, mode, onSave }: FigureEditDialogProps) {
  const [draft, setDraft] = useState<FigureSpec>(() => cloneSpec(initial));
  const [placing, setPlacing] = useState<number | "new" | null>(null);
  const [focusLabel, setFocusLabel] = useState<number | null>(null);
  const [copied, setCopied] = useState<"prompt" | "code" | null>(null);
  // The code box shows the figure's whole text, always in step with the controls above. While you
  // type in it, it shows what you typed (which may not be valid yet) and changes the figure as far as it can.
  const [codeFocused, setCodeFocused] = useState(false);
  const [codeDraft, setCodeDraft] = useState("");
  const [codeError, setCodeError] = useState<string | null>(null);
  const labelInputs = useRef<(HTMLInputElement | null)[]>([]);

  useEffect(() => {
    if (!open) return;
    setDraft(cloneSpec(initial));
    setPlacing(null);
    setFocusLabel(null);
    setCopied(null);
    setCodeFocused(false);
    setCodeError(null);
    // Opening starts from the figure as it is now.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (focusLabel === null) return;
    labelInputs.current[focusLabel]?.focus();
    setFocusLabel(null);
  }, [focusLabel, draft.labels.length]);

  const isImage = Boolean(draft.image);
  const drawing = useMemo(() => (draft.svg ? parseDrawing(draft.svg, "edit-") : null), [draft.svg]);
  const valid = isImage || drawing !== null;

  const preview: FigureSpec = {
    ...draft,
    align: "center",
    width: 100,
    labels: draft.labels.map((l) => ({ ...l, text: l.text.trim() || "..." })),
  };

  function update(patch: Partial<FigureSpec>) {
    setDraft((d) => ({ ...d, ...patch }));
  }

  function setAlign(align: FigureAlign) {
    setDraft((d) => ({ ...d, align, width: d.width === DEFAULT_WIDTH[d.align] ? DEFAULT_WIDTH[align] : d.width }));
  }

  function updateLabel(index: number, patch: Partial<FigureLabel>) {
    setDraft((d) => ({ ...d, labels: d.labels.map((l, i) => (i === index ? { ...l, ...patch } : l)) }));
  }

  function removeLabel(index: number) {
    setDraft((d) => ({ ...d, labels: d.labels.filter((_, i) => i !== index) }));
    setPlacing(null);
  }

  function handlePlace(fx: number, fy: number) {
    if (placing === null) return;
    const anchor: FigureLabel["anchor"] =
      isImage || !drawing
        ? { kind: "point", x: oneDecimal(fx * 100), y: oneDecimal(fy * 100), percent: true }
        : {
            kind: "point",
            x: oneDecimal(drawing.viewBox.x + fx * drawing.viewBox.w),
            y: oneDecimal(drawing.viewBox.y + fy * drawing.viewBox.h),
            percent: false,
          };
    if (placing === "new") {
      setDraft((d) => ({ ...d, labels: [...d.labels, { text: "", anchor, side: null }] }));
      setFocusLabel(draft.labels.length);
    } else {
      updateLabel(placing, { anchor });
      setFocusLabel(placing);
    }
    setPlacing(null);
  }

  const canonicalCode = useMemo(() => serializeFigureBody(draft), [draft]);

  // Code typed or pasted: a whole figure (settings, labels and drawing, with or without the
  // ```figure fences) replaces everything; a drawing alone replaces just the drawing.
  function applyCode(text: string) {
    setCodeDraft(text);
    const body = unfence(text);
    if (!body.trim()) return setCodeError(null);
    const parsed = parseFigure(body);
    if (!parsed) return setCodeError("Not a figure yet: it needs an <svg> with a viewBox, or an image: line.");
    setCodeError(null);
    setPlacing(null);
    if (hasFigureSettings(body)) setDraft((d) => ({ ...parsed, ...(d.noTest ? { noTest: true } : {}) }));
    else setDraft((d) => ({ ...d, svg: parsed.svg, image: null }));
  }

  async function copy(what: "prompt" | "code") {
    try {
      await navigator.clipboard.writeText(what === "prompt" ? buildFigurePrompt() : serializeFigure({ ...draft, svg: draft.image ? "" : draft.svg.trim() }));
      setCopied(what);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      setCopied(null);
    }
  }

  function save() {
    if (!valid) return;
    onSave({
      ...draft,
      width: clampWidth(draft.width),
      caption: draft.caption.trim(),
      alt: draft.alt.trim(),
      svg: isImage ? "" : draft.svg.trim(),
      labels: draft.labels.map((l) => ({ ...l, text: l.text.trim() })).filter((l) => l.text),
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:top-[4dvh] sm:max-h-[92dvh] sm:max-w-3xl" onOpenAutoFocus={(e) => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle>{mode === "new" ? "Add a drawing" : isImage ? "Edit picture" : "Edit drawing"}</DialogTitle>
          <DialogDescription>
            {isImage
              ? "Choose where it sits in the text, and point labels at parts of the picture."
              : "Choose where it sits in the text, and point labels at parts of the drawing."}
          </DialogDescription>
        </DialogHeader>

        <div className="rounded-md border border-rule bg-canvas p-4">
          {valid ? (
            <figure
              className="study-figure !m-0"
              data-align="center"
              style={{ "--fig-w": "100%" } as CSSProperties}
            >
              <FigureContent spec={preview} onPlace={placing !== null ? handlePlace : undefined} activeLabel={typeof placing === "number" ? placing : null} />
            </figure>
          ) : (
            <p className="py-8 text-center text-sm text-fg-faint">
              {draft.svg.trim() ? "That code can't be drawn. It needs one <svg> with a viewBox." : "Paste the figure code below to see the drawing."}
            </p>
          )}
          {placing !== null && (
            <div className="mt-3 flex items-center justify-between gap-3 border-t border-rule pt-3 text-[0.8125rem] text-accent">
              <span>Click the figure where the arrow should point.</span>
              <button type="button" onClick={() => setPlacing(null)} className="text-fg-muted underline-offset-4 hover:text-fg hover:underline">
                Cancel
              </button>
            </div>
          )}
        </div>

        <div className="grid gap-6 sm:grid-cols-2">
          <div className="space-y-4">
            <Field label="Position" hint={ALIGN_HINT[draft.align]}>
              <Segmented label="Position" value={draft.align} onChange={setAlign} options={ALIGN_OPTIONS} className="w-full" />
            </Field>

            <Field label={`Width: ${draft.width}% of the text`} htmlFor="figure-width" hint="Labels are included in the width.">
              <input
                id="figure-width"
                type="range"
                min={MIN_FIGURE_WIDTH}
                max={MAX_FIGURE_WIDTH}
                step={5}
                value={draft.width}
                onChange={(e) => update({ width: Number(e.target.value) })}
                className="h-6 w-full accent-[var(--color-accent-fill)]"
              />
            </Field>

            <Field label="Caption" htmlFor="figure-caption">
              <Input id="figure-caption" value={draft.caption} onChange={(e) => update({ caption: e.target.value })} placeholder="Shown under the figure" />
            </Field>

            <Field label="Description for screen readers" htmlFor="figure-alt">
              <Input id="figure-alt" value={draft.alt} onChange={(e) => update({ alt: e.target.value })} placeholder="What the figure shows" />
            </Field>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <p className="text-[0.8125rem] font-medium text-fg-muted">Labels</p>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="-mr-2.5"
                disabled={!valid || draft.labels.length >= MAX_LABELS}
                onClick={() => setPlacing("new")}
              >
                <Plus /> Add label
              </Button>
            </div>
            {draft.labels.length === 0 ? (
              <p className="text-[0.8125rem] leading-relaxed text-fg-faint">
                A label is a name beside the figure with an arrow to one of its parts. Press Add label, then click the part.
              </p>
            ) : (
              <ul className="space-y-2.5">
                {draft.labels.map((label, i) => (
                  <li key={i} className="space-y-1.5 border-b border-rule pb-2.5 last:border-b-0">
                    <div className="flex items-center gap-1.5">
                      <Input
                        ref={(el) => {
                          labelInputs.current[i] = el;
                        }}
                        aria-label={`Label ${i + 1}`}
                        value={label.text}
                        maxLength={MAX_LABEL_LENGTH}
                        onChange={(e) => updateLabel(i, { text: e.target.value })}
                        placeholder="Name of the part"
                        className="min-w-0 flex-1"
                      />
                      <button
                        type="button"
                        title="Point at another spot"
                        aria-label={`Move the arrow of label ${i + 1}`}
                        onClick={() => setPlacing(i)}
                        className="flex size-9 shrink-0 items-center justify-center rounded-md text-fg-faint transition-colors hover:bg-tint hover:text-fg sm:size-8"
                      >
                        <Crosshair className="size-4" />
                      </button>
                      <button
                        type="button"
                        title="Remove the label"
                        aria-label={`Remove label ${i + 1}`}
                        onClick={() => removeLabel(i)}
                        className="flex size-9 shrink-0 items-center justify-center rounded-md text-fg-faint transition-colors hover:bg-bad/10 hover:text-bad sm:size-8"
                      >
                        <Trash2 className="size-4" />
                      </button>
                    </div>
                    <Segmented
                      label={`Side of label ${i + 1}`}
                      size="sm"
                      value={label.side ?? "auto"}
                      onChange={(value) => updateLabel(i, { side: value === "auto" ? null : value })}
                      options={SIDE_OPTIONS}
                    />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {draft.labels.length > 0 && (
          <div>
            <p className="mb-2 text-[0.8125rem] font-medium text-fg-muted">Labels and arrows</p>
            <div className="max-w-md">
              <FigureStyleControls spec={draft} idPrefix="dialog" onChange={update} />
            </div>
          </div>
        )}

        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-x-2">
            <label htmlFor="figure-code" className="text-[0.8125rem] font-medium text-fg-muted">
              Figure code
            </label>
            <div className="-mr-2.5 flex flex-wrap items-center">
              <Button type="button" variant="ghost" size="sm" onClick={() => void copy("code")}>
                {copied === "code" ? <Check /> : <ClipboardCopy />} {copied === "code" ? "Copied" : "Copy code"}
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => void copy("prompt")}>
                {copied === "prompt" ? <Check /> : <ClipboardCopy />} {copied === "prompt" ? "Copied" : "Copy prompt for ChatGPT or Claude"}
              </Button>
            </div>
          </div>
          <Textarea
            id="figure-code"
            value={codeFocused ? codeDraft : canonicalCode}
            onFocus={() => {
              setCodeDraft(canonicalCode);
              setCodeError(null);
              setCodeFocused(true);
            }}
            onBlur={() => setCodeFocused(false)}
            onChange={(e) => applyCode(e.target.value)}
            spellCheck={false}
            aria-invalid={codeError ? true : undefined}
            placeholder={"align: right\nwidth: 45%\ncaption: ...\nName of a part -> 100,80\n<svg viewBox=\"0 0 200 160\"> ... </svg>"}
            className="min-h-40 max-h-72 resize-y font-mono text-[0.75rem] leading-[1.55]"
          />
          {codeError ? (
            <p role="alert" className="text-meta text-bad">
              {codeError}
            </p>
          ) : (
            <p className="text-meta text-fg-faint">
              The whole figure in one piece: settings, labels and drawing. Paste a complete block from ChatGPT or Claude to replace everything, or just an
              &lt;svg&gt; to replace only the drawing.
            </p>
          )}
        </div>

        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button" onClick={save} disabled={!valid}>
            {mode === "new" ? "Add to the note" : "Done"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
