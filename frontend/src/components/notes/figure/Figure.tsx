import { createElement, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import { useNoteAssets } from "@/components/notes/figure/noteAssetsContext";
import { useT } from "@/i18n";
import { colorToCss } from "@/lib/figure/colors";
import { DEFAULT_ARROW_SIZE, DEFAULT_TEXT_SIZE, type FigureAnchor, type FigureLabel, type FigureSpec, type LabelSide } from "@/lib/figure/spec";
import { parseDrawing, type Drawing, type SvgNode } from "@/lib/figure/svg";
import { NO_TEST_TITLE } from "@/lib/aiMarkup";
import { cn } from "@/lib/utils";

/*
 * A figure in a note: a drawing (SVG) or an uploaded picture, with labels written beside it
 * and an arrow from each label to the part it names. The drawing sits in a "stage": a row with
 * a gutter on each side that has labels. Labels are ordinary text in those gutters (so they
 * wrap, follow the note's fonts and can be selected), placed at the height of the part they
 * name and pushed apart where they would touch; the arrows are drawn over the stage.
 *
 * Where the figure sits in the text (floating left or right so the text flows around it, or
 * on a row of its own) and how wide it is come from the spec; the styles are in index.css.
 *
 * On narrow screens (phones, below STACK_QUERY) the label columns would squeeze the drawing, so
 * the figure is "stacked": the drawing takes the full width, labels naming its upper half sit in
 * rows above it and the others in rows below, each near the part it names, with the arrow running
 * down or up to it. Wider screens keep the columns.
 */

const GAP = 5;
const STACK_QUERY = "(max-width: 47.99rem)";
/** Room between a band of labels and the drawing, so the arrows have some length. */
const ARROW_ROOM = 14;
const ROW_GAP = 4;

interface Placed {
  side: LabelSide;
  top: number;
  /** Stacked figures only: where the label starts across, and how wide it is. */
  left?: number;
  width?: number;
  /** Arrow from (sx, sy) at the label to (ax, ay) at the part; null when the part wasn't found. */
  sx: number;
  sy: number;
  ax: number | null;
  ay: number | null;
}

interface Placement {
  items: Placed[];
  width: number;
  height: number;
  minHeight: number;
  /** Width in px of the label column on each side (0 where there are no labels). */
  gutterLeft: number;
  gutterRight: number;
  /** Labels in rows above and below a full-width drawing (narrow screens). */
  stacked: boolean;
  padTop: number;
  padBottom: number;
}

function stackQueryMatches(): boolean {
  return typeof window !== "undefined" && window.matchMedia(STACK_QUERY).matches;
}

// Text is measured on a canvas to size the label columns to the labels they hold.
let measureContext: CanvasRenderingContext2D | null | undefined;
function textMeasurer(): CanvasRenderingContext2D | null {
  if (measureContext === undefined) measureContext = typeof document === "undefined" ? null : document.createElement("canvas").getContext("2d");
  return measureContext;
}

function renderNode(node: SvgNode, key: string | number, extra?: Record<string, unknown>): ReactNode {
  const props: Record<string, unknown> = { key, ...node.props, ...extra };
  if (Object.keys(node.style).length > 0) props.style = node.style;
  return createElement(
    node.tag,
    props,
    ...node.children.map((child, i) => (typeof child === "string" ? child : renderNode(child, i)))
  );
}

/** Where a point label lies in the drawing, as shares of its width and height. */
function pointFraction(anchor: Extract<FigureAnchor, { kind: "point" }>, drawing: Drawing | null): { fx: number; fy: number } {
  if (anchor.percent || !drawing) return { fx: anchor.x / 100, fy: anchor.y / 100 };
  const { x, y, w, h } = drawing.viewBox;
  return { fx: (anchor.x - x) / w, fy: (anchor.y - y) / h };
}

function guessSide(label: FigureLabel, drawing: Drawing | null): LabelSide {
  if (label.side) return label.side;
  if (label.anchor.kind === "point") return pointFraction(label.anchor, drawing).fx < 0.5 ? "left" : "right";
  return "right";
}

function round(n: number): number {
  return Math.round(n * 2) / 2;
}

interface FigureContentProps {
  spec: FigureSpec;
  /** Reports where the drawing was clicked, as shares (0 to 1) of its width and height. */
  onPlace?: (fx: number, fy: number) => void;
  /** The label whose arrow the editor is highlighting. */
  activeLabel?: number | null;
}

// The picture or drawing, its labels and its caption - without the element that positions it.
export function FigureContent({ spec, onPlace, activeLabel }: FigureContentProps) {
  const t = useT();
  const uid = useId().replace(/[^A-Za-z0-9]/g, "");
  const assets = useNoteAssets();
  const drawing = useMemo(() => (spec.svg ? parseDrawing(spec.svg, `f${uid}-`) : null), [spec.svg, uid]);
  const image = spec.image ? assets.resolveImage(spec.image) : undefined;
  const [imageFailed, setImageFailed] = useState(false);

  const stageRef = useRef<HTMLDivElement>(null);
  const artRef = useRef<HTMLDivElement>(null);
  const labelEls = useRef<(HTMLDivElement | null)[]>([]);
  const [placement, setPlacement] = useState<Placement | null>(null);

  const guessed = useMemo(() => spec.labels.map((l) => guessSide(l, drawing)), [spec.labels, drawing]);
  const sideOf = (i: number): LabelSide => placement?.items[i]?.side ?? guessed[i];
  const hasLeft = spec.labels.some((_, i) => sideOf(i) === "left");
  const hasRight = spec.labels.some((_, i) => sideOf(i) === "right");

  // Labels in rows above (parts in the upper half) and below the drawing, which takes the full
  // width. Each label is centred over its part where it fits, pushed along the row where it would
  // touch the one before, and moved to the next row out where the row is full.
  const stackedPlacement = useCallback(
    (raw: { i: number; ax: number | null; ay: number | null; h: number }[], a: DOMRect, s: DOMRect): Placement => {
      const W = s.width;
      const artHeight = a.height * (W / a.width); // the drawing keeps its shape at the full width
      const sample = labelEls.current.find(Boolean);
      const ctx = textMeasurer();
      let lineHeight = 15;
      if (ctx && sample) {
        const cs = getComputedStyle(sample);
        ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
        lineHeight = parseFloat(cs.fontSize) * 1.25 || lineHeight;
      }
      const maxWidth = Math.max(4 * 16, W * 0.5);

      // Where each part is, as shares of the drawing (the same at any width).
      const artLeft = a.left - s.left;
      const artTop = a.top - s.top;
      const entries = raw.map((r) => {
        const fx = r.ax === null ? 0.5 : (r.ax - artLeft) / a.width;
        const fy = r.ay === null ? 1 : (r.ay - artTop) / a.height;
        const natural = (ctx ? ctx.measureText(spec.labels[r.i].text).width : 80) + 2;
        const width = round(Math.min(maxWidth, natural));
        const lines = Math.ceil(natural / maxWidth);
        return { i: r.i, fx, fy, found: r.ax !== null, width, h: lines * lineHeight, band: fy < 0.5 ? ("top" as const) : ("bottom" as const) };
      });

      type Row = { cursor: number; height: number; items: { i: number; left: number }[] };
      function pack(list: typeof entries): Row[] {
        const rows: Row[] = [];
        for (const e of [...list].sort((p, q) => p.fx - q.fx)) {
          const want = Math.min(Math.max(e.fx * W - e.width / 2, 0), W - e.width);
          let row = rows.find((r) => Math.max(want, r.cursor) + e.width <= W);
          if (!row) {
            row = { cursor: 0, height: 0, items: [] };
            rows.push(row);
          }
          const left = Math.max(want, row.cursor);
          row.items.push({ i: e.i, left: round(left) });
          row.cursor = left + e.width + GAP * 2;
          row.height = Math.max(row.height, e.h);
        }
        return rows;
      }
      const top = pack(entries.filter((e) => e.band === "top"));
      const bottom = pack(entries.filter((e) => e.band === "bottom"));
      const bandHeight = (rows: Row[]) => (rows.length ? rows.reduce((sum, r) => sum + r.height, 0) + ROW_GAP * (rows.length - 1) + ARROW_ROOM : 0);
      const padTop = round(bandHeight(top));
      const padBottom = round(bandHeight(bottom));

      const items: Placed[] = new Array(spec.labels.length);
      const byIndex = new Map(entries.map((e) => [e.i, e]));
      const place = (rows: Row[], band: "top" | "bottom") => {
        let offset = 0; // from the drawing outwards
        for (const row of rows) {
          for (const { i, left } of row.items) {
            const e = byIndex.get(i)!;
            const labelTop = band === "top" ? padTop - ARROW_ROOM - offset - e.h : padTop + artHeight + ARROW_ROOM + offset;
            const ax = e.found ? round(e.fx * W) : null;
            const ay = e.found ? round(padTop + e.fy * artHeight) : null;
            items[i] = {
              side: guessed[i],
              top: round(labelTop),
              left,
              width: e.width,
              // The arrow leaves the label's edge facing the drawing, as close above the part as the label allows.
              sx: round(Math.min(Math.max(ax ?? left + e.width / 2, left + 4), left + e.width - 4)),
              sy: round(band === "top" ? labelTop + e.h + 2 : labelTop - 2),
              ax,
              ay,
            };
          }
          offset += row.height + ROW_GAP;
        }
      };
      place(top, "top");
      place(bottom, "bottom");

      const height = round(padTop + artHeight + padBottom);
      return { items, width: round(W), height, minHeight: 0, gutterLeft: 0, gutterRight: 0, stacked: true, padTop, padBottom };
    },
    [spec.labels, guessed]
  );

  const measure = useCallback(() => {
    const stage = stageRef.current;
    const art = artRef.current;
    if (!stage || !art || spec.labels.length === 0) {
      setPlacement((prev) => (prev === null ? prev : null));
      return;
    }
    const s = stage.getBoundingClientRect();
    const a = art.getBoundingClientRect();
    if (a.width < 1 || a.height < 1) return;
    const artLeft = a.left - s.left;
    const artRight = a.right - s.left;

    const raw = spec.labels.map((label, i) => {
      let fraction: { fx: number; fy: number } | null = null;
      if (label.anchor.kind === "point") {
        fraction = pointFraction(label.anchor, drawing);
      } else {
        const id = drawing?.ids[label.anchor.id];
        const el = id ? art.querySelector<SVGGraphicsElement>(`#${CSS.escape(id)}`) : null;
        if (el) {
          const r = el.getBoundingClientRect();
          fraction = { fx: (r.left + r.width / 2 - a.left) / a.width, fy: (r.top + r.height / 2 - a.top) / a.height };
        }
      }
      const side: LabelSide = label.side ?? (fraction ? (fraction.fx < 0.5 ? "left" : "right") : "right");
      const ay = fraction ? a.top - s.top + fraction.fy * a.height : a.height / 2;
      const ax = fraction ? artLeft + fraction.fx * a.width : null;
      const h = labelEls.current[i]?.offsetHeight ?? 0;
      return { i, side, ax, ay: fraction ? ay : null, aim: ay, h };
    });

    // Each label column is as wide as its longest label (so a short label doesn't waste room),
    // up to a limit, beyond which labels wrap. It never takes more than a third of the figure.
    const sample = labelEls.current.find(Boolean);
    const ctx = textMeasurer();
    if (ctx && sample) {
      const cs = getComputedStyle(sample);
      ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    }
    if (stackQueryMatches()) {
      const next = stackedPlacement(raw, a, s);
      setPlacement((prev) => (prev && JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
      return;
    }

    const textScale = (spec.textSize ?? DEFAULT_TEXT_SIZE) / DEFAULT_TEXT_SIZE;
    const limit = Math.min(9 * 16 * textScale, s.width * 0.34);
    const need = { left: 0, right: 0 };
    for (const r of raw) {
      const natural = (ctx ? ctx.measureText(spec.labels[r.i].text).width : 80) + 7.2 + 3;
      need[r.side] = Math.max(need[r.side], natural);
    }
    const columnWidth = (n: number) => (n === 0 ? 0 : round(Math.min(limit, Math.max(3 * 16, n))));

    const items: Placed[] = new Array(spec.labels.length);
    let minHeight = a.height;
    for (const side of ["left", "right"] as const) {
      const group = raw.filter((r) => r.side === side).sort((p, q) => p.aim - q.aim);
      if (group.length === 0) continue;
      // Each label centred on its part, pushed down until it clears the one above.
      const tops: number[] = [];
      let cursor = 0;
      for (const r of group) {
        const top = Math.max(r.aim - r.h / 2, cursor);
        tops.push(top);
        cursor = top + r.h + GAP;
      }
      // Pulled back up where the last one would fall below the drawing; the stage grows when
      // there are more labels than fit beside it.
      const total = group.reduce((sum, r) => sum + r.h, 0) + GAP * (group.length - 1);
      const limit = Math.max(a.height, total);
      let bottom = limit;
      for (let k = group.length - 1; k >= 0; k--) {
        tops[k] = Math.min(tops[k], bottom - group[k].h);
        bottom = tops[k] - GAP;
      }
      cursor = 0;
      for (let k = 0; k < group.length; k++) {
        tops[k] = Math.max(tops[k], cursor);
        cursor = tops[k] + group[k].h + GAP;
        minHeight = Math.max(minHeight, tops[k] + group[k].h);
      }
      group.forEach((r, k) => {
        items[r.i] = {
          side,
          top: round(tops[k]),
          sx: round(side === "left" ? artLeft - 3 : artRight + 3),
          sy: round(tops[k] + r.h / 2),
          ax: r.ax === null ? null : round(r.ax),
          ay: r.ay === null ? null : round(r.ay),
        };
      });
    }

    const next: Placement = {
      items,
      width: round(s.width),
      height: round(Math.max(s.height, minHeight)),
      minHeight: round(minHeight),
      gutterLeft: columnWidth(need.left),
      gutterRight: columnWidth(need.right),
      stacked: false,
      padTop: 0,
      padBottom: 0,
    };
    setPlacement((prev) => (prev && JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
  }, [spec.labels, spec.textSize, drawing, stackedPlacement]);

  const labelsKey = JSON.stringify(spec.labels);
  useLayoutEffect(() => {
    measure();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [measure, labelsKey, hasLeft, hasRight, image?.url, spec.width, spec.align, spec.textSize, placement?.gutterLeft, placement?.gutterRight, placement?.stacked, placement?.padTop]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || spec.labels.length === 0) return;
    const observer = new ResizeObserver(() => measure());
    observer.observe(stage);
    // Label heights change when the fonts arrive.
    void document.fonts?.ready.then(() => measure());
    const query = window.matchMedia(STACK_QUERY);
    query.addEventListener("change", measure);
    return () => {
      observer.disconnect();
      query.removeEventListener("change", measure);
    };
  }, [measure, spec.labels.length]);

  function handleClick(e: MouseEvent) {
    if (!onPlace || !artRef.current) return;
    const a = artRef.current.getBoundingClientRect();
    if (a.width < 1 || a.height < 1) return;
    onPlace(Math.min(1, Math.max(0, (e.clientX - a.left) / a.width)), Math.min(1, Math.max(0, (e.clientY - a.top) / a.height)));
  }

  const label = spec.alt || spec.caption || t.editor.figure.fallbackLabel;
  let art: ReactNode;
  if (spec.image) {
    if (!image || imageFailed) {
      art = (
        <div className="study-figure-missing" style={{ aspectRatio: "4 / 3" }}>
          {image ? t.editor.figure.pictureLoadFailed : t.editor.figure.pictureUnavailable}
        </div>
      );
    } else {
      art = (
        <img
          src={image.url}
          alt={spec.alt || spec.caption}
          width={image.width ?? undefined}
          height={image.height ?? undefined}
          loading="lazy"
          decoding="async"
          draggable={false}
          onError={() => setImageFailed(true)}
        />
      );
    }
  } else if (drawing) {
    art = renderNode(drawing.root, "svg", { role: "img", "aria-label": label, focusable: "false" });
  } else {
    art = (
      <div className="study-figure-missing" style={{ aspectRatio: "4 / 3" }}>
        {t.editor.figure.drawingFailed}
      </div>
    );
  }

  const arrowId = `${uid}-arrow`;
  // Until the labels have been measured, a column is a guess that scales with the label text.
  const scale = (spec.textSize ?? DEFAULT_TEXT_SIZE) / DEFAULT_TEXT_SIZE;
  const guess = `clamp(${+(5 * scale).toFixed(2)}rem, ${+(24 * scale).toFixed(1)}%, ${+(9 * scale).toFixed(2)}rem)`;
  const column = (used: boolean, measured: number | undefined) => (!used ? "0px" : measured ? `${measured}px` : guess);
  const stacked = placement?.stacked ?? false;
  const stageStyle: CSSProperties & Record<string, string | number | undefined> = {
    "--fig-lg": stacked ? "0px" : column(hasLeft, placement?.gutterLeft),
    "--fig-rg": stacked ? "0px" : column(hasRight, placement?.gutterRight),
    paddingTop: stacked ? placement?.padTop : undefined,
    paddingBottom: stacked ? placement?.padBottom : undefined,
    "--fig-text": spec.textSize !== null ? `${spec.textSize}px` : undefined,
    "--fig-arrow-w": spec.arrowSize !== null && spec.arrowSize !== DEFAULT_ARROW_SIZE ? spec.arrowSize : undefined,
    "--fig-text-color": colorToCss(spec.textColor),
    "--fig-arrow-color": colorToCss(spec.arrowColor),
    minHeight: stacked ? undefined : placement?.minHeight,
  };

  return (
    <>
      <div ref={stageRef} className="study-figure-stage" data-stacked={stacked ? "" : undefined} style={stageStyle}>
        <div
          ref={artRef}
          className={cn("study-figure-art", onPlace && "study-figure-art-placing")}
          onClick={onPlace ? handleClick : undefined}
        >
          {art}
        </div>

        {spec.labels.length > 0 && (
          <>
            {placement && (
              <svg className="study-figure-arrows" width={placement.width} height={placement.height} aria-hidden>
                <defs>
                  <marker id={arrowId} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                    <path d="M0.5 0.8 L7 4 L0.5 7.2" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
                  </marker>
                </defs>
                {placement.items.map((p, i) =>
                  p && p.ax !== null && p.ay !== null ? (
                    <line
                      key={i}
                      x1={p.sx}
                      y1={p.sy}
                      x2={p.ax}
                      y2={p.ay}
                      markerEnd={`url(#${arrowId})`}
                      className={cn(activeLabel === i && "study-figure-arrow-active")}
                    />
                  ) : null
                )}
              </svg>
            )}
            {spec.labels.map((l, i) => {
              const p = placement?.items[i];
              return (
                <div
                  key={i}
                  ref={(el) => {
                    labelEls.current[i] = el;
                  }}
                  className={cn("study-figure-label", activeLabel === i && "study-figure-label-active")}
                  data-side={stacked ? "stacked" : sideOf(i)}
                  style={{
                    top: p?.top ?? 0,
                    ...(stacked && p ? { left: p.left, width: p.width } : {}),
                    visibility: p ? "visible" : "hidden",
                  }}
                >
                  {l.text}
                </div>
              );
            })}
          </>
        )}
      </div>
      {spec.caption && <figcaption className="study-figure-caption">{spec.caption}</figcaption>}
    </>
  );
}

// A figure as it is read: the element that places it in the text, around its content.
export function FigureView({ spec }: { spec: FigureSpec }) {
  return (
    <figure
      className="study-figure"
      data-align={spec.align}
      data-labeled={spec.labels.length > 0 ? "" : undefined}
      data-no-test={spec.noTest ? "" : undefined}
      title={spec.noTest ? NO_TEST_TITLE : undefined}
      style={{ "--fig-w": `${spec.width}%` } as CSSProperties}
    >
      <FigureContent spec={spec} />
    </figure>
  );
}
