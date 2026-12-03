/**
 * Maths for the world map (components/charts/WorldMap): the projection, the
 * shape file's decoding, the value classes of the color scale, and the zoomed
 * view. Pure functions, no DOM, so they are unit-tested directly.
 */

// ---------------------------------------------------------------------------
// Projection
// ---------------------------------------------------------------------------

const A1 = 1.340264;
const A2 = -0.081106;
const A3 = 0.000893;
const A4 = 0.003796;
const M = Math.sqrt(3) / 2;
const RADIANS = Math.PI / 180;

/**
 * Equal Earth projection (Šavrič, Patterson and Jenny, 2018) of a point in
 * degrees onto the unit sphere's plane: x in ±2.7066, y in ±1.3174, north up.
 * Equal-area, so a country's size on screen is its true share of the land.
 */
export function equalEarth(lon: number, lat: number): [x: number, y: number] {
  const theta = Math.asin(M * Math.sin(lat * RADIANS));
  const t2 = theta * theta;
  const t6 = t2 * t2 * t2;
  const x = (lon * RADIANS * Math.cos(theta)) / (M * (A1 + 3 * A2 * t2 + t6 * (7 * A3 + 9 * A4 * t2)));
  const y = theta * (A1 + A2 * t2 + t6 * (A3 + A4 * t2));
  return [x, y];
}

export type Rect = { x: number; y: number; width: number; height: number };

/** The map is drawn 1,000 units wide; everything else follows from that. */
export const MAP_WIDTH = 1000;
/** Latitudes shown: north of Greenland down to Cape Horn (no Antarctica). */
export const MAP_NORTH = 84;
export const MAP_SOUTH = -57;

const SCALE = MAP_WIDTH / (2 * equalEarth(180, 0)[0]);
const TOP = equalEarth(0, MAP_NORTH)[1];

export const MAP_HEIGHT = Math.round((TOP - equalEarth(0, MAP_SOUTH)[1]) * SCALE);

/** The whole world in map units, with a margin so edge marks are not clipped. */
export const WORLD_VIEW: Rect = { x: -8, y: -8, width: MAP_WIDTH + 16, height: MAP_HEIGHT + 16 };

/** A point in degrees → map units (x right, y down; 0,0 is the top-left). */
export function projectPoint(lon: number, lat: number): [x: number, y: number] {
  const [x, y] = equalEarth(lon, lat);
  return [MAP_WIDTH / 2 + x * SCALE, (TOP - y) * SCALE];
}

// ---------------------------------------------------------------------------
// Shape file (public/geo/world-110m.json, built by scripts/geo/build-world.ts)
// ---------------------------------------------------------------------------

export type WorldCountry = {
  /** ISO 3166-1 numeric code ("356"). */
  id: string;
  /** ISO 3166-1 alpha-2 code ("IN"). */
  code: string;
  name: string;
  /** Closed rings of [longitude, latitude]; holes are rings too (even-odd fill). */
  rings: [number, number][][];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** Reads the shape file, undoing its integer delta encoding. Throws when it is not one. */
export function decodeWorld(file: unknown): WorldCountry[] {
  if (!isRecord(file) || !Array.isArray(file.countries)) throw new Error("Not a world shape file");
  const precision = typeof file.precision === "number" && file.precision > 0 ? file.precision : 1;
  return file.countries.map((raw: unknown) => {
    if (!isRecord(raw) || typeof raw.id !== "string" || typeof raw.code !== "string" || !Array.isArray(raw.rings)) {
      throw new Error("Malformed country in the world shape file");
    }
    const rings = raw.rings.map((flat: unknown) => {
      if (!Array.isArray(flat) || flat.length < 6 || flat.length % 2 !== 0) {
        throw new Error(`Malformed ring in ${raw.code}`);
      }
      const ring: [number, number][] = [];
      let x = 0;
      let y = 0;
      for (let i = 0; i < flat.length; i += 2) {
        x += Number(flat[i]);
        y += Number(flat[i + 1]);
        ring.push([x / precision, y / precision]);
      }
      return ring;
    });
    return { id: raw.id, code: raw.code, name: typeof raw.name === "string" ? raw.name : raw.code, rings };
  });
}

function round1(value: number): string {
  return String(Math.round(value * 10) / 10);
}

export type CountryOutline = {
  /** SVG path data in map units: every ring. */
  path: string;
  /**
   * Path of the pieces that make up the country at a glance: the largest ring
   * and any ring at least `MAIN_RING_SHARE` of its area. Outlines for selection
   * and focus follow this one, so Canada is one clean line instead of a tangle
   * around every Arctic island.
   */
  main: string;
  /** Bounds of the country's largest piece: the mainland, not far-off islands. */
  box: Rect;
};

/** A ring this large, relative to the country's largest, is part of its `main` outline. */
export const MAIN_RING_SHARE = 0.15;

/**
 * A country's SVG paths, and the box of its largest ring. The box is what the
 * map zooms to and anchors labels on, so France means France rather than
 * France plus French Guiana, and the United States does not span the Pacific.
 */
export function outlineCountry(rings: readonly (readonly [number, number][])[]): CountryOutline {
  const pieces: { path: string; area: number; box: Rect }[] = [];
  for (const ring of rings) {
    let path = "";
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let area = 0;
    let previous: [number, number] | null = null;
    let first: [number, number] | null = null;
    for (const [lon, lat] of ring) {
      const point = projectPoint(lon, lat);
      path += `${previous ? "L" : "M"}${round1(point[0])} ${round1(point[1])}`;
      if (previous) area += previous[0] * point[1] - point[0] * previous[1];
      else first = point;
      previous = point;
      if (point[0] < minX) minX = point[0];
      if (point[0] > maxX) maxX = point[0];
      if (point[1] < minY) minY = point[1];
      if (point[1] > maxY) maxY = point[1];
    }
    if (!previous || !first) continue;
    area = Math.abs(area + previous[0] * first[1] - first[0] * previous[1]) / 2;
    pieces.push({ path: `${path}Z`, area, box: { x: minX, y: minY, width: maxX - minX, height: maxY - minY } });
  }
  const largest = pieces.reduce<(typeof pieces)[number] | null>((best, piece) => (!best || piece.area > best.area ? piece : best), null);
  if (!largest) return { path: "", main: "", box: { x: 0, y: 0, width: 0, height: 0 } };
  return {
    path: pieces.map((piece) => piece.path).join(""),
    main: pieces
      .filter((piece) => piece === largest || piece.area >= largest.area * MAIN_RING_SHARE)
      .map((piece) => piece.path)
      .join(""),
    box: largest.box,
  };
}

// ---------------------------------------------------------------------------
// Value classes
// ---------------------------------------------------------------------------

const NICE_STEPS = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];

/** The round number (1, 1.5, 2, 2.5, 3, 4, 5, 6 or 8 × 10ⁿ) nearest to `value` on a log scale. */
function niceNumber(value: number): number {
  const magnitude = Math.pow(10, Math.floor(Math.log10(value)));
  const fraction = value / magnitude;
  let best = NICE_STEPS[0];
  for (const step of NICE_STEPS) {
    if (Math.abs(Math.log(step / fraction)) < Math.abs(Math.log(best / fraction))) best = step;
  }
  return Math.round(best * magnitude);
}

/**
 * Lower bounds of the color classes for a set of counts: at most `maxClasses`
 * of them, ascending, the first always 1. Class i holds values from bound i up
 * to (not including) bound i + 1; the last is open-ended.
 *
 * Click counts are heavy-tailed (one country with 40,000, forty with under
 * 100), so the bounds are spaced evenly on a log scale between the smallest
 * and the largest value and then rounded to numbers a legend can show:
 * 12…41,203 → 1, 60, 300, 1,500, 8,000. Fewer distinct values give fewer
 * classes. Values that are not positive have no class.
 */
export function computeBins(values: readonly number[], maxClasses = 5): number[] {
  const positive = values.filter((v) => Number.isFinite(v) && v >= 1).map(Math.floor);
  if (positive.length === 0) return [];
  const distinct = new Set(positive).size;
  const classes = Math.max(1, Math.min(maxClasses, distinct));
  const min = Math.min(...positive);
  const max = Math.max(...positive);
  const bounds = [1];
  if (classes === 1 || max <= min) return bounds;
  const ratio = max / min;
  for (let i = 1; i < classes; i++) {
    const raw = min * Math.pow(ratio, i / classes);
    const bound = Math.max(bounds[bounds.length - 1] + 1, niceNumber(raw));
    if (bound > max) break;
    bounds.push(bound);
  }
  return bounds;
}

/** Index of the class `value` falls in, or -1 when it has none (no clicks). */
export function binIndex(value: number, bounds: readonly number[]): number {
  if (!Number.isFinite(value) || value < 1) return -1;
  let index = -1;
  for (let i = 0; i < bounds.length; i++) {
    if (value >= bounds[i]) index = i;
    else break;
  }
  return index;
}

const RAMP_STEPS: Record<number, number[]> = {
  1: [3],
  2: [1, 3],
  3: [0, 2, 4],
  4: [0, 1, 3, 4],
  5: [0, 1, 2, 3, 4],
};

/**
 * Which of the five ramp steps (0 lightest … 4 darkest) each of `classCount`
 * classes wears, so that two or three classes still span light to dark.
 */
export function rampSteps(classCount: number): number[] {
  return RAMP_STEPS[Math.max(1, Math.min(5, Math.floor(classCount)))] ?? RAMP_STEPS[5];
}

// ---------------------------------------------------------------------------
// Zoomed view
// ---------------------------------------------------------------------------

export type FitItem = { box: Rect; value: number };

export type FitResult = {
  /** The view box to show, with the same aspect ratio as `world`. */
  view: Rect;
  /** Sum of the values of the items inside the view. */
  inView: number;
  /** How many items (with a value) are outside it. */
  outside: number;
};

/** Share of all clicks the zoomed view has to keep in sight. */
export const FIT_MIN_SHARE = 0.65;
/** The view never gets narrower than this share of the world's width. */
export const FIT_MIN_WIDTH = 0.22;
/** A fit this wide is the world map again: not worth a button. */
export const FIT_MAX_WIDTH = 0.85;

function centerInside(box: Rect, view: Rect): boolean {
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  return cx >= view.x && cx <= view.x + view.width && cy >= view.y && cy <= view.y + view.height;
}

/** `box` with padding, grown to the world's aspect ratio and kept inside it. */
function frame(box: Rect, world: Rect): Rect {
  const aspect = world.width / world.height;
  const pad = Math.max(12, 0.1 * Math.max(box.width, box.height));
  let width = Math.max(box.width + 2 * pad, world.width * FIT_MIN_WIDTH);
  let height = Math.max(box.height + 2 * pad, width / aspect);
  width = height * aspect;
  if (width >= world.width) return world;
  height = width / aspect;
  const clamp = (value: number, low: number, high: number) => Math.min(Math.max(value, low), high);
  return {
    x: clamp(box.x + box.width / 2 - width / 2, world.x, world.x + world.width - width),
    y: clamp(box.y + box.height / 2 - height / 2, world.y, world.y + world.height - height),
    width,
    height,
  };
}

/**
 * The view for "Fit to data": the tightest window around the top countries
 * that still holds at least `FIT_MIN_SHARE` of the clicks.
 *
 * Fitting every country with a click would be the whole world as soon as one
 * visitor is far away, which is the ocean of gray the zoom is there to avoid.
 * So countries are added largest first until the window (padded, and never
 * narrower than `FIT_MIN_WIDTH` of the world) covers enough of the total,
 * counting everything that happens to fall inside it. Returns null when there
 * is nothing to fit or the result is practically the world.
 */
export function fitView(items: readonly FitItem[], world: Rect): FitResult | null {
  const ranked = items.filter((item) => item.value > 0).sort((a, b) => b.value - a.value);
  const total = ranked.reduce((sum, item) => sum + item.value, 0);
  if (ranked.length === 0 || total <= 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const item of ranked) {
    minX = Math.min(minX, item.box.x);
    minY = Math.min(minY, item.box.y);
    maxX = Math.max(maxX, item.box.x + item.box.width);
    maxY = Math.max(maxY, item.box.y + item.box.height);
    const view = frame({ x: minX, y: minY, width: maxX - minX, height: maxY - minY }, world);
    if (view.width >= world.width * FIT_MAX_WIDTH) return null;
    let inView = 0;
    let outside = 0;
    for (const other of ranked) {
      if (centerInside(other.box, view)) inView += other.value;
      else outside += 1;
    }
    if (inView >= total * FIT_MIN_SHARE) return { view, inView, outside };
  }
  return null;
}
