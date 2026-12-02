// Figures are fenced blocks whose language is "figure": an SVG drawing or an uploaded picture
// with a layout and labels (the format is documented in frontend/src/lib/figure/spec.ts, which
// reads and writes it). The drawing's code means nothing to the AI features and would only cost
// tokens and clutter search results, so everything that reads notes as text goes through here:
// a figure is replaced by a short description made of its caption and the names of its labelled
// parts, which is the knowledge the figure holds. Rewriting is different: the figures must come
// back untouched, so they are swapped for numbered placeholders and put back afterwards.

const FIGURE_BLOCK = /^[ \t]{0,3}(`{3,}|~{3,})[ \t]*figure[ \t]*\n([\s\S]*?)(?:\n[ \t]{0,3}\1[`~]*[ \t]*$|(?![\s\S]))/gim;

const HEADER = /^(caption|alt|image)\s*:\s*(.*)$/i;
const LABEL =
  /^(.+?)\s*(?:->|=>|→)\s*(?:#[A-Za-z][\w:.-]*|[+-]?(?:\d+\.?\d*|\.\d+)\s*%?\s*[,\s]\s*[+-]?(?:\d+\.?\d*|\.\d+)\s*%?)(?:\s+(?:left|right))?\s*$/i;

interface FigureFacts {
  title: string;
  isImage: boolean;
  labels: string[];
}

function oneLine(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function factsOf(body: string): FigureFacts {
  const start = body.search(/<svg[\s>]/i);
  const close = body.toLowerCase().lastIndexOf("</svg>");
  const outside = start >= 0 ? `${body.slice(0, start)}\n${close >= 0 ? body.slice(close + "</svg>".length) : ""}` : body;

  const facts: FigureFacts = { title: "", isImage: false, labels: [] };
  let alt = "";
  for (const raw of outside.split("\n")) {
    const line = raw.trim().replace(/^[-*+]\s+/, "");
    if (!line) continue;
    const header = HEADER.exec(line);
    if (header) {
      const key = header[1].toLowerCase();
      if (key === "caption") facts.title = oneLine(header[2]);
      else if (key === "alt") alt = oneLine(header[2]);
      else if (key === "image") facts.isImage = true;
      continue;
    }
    const label = LABEL.exec(line);
    if (label) facts.labels.push(oneLine(label[1].replace(/^[*_`"']+|[*_`"']+$/g, "")));
  }
  if (!facts.title) facts.title = alt;
  return facts;
}

function describe(facts: FigureFacts): string {
  const what = facts.isImage ? "Image" : "Figure";
  return `[${what}${facts.title ? `: ${facts.title}` : ""}${facts.labels.length ? `. Labelled parts: ${facts.labels.join(", ")}` : ""}]`;
}

/** The note with every figure block replaced by what it says in words. */
export function describeFigures(markdown: string): string {
  return markdown.replace(FIGURE_BLOCK, (_block, _fence, body: string) => describe(factsOf(body)));
}

const PLACEHOLDER = /\[\[FIGURE (\d+)[^\]\n]*\]\]/g;

export interface ProtectedText {
  text: string;
  /** The numbers of the placeholders in `text`. */
  used: number[];
}

/**
 * Swaps each figure block for a numbered placeholder. `figures` collects the original blocks
 * and is shared between calls, so the same block gets the same number wherever it appears.
 */
export function protectFigures(markdown: string, figures: string[]): ProtectedText {
  const used: number[] = [];
  const text = markdown.replace(FIGURE_BLOCK, (block, _fence, body: string) => {
    let index = figures.indexOf(block);
    if (index < 0) index = figures.push(block) - 1;
    if (!used.includes(index + 1)) used.push(index + 1);
    const facts = factsOf(body);
    const note = oneLine(`${facts.title}${facts.labels.length ? ` (${facts.labels.join(", ")})` : ""}`);
    return `[[FIGURE ${index + 1}${note ? `: ${note.replace(/[\][]/g, "")}` : ""}]]`;
  });
  return { text, used };
}

/**
 * Puts the original figure blocks back where their placeholders are. A placeholder the AI left
 * out is not lost: its figure is added at the end.
 */
export function restoreFigures(text: string, figures: string[], required: number[]): string {
  const seen = new Set<number>();
  const restored = text.replace(PLACEHOLDER, (placeholder, n: string) => {
    const block = figures[Number(n) - 1];
    if (!block) return placeholder;
    seen.add(Number(n));
    return block;
  });
  const missing = required.filter((n) => !seen.has(n) && figures[n - 1]);
  if (missing.length === 0) return restored;
  return `${restored.replace(/\s+$/, "")}\n\n${missing.map((n) => figures[n - 1]).join("\n\n")}\n`;
}
