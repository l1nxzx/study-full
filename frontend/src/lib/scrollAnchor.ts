// Keeps your place when a note switches between reading and the visual editor. Both show the same
// Markdown as a column of blocks (paragraphs, headings, lists, figures, ...), in the same order:
// the reading view inside its `.study-prose` element, the editor inside `.ProseMirror`. The place
// is the first block at the top of the screen and how far down the screen it was, so the other
// view can be scrolled to put that block at the same height.

export interface ScrollAnchor {
  /** Index of the block at the top of the screen, among the column's blocks. */
  index: number;
  /** Its distance below anything pinned over the top of the screen, in px (negative: partly scrolled past). */
  offset: number;
  /** Share of the page scrolled, used where there is no such block (an empty note). */
  fraction: number;
}

// The app's pages scroll inside <main id="main"> (components/layout/AppLayout.tsx).
function scroller(): HTMLElement | null {
  return document.getElementById("main");
}

/**
 * Where `column`'s content is on screen now. `inset` is the height of anything pinned over the top
 * of the scrolling area (the editor's toolbar), so the place is measured from below it.
 */
export function captureAnchor(column: Element | null, inset = 0): ScrollAnchor | null {
  const main = scroller();
  if (!main) return null;
  const top = main.getBoundingClientRect().top + inset;
  const range = main.scrollHeight - main.clientHeight;
  const fraction = range > 0 ? main.scrollTop / range : 0;
  if (main.scrollTop < 4) return { index: -1, offset: 0, fraction: 0 }; // at the very top: stay there
  const blocks = column ? Array.from(column.children) : [];
  const index = blocks.findIndex((b) => b.getBoundingClientRect().bottom > top + 1);
  if (index < 0) return { index: -1, offset: 0, fraction };
  return { index, offset: blocks[index].getBoundingClientRect().top - top, fraction };
}

/** Scrolls so `column`'s block at `anchor.index` is where it was, below `inset` px pinned over the top. */
export function restoreAnchor(column: Element | null, anchor: ScrollAnchor, inset = 0) {
  const main = scroller();
  if (!main) return;
  if (anchor.index === -1 && anchor.fraction === 0) {
    main.scrollTop = 0;
    return;
  }
  const blocks = column ? Array.from(column.children) : [];
  const block = anchor.index >= 0 ? blocks[Math.min(anchor.index, blocks.length - 1)] : undefined;
  if (!block) {
    main.scrollTop = anchor.fraction * (main.scrollHeight - main.clientHeight);
    return;
  }
  const top = main.getBoundingClientRect().top + inset;
  main.scrollTop += block.getBoundingClientRect().top - top - anchor.offset;
}

/** Runs `restore` once the new view has been laid out (two frames: render, then layout). */
export function afterLayout(restore: () => void) {
  requestAnimationFrame(() => requestAnimationFrame(restore));
}
