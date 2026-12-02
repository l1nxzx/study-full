// Reads the SVG of a figure into a small tree of allowed elements and attributes, which the
// figure component turns into React elements. The SVG comes from an AI (or from slides it was
// given, which can carry anything), so nothing from it is ever put into the page as markup:
//
//   - only drawing elements are kept (no script, style, foreignObject, image, a, use, filter, ...);
//   - only drawing attributes are kept (no event handlers, class, font-family, ...), and their
//     values are checked: no javascript:, and url(...) and href may only point at an id inside
//     the same drawing;
//   - ids are given a prefix that is unique to the figure, so two figures can both have a
//     #nucleus, and references are rewritten to match.
//
// The HTML parser is used (not the XML one) because it forgives what AI-written SVG often has:
// unquoted attributes, a bare &, unclosed tags. DOMParser documents are inert: nothing in them
// loads or runs.

export interface SvgNode {
  tag: string;
  props: Record<string, string>;
  style: Record<string, string>;
  children: (SvgNode | string)[];
}

export interface ViewBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Drawing {
  viewBox: ViewBox;
  root: SvgNode;
  /** The ids the author wrote, mapped to the ids in the rendered drawing. */
  ids: Record<string, string>;
}

const MAX_NODES = 3000;
const MAX_DEPTH = 24;
const MAX_TEXT = 300;
const MAX_PATH = 24_000;

// Lower-case tag as the HTML parser reports it -> the name React needs.
const TAGS: Record<string, string> = {
  svg: "svg",
  g: "g",
  defs: "defs",
  path: "path",
  circle: "circle",
  ellipse: "ellipse",
  rect: "rect",
  line: "line",
  polyline: "polyline",
  polygon: "polygon",
  text: "text",
  tspan: "tspan",
  lineargradient: "linearGradient",
  radialgradient: "radialGradient",
  stop: "stop",
  clippath: "clipPath",
  marker: "marker",
  pattern: "pattern",
  mask: "mask",
};

type Kind = "length" | "list" | "path" | "points" | "transform" | "paint" | "number" | "keyword" | "url" | "href" | "id";

// Lower-case attribute -> [React prop name, how its value is checked].
const ATTRS: Record<string, [string, Kind]> = {
  id: ["id", "id"],
  transform: ["transform", "transform"],
  d: ["d", "path"],
  points: ["points", "points"],
  x: ["x", "list"],
  y: ["y", "list"],
  dx: ["dx", "list"],
  dy: ["dy", "list"],
  rotate: ["rotate", "list"],
  cx: ["cx", "length"],
  cy: ["cy", "length"],
  r: ["r", "length"],
  rx: ["rx", "length"],
  ry: ["ry", "length"],
  x1: ["x1", "length"],
  y1: ["y1", "length"],
  x2: ["x2", "length"],
  y2: ["y2", "length"],
  fx: ["fx", "length"],
  fy: ["fy", "length"],
  width: ["width", "length"],
  height: ["height", "length"],
  offset: ["offset", "length"],
  fill: ["fill", "paint"],
  stroke: ["stroke", "paint"],
  "stop-color": ["stopColor", "paint"],
  "fill-opacity": ["fillOpacity", "number"],
  "stroke-opacity": ["strokeOpacity", "number"],
  "stop-opacity": ["stopOpacity", "number"],
  opacity: ["opacity", "number"],
  "stroke-width": ["strokeWidth", "length"],
  "stroke-miterlimit": ["strokeMiterlimit", "number"],
  "stroke-dashoffset": ["strokeDashoffset", "length"],
  "stroke-dasharray": ["strokeDasharray", "list"],
  "font-size": ["fontSize", "length"],
  "letter-spacing": ["letterSpacing", "length"],
  "stroke-linecap": ["strokeLinecap", "keyword"],
  "stroke-linejoin": ["strokeLinejoin", "keyword"],
  "fill-rule": ["fillRule", "keyword"],
  "clip-rule": ["clipRule", "keyword"],
  "font-weight": ["fontWeight", "keyword"],
  "font-style": ["fontStyle", "keyword"],
  "text-anchor": ["textAnchor", "keyword"],
  "dominant-baseline": ["dominantBaseline", "keyword"],
  "text-decoration": ["textDecoration", "keyword"],
  display: ["display", "keyword"],
  visibility: ["visibility", "keyword"],
  "clip-path": ["clipPath", "url"],
  mask: ["mask", "url"],
  "marker-start": ["markerStart", "url"],
  "marker-mid": ["markerMid", "url"],
  "marker-end": ["markerEnd", "url"],
  href: ["href", "href"],
  "xlink:href": ["href", "href"],
  gradientunits: ["gradientUnits", "keyword"],
  gradienttransform: ["gradientTransform", "transform"],
  spreadmethod: ["spreadMethod", "keyword"],
  markerwidth: ["markerWidth", "length"],
  markerheight: ["markerHeight", "length"],
  refx: ["refX", "length"],
  refy: ["refY", "length"],
  orient: ["orient", "keyword"],
  markerunits: ["markerUnits", "keyword"],
  clippathunits: ["clipPathUnits", "keyword"],
  maskunits: ["maskUnits", "keyword"],
  maskcontentunits: ["maskContentUnits", "keyword"],
  patternunits: ["patternUnits", "keyword"],
  patterncontentunits: ["patternContentUnits", "keyword"],
  patterntransform: ["patternTransform", "transform"],
  viewbox: ["viewBox", "list"],
  preserveaspectratio: ["preserveAspectRatio", "keyword"],
};

// The only `style="..."` properties kept; each is the same property as the attribute of that name.
const STYLE_PROPS = new Set([
  "fill",
  "stroke",
  "stop-color",
  "fill-opacity",
  "stroke-opacity",
  "stop-opacity",
  "opacity",
  "stroke-width",
  "stroke-dasharray",
  "stroke-dashoffset",
  "stroke-linecap",
  "stroke-linejoin",
  "font-size",
  "font-weight",
  "font-style",
  "text-anchor",
  "dominant-baseline",
]);

const LENGTH = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?(?:px|%|em|ex|pt)?$/i;
const LIST = /^[\s\d.,eE+%-]*$/;
const PATH = /^[\sMmLlHhVvCcSsQqTtAaZz\d.,eE+-]*$/;
const TRANSFORM = /^[\sa-zA-Z\d.,()eE+-]*$/;
const KEYWORD = /^[A-Za-z0-9 ,-]{1,40}$/;
const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?%?$/i;
const ID = /^[A-Za-z][\w:.-]{0,63}$/;
const ANY_URL = /url\(/i;
const LOCAL_URL = /url\(\s*(['"]?)#([^'")\s]+)\1\s*\)/gi;
const THEME_VAR = /^var\(\s*--fig-[a-z0-9-]+\s*(?:,\s*[#\w().%\s-]+)?\)$/i;
const DANGEROUS = /javascript:|vbscript:|data:|expression\s*\(|@import|[<>]/i;

function camel(property: string): string {
  return property.replace(/-([a-z])/g, (_m, c: string) => c.toUpperCase());
}

/** Checks one attribute (or style) value; returns it (references prefixed) or null to drop it. */
function cleanValue(kind: Kind, value: string, prefix: string, definedRefs: Set<string>): string | null {
  const v = value.trim();
  if (!v || DANGEROUS.test(v)) return null;

  switch (kind) {
    case "length":
      return LENGTH.test(v) ? v : null;
    case "list":
      return LIST.test(v) && v.length <= 400 ? v : null;
    case "path":
      return PATH.test(v) && v.length <= MAX_PATH ? v : null;
    case "points":
      return LIST.test(v) && v.length <= MAX_PATH ? v : null;
    case "transform":
      return TRANSFORM.test(v) && v.length <= 400 ? v : null;
    case "number":
      return NUMBER.test(v) ? v : null;
    case "keyword":
      return KEYWORD.test(v) ? v : null;
    case "id":
      return ID.test(v) ? `${prefix}${v}` : null;
    case "href":
      return /^#[A-Za-z][\w:.-]{0,63}$/.test(v) ? `#${prefix}${v.slice(1)}` : null;
    case "url":
    case "paint": {
      if (v === "none") return v;
      if (!ANY_URL.test(v)) return kind === "paint" && v.length <= 80 ? v : null;
      // A reference may only point at an id of this drawing (a colour may follow as a fallback).
      const rewritten = v.replace(LOCAL_URL, (_m, _quote, id: string) => `url(#${prefix}${id})`);
      const refs = [...rewritten.matchAll(/url\(#([^)]*)\)/g)].map((m) => m[1]);
      const rest = rewritten.replace(/url\(#[^)]*\)/g, "");
      if (ANY_URL.test(rest) || rest.length > 80) return null;
      return refs.every((ref) => definedRefs.has(ref)) ? rewritten : null;
    }
  }
}

/** Every id defined in the subtree, so a reference to something that is not there can be dropped. */
function collectIds(el: Element, prefix: string, into: Set<string>) {
  const id = el.getAttribute("id");
  if (id && ID.test(id)) into.add(`${prefix}${id}`);
  for (const child of Array.from(el.children)) collectIds(child, prefix, into);
}

function parseViewBox(svg: Element): ViewBox | null {
  const raw = svg.getAttribute("viewBox") ?? svg.getAttribute("viewbox");
  if (raw) {
    const n = raw.trim().split(/[\s,]+/).map(Number);
    if (n.length === 4 && n.every(Number.isFinite) && n[2] > 0 && n[3] > 0) return { x: n[0], y: n[1], w: n[2], h: n[3] };
  }
  const w = parseFloat(svg.getAttribute("width") ?? "");
  const h = parseFloat(svg.getAttribute("height") ?? "");
  if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) return { x: 0, y: 0, w, h };
  return null;
}

function setStyle(style: Record<string, string>, property: string, value: string) {
  style[camel(property)] = value;
}

/**
 * Parses and cleans an SVG. `prefix` makes the ids unique to one figure. Returns null when
 * there is no usable <svg> (none found, no size, or too large).
 */
export function parseDrawing(source: string, prefix: string): Drawing | null {
  if (typeof DOMParser === "undefined") return null;
  const doc = new DOMParser().parseFromString(`<!doctype html><body>${source}`, "text/html");
  const svg = doc.body.querySelector("svg");
  if (!svg) return null;
  const viewBox = parseViewBox(svg);
  if (!viewBox) return null;

  const defined = new Set<string>();
  collectIds(svg, prefix, defined);
  const ids: Record<string, string> = {};
  let count = 0;

  function build(el: Element, depth: number): SvgNode | null {
    const tag = TAGS[el.localName.toLowerCase()];
    if (!tag || depth > MAX_DEPTH || ++count > MAX_NODES) return null;

    const props: Record<string, string> = {};
    const style: Record<string, string> = {};

    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();

      if (name === "style") {
        for (const declaration of attr.value.split(";")) {
          const colon = declaration.indexOf(":");
          if (colon < 0) continue;
          const property = declaration.slice(0, colon).trim().toLowerCase();
          if (!STYLE_PROPS.has(property)) continue;
          const kind = ATTRS[property]?.[1];
          if (!kind) continue;
          const raw = declaration.slice(colon + 1).trim();
          if (THEME_VAR.test(raw)) setStyle(style, property, raw);
          else {
            const cleaned = cleanValue(kind, raw, prefix, defined);
            if (cleaned !== null) setStyle(style, property, cleaned);
          }
        }
        continue;
      }

      const rule = ATTRS[name];
      if (!rule) continue;
      const [reactName, kind] = rule;
      if (tag === "svg" && (name === "width" || name === "height" || name === "id" || name === "transform")) continue;

      // Colours may come from the theme: var(--fig-green). Presentation attributes don't take
      // var() everywhere, so these go through the style instead.
      if ((kind === "paint" || kind === "number") && THEME_VAR.test(attr.value.trim())) {
        setStyle(style, name, attr.value.trim());
        continue;
      }

      const cleaned = cleanValue(kind, attr.value, prefix, defined);
      if (cleaned === null) continue;
      if (kind === "id") ids[attr.value.trim()] = cleaned;
      props[reactName] = cleaned;
    }

    const children: (SvgNode | string)[] = [];
    for (const child of Array.from(el.childNodes)) {
      if (child.nodeType === 3 && (tag === "text" || tag === "tspan")) {
        const text = Array.from(child.textContent ?? "")
          .map((c) => (c.charCodeAt(0) < 32 ? " " : c))
          .join("")
          .slice(0, MAX_TEXT);
        if (text.trim()) children.push(text);
      } else if (child.nodeType === 1) {
        const node = build(child as Element, depth + 1);
        if (node) children.push(node);
      }
    }
    return { tag, props, style, children };
  }

  const root = build(svg, 0);
  if (!root || count > MAX_NODES) return null;

  root.props.viewBox = `${viewBox.x} ${viewBox.y} ${viewBox.w} ${viewBox.h}`;
  root.props.preserveAspectRatio = "xMidYMid meet";
  // Black is the default ink of SVG; here it is the text colour, so it works on dark paper too.
  if (!root.props.fill && !root.style.fill) root.props.fill = "currentColor";
  return { viewBox, root, ids };
}
