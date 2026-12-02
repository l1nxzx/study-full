// What an AI has to be told to write a figure the app can show (see spec.ts for the format and
// svg.ts for what is kept of the drawing). Used in the conversion prompt for notes and in the
// prompt for a single drawing.

// A worked example the rules refer to. Every label point lies inside the part it names.
const EXAMPLE = `\`\`\`figure
align: right
width: 52%
caption: Animal cell
Cell membrane -> 7,80 left
Nucleus -> 86,80 left
Endoplasmic reticulum -> 66,106 left
Nucleolus -> #nucleolus right
Golgi apparatus -> 154,52 right
Mitochondrion -> #mito right
<svg viewBox="0 0 200 160">
  <ellipse cx="100" cy="80" rx="94" ry="74" fill="var(--fig-yellow)" stroke="currentColor" stroke-width="2"/>
  <circle cx="92" cy="74" r="28" fill="var(--fig-purple)" stroke="currentColor" stroke-width="1.5"/>
  <circle id="nucleolus" cx="98" cy="68" r="9" fill="var(--fig-blue)" stroke="currentColor" stroke-width="1.2"/>
  <g id="mito" transform="rotate(-25 146 106)">
    <ellipse cx="146" cy="106" rx="17" ry="8.5" fill="var(--fig-orange)" stroke="currentColor" stroke-width="1.5"/>
    <path d="M136 106 q3 -6 6 0 t6 0 t6 0" fill="none" stroke="currentColor" stroke-width="1"/>
  </g>
  <path d="M52 100 q7 -9 14 0 t14 0 t14 0 M52 108 q7 -9 14 0 t14 0 t14 0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
  <g fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round">
    <path d="M138 44 q16 -7 30 4"/><path d="M136 53 q18 -7 34 4"/><path d="M138 62 q16 -7 30 4"/>
  </g>
</svg>
\`\`\``;

export const FIGURE_FORMAT_RULES = `A figure is a fenced block whose language is "figure". Inside it, in this order: settings, label lines, then one <svg>.

${EXAMPLE}

SETTINGS (one per line, all optional; a setting you leave out keeps its default)
- align: left | right | center | full. left and right make the text flow around the figure, so use them for most figures and put the block right before the paragraph it belongs to. Use center or full only for something large or wide (a graph, a long flow diagram). Default: center.
- width: how much of the text column the whole figure takes, including the labels, e.g. 45%. Typical: 40%-55% for left or right, 60%-80% for center. Default: 40% for left or right, 60% for center, 100% for full.
- caption: a short title shown under the figure. Default: none.
- alt: one sentence describing the figure for a screen reader. Default: none.
- text-size: the size of the label text in px, from 9 to 28. Default: 12.
- arrow-size: the thickness of the arrows in px, from 0.5 to 4 (the arrowhead grows with it). Default: 1.
- text-color and arrow-color: strong (the normal text colour), muted, accent (lilac), red, green, yellow, violet (pink), or a #hex colour. Named colours follow the light and dark theme; use them rather than a #hex. Default for both: muted.
If the user does not ask for anything about the size or the colours, do not write text-size, arrow-size, text-color or arrow-color at all: the defaults (12 px text, 1 px arrows, both muted) are what the user is used to. Write one only when the user asks for it ("bigger text", "red arrows", ...).
When the user asks you to change a figure you are given, answer with the complete block again: every setting, every label line and the whole svg, with the change made. Never answer with only the changed part. The user pastes the complete block over the old figure, and that replaces everything.

LABEL LINES - one for each part that has to be named
- Write: Name -> x,y   where x,y is a point INSIDE that part, in the same coordinates as the SVG's viewBox. The app writes the name beside the drawing and draws an arrow from it to that point.
- Or point at a part by its id: Name -> #nucleolus   (give that element, or a <g> around it, id="nucleolus"). The arrow goes to the middle of that element, so use this only for parts that are solid shapes, and numbers for rings and outlines (like a membrane).
- Add left or right at the end to choose the side. Without it the nearer side is used. Spread the labels over both sides when there are many.
- Keep names short (1-3 words). Never draw text or lines for labels inside the SVG.

THE SVG
- One <svg> with a viewBox (e.g. viewBox="0 0 200 160") and no width or height attribute. Fit the viewBox tightly around the drawing.
- Allowed: path, circle, ellipse, rect, line, polyline, polygon, g, defs, linearGradient, radialGradient, stop, clipPath, mask, pattern, marker, text, tspan. Not allowed (they are removed): style, script, image, foreignObject, filter, use, a, class, font-family, and anything that loads from outside.
- Draw like a textbook figure: flat, simple, clear shapes. Outlines: stroke="currentColor" with stroke-width 1.5 to 2.5 (for a drawing about 200 units wide). Fills: only these soft colours, which suit both light and dark pages: var(--fig-green), var(--fig-blue), var(--fig-red), var(--fig-yellow), var(--fig-purple), var(--fig-orange), var(--fig-grey) - or fill="none". Do not use black, white or other fixed colours.
- Put text inside the drawing only for tiny things like + and - signs or numbers, with font-size set in the same units as the viewBox.
- Draw only what the source shows or the subject needs. Do not invent parts, and keep the proportions believable.`;

/** A prompt for one drawing, to give to ChatGPT or Claude; the answer is pasted into the note. */
export function buildFigurePrompt(): string {
  return `I write study notes in an app that can show drawings next to the text. Make a drawing for me in the exact format below, and answer with the figure block only (no explanation, no other text). The names of the parts of the drawing must be in the language I write in.

${FIGURE_FORMAT_RULES}

What to draw (or, to change a figure, paste its code here and say what to change):
`;
}
