/**
 * The Linkto logo, "Hinge": one stroke serves two letters. The arm of the k
 * rises, turns flat and becomes the crossbar of the t, so "link" runs into
 * "to" without a break. The mark is that k: stem, leg, and the cyan arm.
 *
 * Drawn once, here, and used everywhere: the page logo (components/BrandLogo),
 * the icon and social-card routes in app/, the redirect pages, and the files in
 * public/ and public/brand/ (scripts/build-brand-assets.ts writes those).
 * Two colours only: ink and cyan (the site's `brand-field`). See
 * docs/design-system.md, "Logo".
 */

export const BRAND_INK = "#0B1220";
export const BRAND_CYAN = "#16B8D4";
/** "Pages" in the Linkto Pages lockup: on white, and on ink. */
export const PAGES_GREY = "#5B6472";
export const PAGES_GREY_ON_INK = "#B6B8BC";

/* ---------------------------------------------------------------- drawings */

/** The k on a 64-unit grid: stem and leg (ink), then the arm (cyan). */
const MARK_STEM = "M10 6L20.8 6L20.8 58L10 58Z";
const MARK_LEG = "M25.7 32.66L52.58 58L37.42 58L21.44 42.94Z";
const MARK_INK = MARK_STEM + MARK_LEG;
const MARK_ARM =
  "M20.8 31.69L22.31 28.04A11.4 11.4 0 0 1 32.84 21L54 21L54 30.8L32.84 30.8A1.6 1.6 0 0 0 31.37 31.79L20.8 57.31Z";
/** The k's own box inside the grid. The grid around it is padding for icons, not the clear space (see the docs). */
export const MARK_BOX = { left: 10, top: 6, right: 54, bottom: 58 } as const;

/** The Linkto Pages sibling: the same cyan stroke leaves the stem and closes into the bowl of a p. */
const PAGES_INK = "M10.8 9.5L21.6 9.5L21.6 54.5L10.8 54.5Z";
const PAGES_BOWL =
  "M21.6 20.63L23.87 15.61A10.4 10.4 0 0 1 33.35 9.5L37.7 9.5A15.5 15.5 0 0 1 53.2 25L53.2 25.4A15.5 15.5 0 0 1 37.7 40.9L21.6 40.9L21.6 31.1L37.7 31.1A5.7 5.7 0 0 0 43.4 25.4L43.4 25A5.7 5.7 0 0 0 37.7 19.3L33.35 19.3A0.6 0.6 0 0 0 32.8 19.65L21.6 44.37Z";

/**
 * The wordmark: custom-drawn lowercase "linkto", baseline at y 160, x-height
 * 100, letters from x 0 to 457. The k's arm (cyan) runs into the t's crossbar.
 */
const WORD_INK =
  "M0 17L25 17L25 160L0 160ZM47 60L72 60L72 160L47 160ZM45.5 31A14 14 0 0 1 73.5 31A14 14 0 0 1 45.5 31ZM94 160L94 60L119 60L119 62.38A45 44 0 0 1 184 101.8L184 160L159 160L159 101.8A20 22 0 0 0 119 101.8L119 160ZM206 17L231 17L231 160L206 160ZM252.62 96.4L287.69 160L260.31 160L237.46 118.56ZM295 34L320 34L320 160L295 160ZM355 110A51 52.2 0 0 1 457 110A51 52.2 0 0 1 355 110ZM381.25 110A24.75 30.2 0 0 0 430.75 110A24.75 30.2 0 0 0 381.25 110Z";
const WORD_LIGATURE =
  "M231 108.52L257.35 70.01A23 23 0 0 1 276.33 60L350 60L350 82L276.33 82A1 1 0 0 0 275.5 82.44L231 147.48Z";
export const WORD_WIDTH = 457;

/**
 * "Pages" in Geist Medium, as outlines (no font needed), in wordmark units:
 * cap height matches the wordmark's ascenders, on the same baseline.
 */
const PAGES_GLYPHS: [number, string][] = [
  [491, "M86 0V710H351Q472 710 540.5 651.5Q609 593 609 489Q609 385 540.5 325.5Q472 266 351 266H194V0ZM194 364H348Q497 364 497 489Q497 611 348 611H194Z"],
  [614.5, "M224 -12Q141 -12 91.5 26.0Q42 64 42 133Q42 201 83.5 240.0Q125 279 212 296L395 331Q395 454 280 454Q229 454 200.0 431.0Q171 408 160 365L51 372Q66 452 125.5 498.0Q185 544 280 544Q388 544 444.5 486.5Q501 429 501 325V118Q501 99 507.5 91.5Q514 84 529 84H548V0Q534 -3 509 -3Q464 -3 437.5 15.5Q411 34 404 79V82Q384 40 335.0 14.0Q286 -12 224 -12ZM241 72Q313 72 354.0 113.0Q395 154 395 217V251L239 221Q191 212 171.5 192.5Q152 173 152 143Q152 109 175.5 90.5Q199 72 241 72Z"],
  [720.7, "M289 -162Q194 -162 134.0 -120.0Q74 -78 57 -9L167 -2Q178 -36 205.5 -55.0Q233 -74 289 -74Q355 -74 390.5 -46.0Q426 -18 426 39V116Q406 75 364.0 51.0Q322 27 271 27Q204 27 152.0 59.5Q100 92 71.0 150.5Q42 209 42 285Q42 361 70.5 419.5Q99 478 150.0 511.0Q201 544 267 544Q324 544 367.5 518.0Q411 492 430 448V532H532V42Q532 -56 466.5 -109.0Q401 -162 289 -162ZM288 117Q350 117 387.5 162.0Q425 207 426 286Q427 364 389.0 409.0Q351 454 288 454Q223 454 187.5 408.5Q152 363 152 286Q152 208 188.5 162.5Q225 117 288 117Z"],
  [834.8, "M294 -12Q216 -12 159.5 22.5Q103 57 72.5 119.5Q42 182 42 266Q42 350 72.5 412.5Q103 475 159.0 509.5Q215 544 291 544Q363 544 418.0 510.5Q473 477 503.5 414.0Q534 351 534 262V235H152Q156 157 193.5 118.0Q231 79 295 79Q342 79 372.5 100.5Q403 122 416 160L526 153Q505 78 443.5 33.0Q382 -12 294 -12ZM152 315H422Q417 386 381.0 420.0Q345 454 291 454Q234 454 197.5 418.5Q161 383 152 315Z"],
  [943.07, "M280 -12Q164 -12 106.0 38.5Q48 89 42 168L151 173Q158 129 187.0 103.0Q216 77 280 77Q330 77 356.5 93.0Q383 109 383 144Q383 164 374.0 177.0Q365 190 339.0 199.5Q313 209 262 218Q184 233 140.5 253.5Q97 274 79.0 304.5Q61 335 61 379Q61 451 116.0 497.5Q171 544 275 544Q348 544 395.0 519.5Q442 495 466.0 455.0Q490 415 495 369L386 363Q383 401 357.5 428.0Q332 455 273 455Q221 455 196.0 435.0Q171 415 171 383Q171 348 194.5 330.5Q218 313 283 303Q364 290 409.5 269.5Q455 249 474.0 218.5Q493 188 493 145Q493 70 434.0 29.0Q375 -12 280 -12Z"],
];
const PAGES_GLYPH_SCALE = 0.18797;

/**
 * Lockup: the mark's 64-unit grid scaled to the wordmark (1 grid unit = 2.8359
 * wordmark units), with its top at y -1.15, so the k stands as tall as the l.
 * The gap from the k's arm to the l is 31.76 grid units.
 */
export const LOCKUP_SCALE = 2.8359;
export const LOCKUP_TOP = -1.15;
export const LOCKUP_GAP = 31.76;

/* ------------------------------------------------------------- pixel snap */

export type MarkPaths = { ink: string; arm: string };

/**
 * A glyph's straight edges on one axis, in order. A pair is the two sides of
 * one stroke, snapped together so the stroke keeps its weight; a single is an
 * outer edge (a top, a baseline, the arm's end).
 */
type EdgeGroups = readonly (readonly [number] | readonly [number, number])[];

/** The k: across, the stem, then the arm's end; down, the top, the arm's flat run, the baseline. */
const MARK_EDGES: { x: EdgeGroups; y: EdgeGroups } = { x: [[10, 20.8], [54]], y: [[6], [21, 30.8], [58]] };
/** The p: across, the stem, then the bowl's right side; down, the bowl's top stroke (the stem's top), its bottom stroke, the foot. */
const PAGES_EDGES: { x: EdgeGroups; y: EdgeGroups } = {
  x: [[10.8, 21.6], [43.4, 53.2]],
  y: [[9.5, 19.3], [31.1, 40.9], [54.5]],
};

/**
 * Maps grid units so each edge lands on a whole pixel; everything between
 * follows in proportion. An outer edge goes to the nearest pixel (ties up and
 * left). A stroke's two sides each go to the pixel below or above them, and of
 * those four placements the one that best keeps the drawn width wins (width
 * error plus half the distance moved), so no edge moves a whole pixel and a
 * stroke never gains or loses a pixel to rounding alone.
 */
function snapAxis(groups: EdgeGroups, unit: number, origin: number): (v: number) => number {
  const knots: [number, number][] = [];
  let previous = -Infinity;
  const place = (edge: number, px: number) => {
    if (px <= previous) px = previous + 1; // never collapse a stroke below one pixel
    previous = px;
    knots.push([edge, (px - origin) / unit]);
  };
  const choices = (v: number) => (Number.isInteger(v) ? [v] : [Math.floor(v), Math.ceil(v)]);
  for (const group of groups) {
    const [a, b] = group.map((edge) => origin + edge * unit);
    if (group.length === 1) {
      place(group[0], Math.ceil(a - 0.5));
      continue;
    }
    let best = { from: Math.ceil(a - 0.5), to: Math.ceil(a - 0.5) + 1, cost: Infinity };
    for (const from of choices(a))
      for (const to of choices(b)) {
        if (to - from < 1) continue;
        const cost = Math.abs(to - from - (b - a)) + (Math.abs(from - a) + Math.abs(to - b)) / 2;
        if (cost < best.cost - 1e-9) best = { from, to, cost };
      }
    place(group[0], best.from);
    place(group[1], best.to);
  }
  return (v) => {
    const i = knots.findIndex(([edge]) => v <= edge);
    if (i === 0) return v + knots[0][1] - knots[0][0];
    if (i === -1) return v + knots[knots.length - 1][1] - knots[knots.length - 1][0];
    const [a, fa] = knots[i - 1];
    const [b, fb] = knots[i];
    return fa + ((v - a) * (fb - fa)) / (b - a);
  };
}

const round = (v: number) => String(Math.round(v * 100) / 100);

/**
 * Moves every point of an absolute M/L/A/Z path (the only commands drawn
 * here). An arc's radii stretch as its endpoints do, so a quarter turn stays a
 * quarter turn and meets its straight edges without a kink.
 */
function mapPath(d: string, fx: (v: number) => number, fy: (v: number) => number): string {
  let x = 0;
  let y = 0;
  return d.replace(/([MLA])([^MLAZ]+)/g, (_, cmd: string, args: string) => {
    const n = args.trim().split(/[\s,]+/).map(Number);
    if (cmd !== "A") {
      [x, y] = n;
      return `${cmd}${round(fx(x))} ${round(fy(y))}`;
    }
    const [rx, ry, rotation, large, sweep, ex, ey] = n;
    const sx = ex === x ? 1 : (fx(ex) - fx(x)) / (ex - x);
    const sy = ey === y ? 1 : (fy(ey) - fy(y)) / (ey - y);
    [x, y] = [ex, ey];
    return `A${round(rx * sx)} ${round(ry * sy)} ${rotation} ${large} ${sweep} ${round(fx(ex))} ${round(fy(ey))}`;
  });
}

/** A glyph's paths snapped to the pixels of `px` (see markPaths); the master from 64px up. */
function snapGlyph(paths: string[], edges: { x: EdgeGroups; y: EdgeGroups }, px: number, originX: number, originY: number) {
  if (px >= 64) return paths;
  const unit = px / 64;
  const fx = snapAxis(edges.x, unit, originX);
  const fy = snapAxis(edges.y, unit, originY);
  return paths.map((d) => mapPath(d, fx, fy));
}

/**
 * The k's paths for drawing at a given size. Below 64px its straight edges move
 * to whole pixels (by less than a pixel, keeping each stroke's weight; the
 * diagonals and curves follow), so the favicon and the header mark are crisp
 * instead of grey-edged; at 16px that makes the stem and the arm 3px each.
 * From 64px up, the master.
 *
 * @param px the rendered size of the 64-unit grid, in pixels
 * @param originX where the grid's x 0 falls, in pixels from a pixel boundary
 *        (default 0: the grid starts on a pixel). Pass `-10 * px / 64` when the
 *        drawing is cropped to start at the k's stem.
 * @param originY the same for y (a mark inset in a tile).
 */
export function markPaths(px = 64, originX = 0, originY = 0): MarkPaths {
  const [ink, arm] = snapGlyph([MARK_INK, MARK_ARM], MARK_EDGES, px, originX, originY);
  return { ink, arm };
}

/** The Linkto Pages p, snapped the same way: its stem and its cyan bowl. */
export function pagesMarkPaths(px = 64, originX = 0, originY = 0): { ink: string; bowl: string } {
  const [ink, bowl] = snapGlyph([PAGES_INK, PAGES_BOWL], PAGES_EDGES, px, originX, originY);
  return { ink, bowl };
}

/** The k's left and right edges at a given size, after snapping (see markPaths). */
export function markEdges(px = 64, originX = 0): { left: number; right: number } {
  if (px >= 64) return { left: MARK_BOX.left, right: MARK_BOX.right };
  const fx = snapAxis(MARK_EDGES.x, px / 64, originX);
  return { left: fx(MARK_BOX.left), right: fx(MARK_BOX.right) };
}

/* ---------------------------------------------------------- SVG documents */

const svgOpen = (viewBox: string, label: string | null) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}"${
    label ? ` role="img" aria-label="${label}"><title>${label}</title>` : ">"
  }`;

export type MarkColors = { ink: string; arm: string };

/**
 * Colour (ink k, cyan arm), reversed (white k, cyan arm, for dark grounds), or
 * one colour: all ink, or all white (the sheet's "REVERSED" tile).
 */
export const MARK_COLORS = {
  color: { ink: BRAND_INK, arm: BRAND_CYAN },
  reversed: { ink: "#FFFFFF", arm: BRAND_CYAN },
  mono: { ink: BRAND_INK, arm: BRAND_INK },
  monoWhite: { ink: "#FFFFFF", arm: "#FFFFFF" },
} satisfies Record<string, MarkColors>;

/**
 * The k alone on its 64-unit grid, transparent. `px` snaps it to the pixels of
 * that size (favicons); `inline` also sets that width and height and hides it
 * from screen readers, for drawing it inside an HTML page. The ink path has the
 * class "ink", so a page can recolour it.
 */
export function markSvg({
  colors = MARK_COLORS.color,
  px,
  label = "Linkto",
  darkInk,
  inline = false,
}: {
  colors?: MarkColors;
  px?: number;
  label?: string | null;
  /** Ink for dark browser chrome (`prefers-color-scheme: dark`), for the favicon. */
  darkInk?: string;
  inline?: boolean;
} = {}): string {
  const k = markPaths(px);
  const style = darkInk ? `<style>@media (prefers-color-scheme:dark){.ink{fill:${darkInk}}}</style>` : "";
  return [
    inline && px
      ? `<svg width="${px}" height="${px}" viewBox="0 0 64 64" aria-hidden="true">`
      : svgOpen("0 0 64 64", label),
    style,
    `<path class="ink" fill="${colors.ink}" d="${k.ink}"/>`,
    `<path fill="${colors.arm}" d="${k.arm}"/>`,
    `</svg>`,
  ].join("");
}

/** The Linkto Pages p on its 64-unit grid; `px` and `darkInk` as for markSvg (the Pages favicon). */
export function pagesMarkSvg({
  colors = MARK_COLORS.color,
  px,
  label = "Linkto Pages",
  darkInk,
}: { colors?: MarkColors; px?: number; label?: string | null; darkInk?: string } = {}) {
  const p = pagesMarkPaths(px);
  const style = darkInk ? `<style>@media (prefers-color-scheme:dark){.ink{fill:${darkInk}}}</style>` : "";
  return [
    svgOpen("0 0 64 64", label),
    style,
    `<path class="ink" fill="${colors.ink}" d="${p.ink}"/>`,
    `<path fill="${colors.arm}" d="${p.bowl}"/>`,
    `</svg>`,
  ].join("");
}

/** App icon tiles: the mark at 64% of the tile, centred; corners 14/64 (iOS and Android round their own: pass rounded false). */
export const APP_ICON = { markScale: 0.64, radius: 14 } as const;

export type AppIconTone = "ink" | "cyan";

/**
 * App icon on its tile: white k with a cyan arm on ink, or ink k with a white
 * arm on cyan. `product: "pages"` draws the Linkto Pages p (ink tile only).
 * `px` snaps the glyph to the pixels of a tile that size (the raster favicons).
 */
export function appIconSvg({
  product = "linkto",
  tone = "ink",
  rounded = true,
  px,
  label = product === "pages" ? "Linkto Pages" : "Linkto",
}: { product?: "linkto" | "pages"; tone?: AppIconTone; rounded?: boolean; px?: number; label?: string | null } = {}): string {
  const tile = tone === "ink" ? BRAND_INK : BRAND_CYAN;
  const ink = tone === "ink" ? "#FFFFFF" : BRAND_INK;
  const arm = tone === "ink" ? BRAND_CYAN : "#FFFFFF";
  const inset = (64 * (1 - APP_ICON.markScale)) / 2;
  // With px, the glyph's grid is markScale × px pixels, starting that many pixels into the tile.
  const glyphPx = px ? px * APP_ICON.markScale : 64;
  const glyphInset = px ? (px * (1 - APP_ICON.markScale)) / 2 : 0;
  const k = markPaths(glyphPx, glyphInset, glyphInset);
  const p = pagesMarkPaths(glyphPx, glyphInset, glyphInset);
  const [inkPath, armPath] = product === "pages" ? [p.ink, p.bowl] : [k.ink, k.arm];
  return [
    svgOpen("0 0 64 64", label),
    `<rect width="64" height="64"${rounded ? ` rx="${APP_ICON.radius}"` : ""} fill="${tile}"/>`,
    `<g transform="translate(${inset} ${inset}) scale(${APP_ICON.markScale})">`,
    `<path fill="${ink}" d="${inkPath}"/><path fill="${arm}" d="${armPath}"/>`,
    `</g></svg>`,
  ].join("");
}

export type WordmarkColors = { ink: string; ligature: string };

export const WORDMARK_COLORS = {
  color: { ink: BRAND_INK, ligature: BRAND_CYAN },
  reversed: { ink: "#FFFFFF", ligature: BRAND_CYAN },
  mono: { ink: BRAND_INK, ligature: BRAND_INK },
  monoWhite: { ink: "#FFFFFF", ligature: "#FFFFFF" },
} satisfies Record<string, WordmarkColors>;

/** The wordmark's two paths, for drawing inline (React, next/og). */
export const WORDMARK_PATHS = { ink: WORD_INK, ligature: WORD_LIGATURE } as const;
/** The mark's master paths, for drawing inline at large sizes. */
export const MARK_PATHS: MarkPaths = { ink: MARK_INK, arm: MARK_ARM };
/** The k in its three strokes, for the loading animation (components/LogoLoader), which draws them one by one. */
export const MARK_STROKES = { stem: MARK_STEM, leg: MARK_LEG, arm: MARK_ARM } as const;

/** The wordmark alone, cropped to its letters (x 0–457, the l's top to the o's foot). */
export function wordmarkSvg({ colors = WORDMARK_COLORS.color, label = "Linkto" }: { colors?: WordmarkColors; label?: string | null } = {}) {
  return [
    svgOpen(`0 17 ${WORD_WIDTH} 145.2`, label),
    `<path fill="${colors.ink}" d="${WORD_INK}"/>`,
    `<path fill="${colors.ligature}" d="${WORD_LIGATURE}"/>`,
    `</svg>`,
  ].join("");
}

/**
 * Header lockup: the mark, then the wordmark; Linkto Pages adds "Pages" in
 * Geist Medium. Cropped to the drawing (the k's stem on the left edge; for
 * Pages, the g's descender at the bottom). `tone: "reversed"` is for dark
 * grounds; "mono" and "monoWhite" draw everything, arm and "Pages" included,
 * in ink or in white.
 */
export function lockupSvg({
  product = "linkto",
  tone = "color",
  label = product === "pages" ? "Linkto Pages" : "Linkto",
  mark = true,
}: {
  product?: "linkto" | "pages";
  tone?: "color" | "reversed" | "mono" | "monoWhite";
  label?: string | null;
  /** false: the words alone ("linkto Pages" without the p), as pages.linkto.in's header shows them. */
  mark?: boolean;
} = {}) {
  const ink = tone === "color" || tone === "mono" ? BRAND_INK : "#FFFFFF";
  const cyan = tone === "mono" || tone === "monoWhite" ? ink : BRAND_CYAN;
  const grey = { color: PAGES_GREY, reversed: PAGES_GREY_ON_INK, mono: ink, monoWhite: ink }[tone];
  const markX = -(LOCKUP_GAP + MARK_BOX.right) * LOCKUP_SCALE;
  const [markInk, markArm, box] =
    product === "pages" ? [PAGES_INK, PAGES_BOWL, { left: 10.8, top: 9.5 }] : [MARK_INK, MARK_ARM, MARK_BOX];
  const left = mark ? markX + box.left * LOCKUP_SCALE : 0;
  const top = mark ? Math.min(17, LOCKUP_TOP + box.top * LOCKUP_SCALE) : 17;
  // Pages: the s's right side and the g's descender; Linkto: the o, and the k's foot.
  const right = product === "pages" ? 943.07 + 495 * PAGES_GLYPH_SCALE : WORD_WIDTH;
  const bottom =
    product === "pages" ? 160 + 162 * PAGES_GLYPH_SCALE : mark ? LOCKUP_TOP + MARK_BOX.bottom * LOCKUP_SCALE : 162.2;
  const viewBox = [left, top, right - left, bottom - top].map(round).join(" ");
  const pages =
    product === "pages"
      ? `<g fill="${grey}">${PAGES_GLYPHS.map(
          ([x, d]) => `<path transform="translate(${x} 160) scale(${PAGES_GLYPH_SCALE} -${PAGES_GLYPH_SCALE})" d="${d}"/>`,
        ).join("")}</g>`
      : "";
  return [
    svgOpen(viewBox, label),
    mark
      ? `<g transform="translate(${round(markX)} ${LOCKUP_TOP}) scale(${LOCKUP_SCALE})">` +
        `<path fill="${ink}" d="${markInk}"/><path fill="${cyan}" d="${markArm}"/></g>`
      : "",
    `<path fill="${ink}" d="${WORD_INK}"/><path fill="${cyan}" d="${WORD_LIGATURE}"/>`,
    pages,
    `</svg>`,
  ].join("");
}

/** An SVG document as a data: URL (next/og images, the redirect pages). */
export function svgDataUrl(svg: string): string {
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}
