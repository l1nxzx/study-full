// A figure is a drawing (SVG written by an AI) or an uploaded picture, placed in a note with a
// layout (left, right, centred or full width, and how wide) and optional labels with arrows.
// In the note's Markdown it is a fenced block whose language is "figure":
//
//   ```figure
//   align: right
//   width: 42%
//   caption: Animal cell
//   alt: Cross-section of an animal cell
//   Nucleus -> 100,82
//   Cell membrane -> 8,80 left
//   <svg viewBox="0 0 200 160">...</svg>
//   ```
//
// An uploaded picture has `image: <attachment id>` in place of the <svg>. Labels point at a
// spot of the drawing: `x,y` in the SVG's own coordinates, `x%,y%` as a share of the drawing's
// width and height (the only form for pictures), or `#id` for a part of the SVG that has that id.
// This file is the one place that reads and writes that block.

import { tr } from "@/i18n";
import { parseColor } from "@/lib/figure/colors";

export type FigureAlign = "left" | "right" | "center" | "full";
export type LabelSide = "left" | "right";

export type FigureAnchor =
  | { kind: "point"; x: number; y: number; percent: boolean }
  | { kind: "id"; id: string };

export interface FigureLabel {
  text: string;
  anchor: FigureAnchor;
  /** null: the side nearest to the anchor. */
  side: LabelSide | null;
}

export interface FigureSpec {
  align: FigureAlign;
  /** Percent of the text column the whole figure (labels included) takes. */
  width: number;
  caption: string;
  alt: string;
  /** Attachment id of an uploaded picture, or null for a drawing. */
  image: string | null;
  /** The <svg> source of a drawing, or "" for a picture. */
  svg: string;
  labels: FigureLabel[];
  /** Size of the label text in px, or null for the default. */
  textSize: number | null;
  /** Thickness of the arrows in px (the arrowhead grows with it), or null for the default. */
  arrowSize: number | null;
  /** Colour of the label text (see colors.ts), or null for the default. */
  textColor: string | null;
  /** Colour of the arrows, or null for the default. */
  arrowColor: string | null;
  /** The figure sits inside a <notest> region (left out of quizzes and tests). */
  noTest?: boolean;
}

export const FIGURE_ALIGNS: FigureAlign[] = ["left", "right", "center", "full"];
export const MIN_FIGURE_WIDTH = 20;
export const MAX_FIGURE_WIDTH = 100;
export const MAX_LABELS = 24;
export const DEFAULT_TEXT_SIZE = 12;
export const MIN_TEXT_SIZE = 9;
export const MAX_TEXT_SIZE = 28;
export const DEFAULT_ARROW_SIZE = 1;
export const MIN_ARROW_SIZE = 0.5;
export const MAX_ARROW_SIZE = 4;
export const MAX_LABEL_LENGTH = 80;
export const MAX_SVG_LENGTH = 120_000;

export const DEFAULT_WIDTH: Record<FigureAlign, number> = { left: 40, right: 40, center: 60, full: 100 };

export function emptyFigure(): FigureSpec {
  return {
    align: "center",
    width: DEFAULT_WIDTH.center,
    caption: "",
    alt: "",
    image: null,
    svg: "",
    labels: [],
    textSize: null,
    arrowSize: null,
    textColor: null,
    arrowColor: null,
  };
}

export function clampTextSize(size: number): number {
  return Math.min(MAX_TEXT_SIZE, Math.max(MIN_TEXT_SIZE, Math.round(size * 2) / 2));
}

export function clampArrowSize(size: number): number {
  return Math.min(MAX_ARROW_SIZE, Math.max(MIN_ARROW_SIZE, Math.round(size * 10) / 10));
}

export function clampWidth(width: number): number {
  if (!Number.isFinite(width)) return DEFAULT_WIDTH.center;
  return Math.min(MAX_FIGURE_WIDTH, Math.max(MIN_FIGURE_WIDTH, Math.round(width)));
}

const IMAGE_ID = /^[A-Za-z0-9_-]{6,64}$/;
const HEADER = /^(align|width|caption|alt|image|text-size|arrow-size|text-color|arrow-color)\s*:\s*(.*)$/i;
const NUMBER = String.raw`[+-]?(?:\d+\.?\d*|\.\d+)`;
const LABEL = new RegExp(
  String.raw`^(.+?)\s*(?:->|=>|→)\s*(#[A-Za-z][\w:.-]*|${NUMBER}\s*%?\s*[,\s]\s*${NUMBER}\s*%?)(?:\s+(left|right))?\s*$`,
  "i"
);

// A figure block as it appears in Markdown. The closing fence may be longer than the opening
// one, and a block the author never closed runs to the end of the note, as in CommonMark.
export const FIGURE_BLOCK_PATTERN = /^[ \t]{0,3}(`{3,}|~{3,})[ \t]*figure[ \t]*\n([\s\S]*?)(?:\n[ \t]{0,3}\1[`~]*[ \t]*$|(?![\s\S]))/gim;

function oneLine(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function parseAnchor(raw: string): FigureAnchor | null {
  if (raw.startsWith("#")) return { kind: "id", id: raw.slice(1) };
  const parts = raw.match(new RegExp(NUMBER, "g"));
  if (!parts || parts.length < 2) return null;
  const x = Number(parts[0]);
  const y = Number(parts[1]);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  return { kind: "point", x, y, percent: raw.includes("%") };
}

function formatNumber(n: number): string {
  return String(Math.round(n * 100) / 100);
}

export function anchorToString(anchor: FigureAnchor): string {
  if (anchor.kind === "id") return `#${anchor.id}`;
  const suffix = anchor.percent ? "%" : "";
  return `${formatNumber(anchor.x)}${suffix},${formatNumber(anchor.y)}${suffix}`;
}

const parseCache = new Map<string, FigureSpec | null>();

/** The text between the fences of a figure block as a figure, or null when it holds no drawing or picture. */
export function parseFigure(source: string): FigureSpec | null {
  if (parseCache.has(source)) return parseCache.get(source)!;
  const spec = parseFigureSource(source);
  if (parseCache.size >= 64) parseCache.delete(parseCache.keys().next().value as string);
  parseCache.set(source, spec);
  return spec;
}

// The drawing in a figure's text, and everything around it (settings and label lines).
function splitSvg(source: string): { svg: string; around: string } {
  const text = source.replace(/\r\n?/g, "\n");
  const start = text.search(/<svg[\s>]/i);
  if (start < 0) return { svg: "", around: text };
  const close = text.toLowerCase().lastIndexOf("</svg>");
  const end = close >= 0 ? close + "</svg>".length : text.length;
  return { svg: text.slice(start, end), around: `${text.slice(0, start)}\n${text.slice(end)}` };
}

/**
 * Code as it is pasted from an AI: with or without the fence lines of a ```figure block (and
 * with a plain ```svg fence too). The text between them, or the text itself when there is none.
 */
export function unfence(text: string): string {
  const match = /^[ \t]*(`{3,}|~{3,})[ \t]*(?:figure|svg|xml|html)?[ \t]*\n([\s\S]*?)(?:\n[ \t]*\1[`~]*[ \t]*)?$/i.exec(text.trim());
  return match ? match[2] : text;
}

/** Whether code describes a whole figure (it has settings or labels) and not just a drawing. */
export function hasFigureSettings(source: string): boolean {
  return splitSvg(source).around.split("\n").some((raw) => {
    const line = raw.trim().replace(/^[-*+]\s+/, "");
    return HEADER.test(line) || LABEL.test(line);
  });
}

function parseFigureSource(source: string): FigureSpec | null {
  const { svg, around } = splitSvg(source);
  const spec = emptyFigure();
  let widthGiven = false;
  for (const rawLine of around.split("\n")) {
    const line = rawLine.trim().replace(/^[-*+]\s+/, "");
    if (!line) continue;

    const header = HEADER.exec(line);
    if (header) {
      const key = header[1].toLowerCase();
      const value = header[2].trim();
      if (key === "align") {
        const align = value.toLowerCase();
        if ((FIGURE_ALIGNS as string[]).includes(align)) spec.align = align as FigureAlign;
      } else if (key === "width") {
        const width = parseFloat(value);
        if (Number.isFinite(width)) {
          spec.width = clampWidth(width);
          widthGiven = true;
        }
      } else if (key === "caption") {
        spec.caption = oneLine(value);
      } else if (key === "alt") {
        spec.alt = oneLine(value);
      } else if (key === "image" && IMAGE_ID.test(value)) {
        spec.image = value;
      } else if (key === "text-size" && Number.isFinite(parseFloat(value))) {
        spec.textSize = clampTextSize(parseFloat(value));
      } else if (key === "arrow-size" && Number.isFinite(parseFloat(value))) {
        spec.arrowSize = clampArrowSize(parseFloat(value));
      } else if (key === "text-color") {
        spec.textColor = parseColor(value);
      } else if (key === "arrow-color") {
        spec.arrowColor = parseColor(value);
      }
      continue;
    }

    const label = LABEL.exec(line);
    if (label && spec.labels.length < MAX_LABELS) {
      const anchor = parseAnchor(label[2].trim());
      const labelText = oneLine(label[1].replace(/^[*_`"']+|[*_`"']+$/g, "")).slice(0, MAX_LABEL_LENGTH);
      if (anchor && labelText) spec.labels.push({ text: labelText, anchor, side: (label[3]?.toLowerCase() as LabelSide | undefined) ?? null });
    }
  }

  if (!widthGiven) spec.width = DEFAULT_WIDTH[spec.align];
  if (spec.image) {
    spec.svg = "";
    // A picture has no coordinate system: its points are always shares of its size.
    spec.labels = spec.labels.map((l) => (l.anchor.kind === "point" ? { ...l, anchor: { ...l.anchor, percent: true } } : l));
  } else if (svg.length > 0 && svg.length <= MAX_SVG_LENGTH) {
    spec.svg = svg.trim();
  } else {
    return null;
  }
  return spec;
}

/** What goes between the fences of a figure block. */
export function serializeFigureBody(spec: FigureSpec): string {
  const lines = [`align: ${spec.align}`, `width: ${clampWidth(spec.width)}%`];
  if (spec.caption.trim()) lines.push(`caption: ${oneLine(spec.caption)}`);
  if (spec.alt.trim()) lines.push(`alt: ${oneLine(spec.alt)}`);
  if (spec.image) lines.push(`image: ${spec.image}`);
  if (spec.textSize !== null) lines.push(`text-size: ${clampTextSize(spec.textSize)}`);
  if (spec.arrowSize !== null) lines.push(`arrow-size: ${clampArrowSize(spec.arrowSize)}`);
  if (spec.textColor) lines.push(`text-color: ${spec.textColor}`);
  if (spec.arrowColor) lines.push(`arrow-color: ${spec.arrowColor}`);
  for (const label of spec.labels) {
    const text = oneLine(label.text).slice(0, MAX_LABEL_LENGTH);
    if (!text) continue;
    lines.push(`${text} -> ${anchorToString(label.anchor)}${label.side ? ` ${label.side}` : ""}`);
  }
  if (!spec.image && spec.svg.trim()) lines.push(spec.svg.trim());

  return lines.join("\n");
}

/** The Markdown block for a figure (with a fence that no line of its content can close). */
export function serializeFigure(spec: FigureSpec): string {
  const body = serializeFigureBody(spec);
  const runs = body.match(/`+/g) || [];
  const fence = "`".repeat(Math.max(3, runs.reduce((max, run) => Math.max(max, run.length), 0) + 1));
  return `${fence}figure\n${body}\n${fence}`;
}

/** A figure from loosely typed data (an editor node's attributes), with every field made valid. */
export function normalizeFigure(data: Partial<Record<keyof FigureSpec, unknown>>): FigureSpec {
  const align = (FIGURE_ALIGNS as unknown[]).includes(data.align) ? (data.align as FigureAlign) : "center";
  const labels: FigureLabel[] = [];
  if (Array.isArray(data.labels)) {
    for (const raw of data.labels as Partial<FigureLabel>[]) {
      const a = raw?.anchor as Partial<FigureAnchor> | undefined;
      if (!a || typeof raw.text !== "string") continue;
      let anchor: FigureAnchor | null = null;
      if (a.kind === "id" && typeof a.id === "string" && a.id) anchor = { kind: "id", id: a.id };
      else if (a.kind === "point" && Number.isFinite(a.x) && Number.isFinite(a.y)) anchor = { kind: "point", x: a.x as number, y: a.y as number, percent: Boolean(a.percent) };
      if (!anchor) continue;
      labels.push({ text: raw.text, anchor, side: raw.side === "left" || raw.side === "right" ? raw.side : null });
    }
  }
  const image = typeof data.image === "string" && IMAGE_ID.test(data.image) ? data.image : null;
  return {
    align,
    width: typeof data.width === "number" ? clampWidth(data.width) : DEFAULT_WIDTH[align],
    caption: typeof data.caption === "string" ? data.caption : "",
    alt: typeof data.alt === "string" ? data.alt : "",
    image,
    svg: image ? "" : typeof data.svg === "string" ? data.svg : "",
    labels: labels.slice(0, MAX_LABELS),
    textSize: typeof data.textSize === "number" && Number.isFinite(data.textSize) ? clampTextSize(data.textSize) : null,
    arrowSize: typeof data.arrowSize === "number" && Number.isFinite(data.arrowSize) ? clampArrowSize(data.arrowSize) : null,
    textColor: parseColor(data.textColor),
    arrowColor: parseColor(data.arrowColor),
    ...(data.noTest ? { noTest: true } : {}),
  };
}

/** What a figure says in words: its caption and the names of its labelled parts. */
export function describeFigure(spec: FigureSpec): string {
  const words = tr().editor.figureDescription;
  const what = spec.image ? words.image : words.figure;
  const title = spec.caption || spec.alt;
  const parts = spec.labels.map((l) => l.text);
  return `[${what}${title ? `: ${title}` : ""}${parts.length ? `. ${words.labelledParts}: ${parts.join(", ")}` : ""}]`;
}

/** The note's text with every figure block left out (for word counts and previews). */
export function withoutFigures(markdown: string): string {
  return markdown.replace(FIGURE_BLOCK_PATTERN, " ");
}
