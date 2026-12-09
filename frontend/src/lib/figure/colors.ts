import { tr } from "@/i18n";

// Colours for a figure's label text and arrows. A named colour follows the theme (it is one of
// the app's own colours, so it reads on light, dark and both notebook papers); any other colour
// is a fixed #hex the author picked. null means the default (the muted text colour).

// The labels are getters, so they are read in the current language each time they are shown.
export const FIGURE_COLORS = [
  { name: "strong", get label() { return tr().editor.figureColors.strong; }, css: "var(--color-fg)" },
  { name: "muted", get label() { return tr().editor.figureColors.muted; }, css: "var(--color-fg-muted)" },
  { name: "accent", get label() { return tr().editor.figureColors.accent; }, css: "var(--color-accent)" },
  { name: "red", get label() { return tr().editor.figureColors.red; }, css: "var(--color-bad)" },
  { name: "green", get label() { return tr().editor.figureColors.green; }, css: "var(--color-ok)" },
  { name: "yellow", get label() { return tr().editor.figureColors.yellow; }, css: "var(--color-warn)" },
  { name: "violet", get label() { return tr().editor.figureColors.violet; }, css: "var(--color-violet)" },
] as const;

const NAMED = new Map<string, string>(FIGURE_COLORS.map((c) => [c.name, c.css]));
const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

/** A colour as written in a note: a theme colour's name or a #hex. Anything else is not a colour. */
export function parseColor(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const v = value.trim().toLowerCase();
  return NAMED.has(v) || HEX.test(v) ? v : null;
}

/** The CSS colour for a colour in a note, or undefined for the default. */
export function colorToCss(color: string | null): string | undefined {
  return color ? (NAMED.get(color) ?? color) : undefined;
}

/** A #rrggbb for the browser's colour input (it can't show a theme colour). */
export function colorToHex(color: string | null): string {
  if (color && HEX.test(color)) return color.length === 4 ? `#${color[1]}${color[1]}${color[2]}${color[2]}${color[3]}${color[3]}` : color;
  return "#888888";
}
