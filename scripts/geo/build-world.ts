/**
 * Builds public/geo/world-110m.json, the country shapes of the analytics map.
 *
 *   npm pack world-atlas@2.0.2 && tar -xzf world-atlas-2.0.2.tgz      # anywhere outside the repo
 *   npx tsx scripts/geo/build-world.ts path/to/package/countries-110m.json
 *
 * Input: world-atlas' countries-110m TopoJSON (ISC licence; Natural Earth
 * 1:110m public-domain data). It is not a dependency of the app: the output is
 * committed and only needs rebuilding when the format or the code table in
 * lib/geo-names.ts changes.
 *
 * What it does:
 * - decodes the topology's shared arcs into plain rings per country;
 * - drops Antarctica;
 * - cuts the rings that cross the antimeridian (Russia, Fiji) in two, so they
 *   can be drawn flat;
 * - folds the two regions without an ISO code into the country ISO (and so
 *   every IP location provider) counts them under: N. Cyprus into Cyprus,
 *   Somaliland into Somalia, removing the border between them;
 * - gives every country its ISO alpha-2 code and a full English name from
 *   lib/geo-names.ts (the source abbreviates: "Dem. Rep. Congo");
 * - rounds coordinates to 1/PRECISION of a degree and delta-encodes them.
 *
 * Output format (see `decodeWorld` in lib/geo-map.ts):
 *   { v, source, precision, countries: [{ id, code, name, rings }] }
 * `id` is the ISO 3166-1 numeric code. Each ring is a flat integer array
 * [x0, y0, dx1, dy1, dx2, dy2, ...] in units of 1/precision degrees
 * (x = longitude, y = latitude), closed implicitly. Holes are ordinary rings:
 * draw with the even-odd fill rule.
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { SHAPE_COUNTRIES } from "../../lib/geo-names";

/** Units per degree: 20 = 0.05°, about 5 km, finer than the 1:110m source needs. */
const PRECISION = 20;
const SOURCE = "world-atlas 2.0.2 countries-110m (ISC), from Natural Earth 1:110m (public domain)";

const DROP = new Set(["Antarctica"]);
/** Source name → source name of the country it is folded into. */
const MERGE_INTO: Record<string, string> = { "N. Cyprus": "Cyprus", Somaliland: "Somalia" };
/** Source features that carry no ISO numeric id. */
const ID_BY_SOURCE_NAME: Record<string, string> = { Kosovo: "983" };

type Geometry = {
  type: "Polygon" | "MultiPolygon";
  id?: string;
  properties: { name: string };
  arcs: number[][] | number[][][];
};
type Topology = {
  transform: { scale: [number, number]; translate: [number, number] };
  arcs: [number, number][][];
  objects: { countries: { geometries: Geometry[] } };
};
type Point = [number, number];

const input = process.argv[2];
if (!input) {
  console.error("Usage: npx tsx scripts/geo/build-world.ts <countries-110m.json> [output.json]");
  process.exit(1);
}
const output = process.argv[3] ?? path.join(__dirname, "../../public/geo/world-110m.json");
const topology = JSON.parse(readFileSync(input, "utf8")) as Topology;

// Arcs are delta-encoded integers; undo that and the quantization transform.
const { scale, translate } = topology.transform;
const arcs: Point[][] = topology.arcs.map((arc) => {
  let x = 0;
  let y = 0;
  return arc.map(([dx, dy]) => {
    x += dx;
    y += dy;
    return [x * scale[0] + translate[0], y * scale[1] + translate[1]] as Point;
  });
});

/** Points of arc `index`; a negative index is arc `~index` walked backwards. */
function arcPoints(index: number): Point[] {
  return index >= 0 ? arcs[index] : [...arcs[~index]].reverse();
}

function ringsOf(geometry: Geometry): number[][] {
  return geometry.type === "Polygon"
    ? (geometry.arcs as number[][])
    : (geometry.arcs as number[][][]).flat();
}

/**
 * Joins the rings of several geometries into the rings of their union: an arc
 * walked in both directions is a border inside the union and goes away; the
 * rest are stitched end to start.
 */
function dissolve(rings: number[][]): number[][] {
  const used = rings.flat();
  const all = new Set(used);
  const outer = used.filter((arc) => !all.has(~arc));
  if (outer.length === used.length) return rings;
  const key = (p: Point) => `${p[0]},${p[1]}`;
  const startsAt = new Map<string, number[]>();
  for (const arc of outer) {
    const k = key(arcPoints(arc)[0]);
    startsAt.set(k, [...(startsAt.get(k) ?? []), arc]);
  }
  const left = new Set(outer);
  const result: number[][] = [];
  for (const first of outer) {
    if (!left.has(first)) continue;
    const ring: number[] = [];
    let arc: number | undefined = first;
    while (arc !== undefined && left.has(arc)) {
      left.delete(arc);
      ring.push(arc);
      const points = arcPoints(arc);
      arc = (startsAt.get(key(points[points.length - 1])) ?? []).find((next) => left.has(next));
    }
    result.push(ring);
  }
  return result;
}

/** A ring of arcs as [longitude, latitude] points in degrees. */
function ringCoords(ring: number[]): Point[] {
  return ring.flatMap((arc) => arcPoints(arc));
}

/** The part of a closed ring on one side of the meridian `lon` (Sutherland-Hodgman). */
function clipAtMeridian(points: Point[], lon: number, keepEast: boolean): Point[] {
  const inside = (p: Point) => (keepEast ? p[0] >= lon : p[0] <= lon);
  const result: Point[] = [];
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    if (inside(a)) result.push(a);
    if (inside(a) !== inside(b)) {
      const t = (lon - a[0]) / (b[0] - a[0]);
      result.push([lon, a[1] + t * (b[1] - a[1])]);
    }
  }
  return result;
}

/**
 * Cuts a ring that crosses the antimeridian (Russia's Chukotka, Fiji) into a
 * piece on each side. The source stores such a ring with longitudes that jump
 * from 180 to -180, which a globe renderer understands and a flat SVG path
 * draws as a stripe across the whole map.
 */
function splitAtAntimeridian(points: Point[]): Point[][] {
  // Make the longitudes continuous: past 180 they carry on to 181, 182...
  let offset = 0;
  const unwrapped: Point[] = points.map((point, i) => {
    if (i > 0) {
      const step = point[0] - points[i - 1][0];
      if (step > 180) offset -= 360;
      else if (step < -180) offset += 360;
    }
    return [point[0] + offset, point[1]];
  });
  const lons = unwrapped.map((point) => point[0]);
  const min = Math.min(...lons);
  const max = Math.max(...lons);
  if (min >= -180 && max <= 180) return [unwrapped];
  const cut = max > 180 ? 180 : -180;
  const shift = (piece: Point[], by: number) => piece.map(([lon, lat]) => [lon + by, lat] as Point);
  return max > 180
    ? [clipAtMeridian(unwrapped, cut, false), shift(clipAtMeridian(unwrapped, cut, true), -360)]
    : [clipAtMeridian(unwrapped, cut, true), shift(clipAtMeridian(unwrapped, cut, false), 360)];
}

/** Points rounded to integers of 1/PRECISION degrees, without repeats or the closing point. */
function roundRing(coords: Point[]): Point[] {
  const points: Point[] = [];
  for (const [lon, lat] of coords) {
    const p: Point = [Math.round(lon * PRECISION), Math.round(lat * PRECISION)];
    const last = points[points.length - 1];
    if (!last || last[0] !== p[0] || last[1] !== p[1]) points.push(p);
  }
  const first = points[0];
  const last = points[points.length - 1];
  if (points.length > 1 && first[0] === last[0] && first[1] === last[1]) points.pop();
  return points;
}

/** Twice the area of a ring of integer points; zero for a sliver left on the cut line. */
function area2(points: Point[]): number {
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(sum);
}

function encodeRing(points: Point[]): number[] {
  const flat: number[] = [points[0][0], points[0][1]];
  for (let i = 1; i < points.length; i++) {
    flat.push(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
  }
  return flat;
}

const codeTable = new Map(SHAPE_COUNTRIES.map(([code, id, name]) => [id, { code, name }]));
const geometries = topology.objects.countries.geometries;
const bySourceName = new Map(geometries.map((g) => [g.properties.name, g]));

const countries = geometries
  .filter((g) => !DROP.has(g.properties.name) && !(g.properties.name in MERGE_INTO))
  .map((geometry) => {
    const sourceName = geometry.properties.name;
    const id = geometry.id ?? ID_BY_SOURCE_NAME[sourceName];
    const entry = id ? codeTable.get(id) : undefined;
    if (!id || !entry) throw new Error(`No code for "${sourceName}" (id ${id}): add it to lib/geo-names.ts`);
    const parts = Object.entries(MERGE_INTO)
      .filter(([, target]) => target === sourceName)
      .map(([part]) => {
        const found = bySourceName.get(part);
        if (!found) throw new Error(`"${part}" is not in the source`);
        return found;
      });
    const rings = dissolve([geometry, ...parts].flatMap(ringsOf))
      .map(ringCoords)
      .flatMap(splitAtAntimeridian)
      .map(roundRing)
      .filter((points) => points.length >= 3 && area2(points) > 0)
      .map(encodeRing);
    if (rings.length === 0) throw new Error(`"${sourceName}" has no rings left`);
    return { id, code: entry.code, name: entry.name, rings };
  })
  .sort((a, b) => a.name.localeCompare(b.name, "en"));

const seen = new Set(countries.map((c) => c.id));
const missing = SHAPE_COUNTRIES.filter(([, id]) => !seen.has(id)).map(([, , name]) => name);
if (missing.length > 0) throw new Error(`In lib/geo-names.ts but not in the source: ${missing.join(", ")}`);

const json = JSON.stringify({ v: 1, source: SOURCE, precision: PRECISION, countries });
writeFileSync(output, json + "\n");
const pointCount = countries.reduce((n, c) => n + c.rings.reduce((m, r) => m + r.length / 2, 0), 0);
console.log(`${output}: ${countries.length} countries, ${pointCount} points, ${Buffer.byteLength(json) + 1} bytes`);
