import { describeFigure, FIGURE_BLOCK_PATTERN, parseFigure } from "@/lib/figure/spec";

// What changed between two versions of a note's Markdown, for the version history: a line diff,
// and within a line that was changed (not wholly added or removed), a word diff, so a small edit
// shows as the words that changed. Figures are compared as one line each (their caption and label
// names, plus a short fingerprint so a changed drawing still shows as changed); their SVG code is
// never shown.

export type DiffKind = "same" | "added" | "removed";
export interface DiffPart {
  kind: DiffKind;
  text: string;
}
export interface DiffLine {
  /** "changed": the line was edited; its parts say which words were removed and added. */
  kind: DiffKind | "changed";
  parts: DiffPart[];
}
/** A run of unchanged lines left out of the view, between the changes. */
export interface DiffGap {
  kind: "gap";
  count: number;
}

// Above this many cells the comparison would be slow; the middle is then shown as replaced whole.
const MAX_CELLS = 4_000_000;

function fingerprint(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36).slice(0, 5);
}

function figuresAsLines(markdown: string): string {
  return markdown.replace(FIGURE_BLOCK_PATTERN, (block, _fence, body: string) => {
    const spec = parseFigure(body);
    return `${spec ? describeFigure(spec) : "[Figure]"} #${fingerprint(block)}`;
  });
}

// The longest common subsequence of a and b as pairs of matching indexes, after removing what both
// start and end with. null when it would be too large to work out.
function diffSequences<T>(a: T[], b: T[]): DiffKind[][] | null {
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  const midA = a.slice(start, endA);
  const midB = b.slice(start, endB);
  if (midA.length * midB.length > MAX_CELLS) return null;

  const n = midA.length;
  const m = midB.length;
  const table: Uint32Array[] = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      table[i][j] = midA[i] === midB[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }
  // ops[k] = [kind] for each step: "same" consumes one of each, "removed" one of a, "added" one of b.
  const ops: DiffKind[] = [];
  for (let k = 0; k < start; k++) ops.push("same");
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (midA[i] === midB[j]) {
      ops.push("same");
      i++;
      j++;
    } else if (table[i + 1][j] >= table[i][j + 1]) {
      ops.push("removed");
      i++;
    } else {
      ops.push("added");
      j++;
    }
  }
  while (i++ < n) ops.push("removed");
  while (j++ < m) ops.push("added");
  for (let k = endA; k < a.length; k++) ops.push("same");
  return [ops];
}

function walk<T>(a: T[], b: T[]): { kind: DiffKind; a?: T; b?: T }[] {
  const result = diffSequences(a, b);
  if (!result) return [...a.map((x) => ({ kind: "removed" as const, a: x })), ...b.map((x) => ({ kind: "added" as const, b: x }))];
  let i = 0;
  let j = 0;
  return result[0].map((kind) => (kind === "same" ? { kind, a: a[i++], b: b[j++] } : kind === "removed" ? { kind, a: a[i++] } : { kind, b: b[j++] }));
}

function wordDiff(before: string, after: string): DiffPart[] {
  const tokens = (s: string) => s.match(/\s+|[^\s]+/g) ?? [];
  const parts: DiffPart[] = [];
  for (const step of walk(tokens(before), tokens(after))) {
    const text = (step.kind === "added" ? step.b : step.a) as string;
    const last = parts[parts.length - 1];
    if (last && last.kind === step.kind) last.text += text;
    else parts.push({ kind: step.kind, text });
  }
  return parts;
}

/** The changes from `before` to `after`, with unchanged lines more than `context` away from a change folded into gaps. */
export function diffNotes(before: string, after: string, context = 2): (DiffLine | DiffGap)[] {
  const a = figuresAsLines(before).split("\n");
  const b = figuresAsLines(after).split("\n");
  const steps = walk(a, b);

  // A removed run followed by an added run of the same length is a set of edited lines.
  const lines: DiffLine[] = [];
  for (let k = 0; k < steps.length; ) {
    if (steps[k].kind === "same") {
      lines.push({ kind: "same", parts: [{ kind: "same", text: steps[k].a as string }] });
      k++;
      continue;
    }
    const removed: string[] = [];
    const added: string[] = [];
    while (k < steps.length && steps[k].kind === "removed") removed.push(steps[k++].a as string);
    while (k < steps.length && steps[k].kind === "added") added.push(steps[k++].b as string);
    if (removed.length === added.length) {
      removed.forEach((r, x) => lines.push({ kind: "changed", parts: wordDiff(r, added[x]) }));
    } else {
      for (const r of removed) lines.push({ kind: "removed", parts: [{ kind: "removed", text: r }] });
      for (const t of added) lines.push({ kind: "added", parts: [{ kind: "added", text: t }] });
    }
  }

  const near = lines.map(() => false);
  lines.forEach((line, k) => {
    if (line.kind === "same") return;
    for (let d = Math.max(0, k - context); d <= Math.min(lines.length - 1, k + context); d++) near[d] = true;
  });
  const out: (DiffLine | DiffGap)[] = [];
  lines.forEach((line, k) => {
    if (near[k]) out.push(line);
    else {
      const last = out[out.length - 1];
      if (last && last.kind === "gap") last.count++;
      else out.push({ kind: "gap", count: 1 });
    }
  });
  return out;
}

/** How many lines were added, removed and edited. */
export function diffStats(diff: (DiffLine | DiffGap)[]) {
  let added = 0;
  let removed = 0;
  let changed = 0;
  for (const line of diff) {
    if (line.kind === "added") added++;
    else if (line.kind === "removed") removed++;
    else if (line.kind === "changed") changed++;
  }
  return { added, removed, changed };
}

/** The note's text with one person's changes taken back. */
export interface UndoResult {
  title: string;
  contentMarkdown: string;
  /** Changes (runs of changed lines, and the title) taken back. */
  undone: number;
  /** Changes that were changed again later, so they are left as they are. */
  skipped: number;
}

const CONTEXT = 2;

/**
 * Takes back the changes that turned `before` into `after` (one person's editing session), in the
 * note as it is now (`current`), which others may have changed since. Each run of changed lines is
 * found in the current text by its own lines and up to two unchanged lines on each side; where it
 * is found, the person's lines are swapped back for the ones they replaced. A run that can't be
 * found (someone changed those lines again) is left as it is and counted as skipped.
 */
export function undoChangesIn(
  before: { title: string; contentMarkdown: string },
  after: { title: string; contentMarkdown: string },
  current: { title: string; contentMarkdown: string }
): UndoResult {
  let undone = 0;
  let skipped = 0;

  let title = current.title;
  if (before.title !== after.title) {
    if (current.title === after.title) {
      title = before.title;
      undone++;
    } else skipped++;
  }

  const b = before.contentMarkdown.split("\n");
  const a = after.contentMarkdown.split("\n");
  const cur = current.contentMarkdown.split("\n");

  // Runs of changed lines: where they sit in `after`, the lines they have there, and the lines they replaced.
  const hunks: { at: number; added: string[]; removed: string[] }[] = [];
  let ia = 0;
  let open: { at: number; added: string[]; removed: string[] } | null = null;
  for (const step of walk(b, a)) {
    if (step.kind === "same") {
      if (open) hunks.push(open);
      open = null;
      ia++;
      continue;
    }
    open ??= { at: ia, added: [], removed: [] };
    if (step.kind === "added") {
      open.added.push(step.b as string);
      ia++;
    } else open.removed.push(step.a as string);
  }
  if (open) hunks.push(open);

  let shift = 0; // how far the current text has moved relative to `after` by the runs already taken back
  for (const h of hunks) {
    const lead = a.slice(Math.max(0, h.at - CONTEXT), h.at);
    const tail = a.slice(h.at + h.added.length, h.at + h.added.length + CONTEXT);
    const matches = (p: number) => {
      const start = p - lead.length;
      if (start < 0 || p + h.added.length + tail.length > cur.length) return false;
      for (let k = 0; k < lead.length; k++) if (cur[start + k] !== lead[k]) return false;
      for (let k = 0; k < h.added.length; k++) if (cur[p + k] !== h.added[k]) return false;
      for (let k = 0; k < tail.length; k++) if (cur[p + h.added.length + k] !== tail[k]) return false;
      return true;
    };
    // Where it is, preferring the place nearest to where it was.
    const expected = h.at + shift;
    let best = -1;
    for (let p = 0; p <= cur.length; p++) if (matches(p) && (best < 0 || Math.abs(p - expected) < Math.abs(best - expected))) best = p;
    if (best < 0) {
      skipped++;
      continue;
    }
    cur.splice(best, h.added.length, ...h.removed);
    shift += h.removed.length - h.added.length;
    undone++;
  }

  return { title, contentMarkdown: cur.join("\n"), undone, skipped };
}
