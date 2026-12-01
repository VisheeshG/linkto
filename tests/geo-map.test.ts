import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  FIT_MAX_WIDTH,
  FIT_MIN_SHARE,
  FIT_MIN_WIDTH,
  MAP_HEIGHT,
  MAP_NORTH,
  MAP_SOUTH,
  MAP_WIDTH,
  WORLD_VIEW,
  binIndex,
  computeBins,
  decodeWorld,
  equalEarth,
  fitView,
  outlineCountry,
  projectPoint,
  rampSteps,
  type Rect,
  type WorldCountry,
} from "@/lib/geo-map";
import { POINT_COUNTRIES, SHAPE_COUNTRIES } from "@/lib/geo-names";

const WORLD_FILE = path.join(__dirname, "../public/geo/world-110m.json");
/** The task's budget is "well under 150 KB"; this leaves room for a finer precision, not for a bigger map. */
const SIZE_BUDGET_BYTES = 100_000;

function loadWorld(): WorldCountry[] {
  return decodeWorld(JSON.parse(readFileSync(WORLD_FILE, "utf8")));
}

/** Even-odd point-in-polygon over all of a country's rings. */
function contains(country: WorldCountry, lon: number, lat: number): boolean {
  let inside = false;
  for (const ring of country.rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i];
      const [xj, yj] = ring[j];
      if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}

describe("equalEarth", () => {
  it("maps known points (values of the published formula)", () => {
    expect(equalEarth(0, 0)).toEqual([0, 0]);
    // The equator's end and the pole: the projection's bounds.
    expect(equalEarth(180, 0)[0]).toBeCloseTo(2.70663, 4);
    expect(equalEarth(180, 0)[1]).toBeCloseTo(0, 10);
    expect(equalEarth(0, 90)[0]).toBeCloseTo(0, 10);
    expect(equalEarth(0, 90)[1]).toBeCloseTo(1.31737, 4);
    // The pole line is a line, not a point: the map has a flat top.
    expect(equalEarth(180, 90)[0]).toBeCloseTo(1.60359, 4);
    // Width to height of the whole projection, as published: 2.0546.
    expect(equalEarth(180, 0)[0] / equalEarth(0, 90)[1]).toBeCloseTo(2.05458, 4);
    // 45° N on the central meridian and New Delhi (77.21° E, 28.61° N),
    // worked out by hand from the paper's polynomial.
    expect(equalEarth(0, 45)[1]).toBeCloseTo(0.86023, 4);
    const delhi = equalEarth(77.21, 28.61);
    expect(delhi[0]).toBeCloseTo(1.09267, 4);
    expect(delhi[1]).toBeCloseTo(0.56677, 4);
  });

  it("is symmetric about the equator and the central meridian", () => {
    for (const [lon, lat] of [
      [30, 20],
      [120, 60],
      [77.2, 28.6],
      [179, 83],
    ]) {
      const [x, y] = equalEarth(lon, lat);
      expect(equalEarth(-lon, lat)).toEqual([-x, y]);
      expect(equalEarth(lon, -lat)).toEqual([x, -y]);
    }
  });

  it("is linear in longitude along a parallel", () => {
    for (const lat of [0, 30, 60, 80]) {
      expect(equalEarth(90, lat)[0]).toBeCloseTo(equalEarth(180, lat)[0] / 2, 10);
      expect(equalEarth(90, lat)[1]).toBeCloseTo(equalEarth(0, lat)[1], 10);
    }
  });

  it("preserves area: a 1°×1° cell covers the same area × cos(latitude) everywhere", () => {
    const cellArea = (lon: number, lat: number) => {
      const d = 0.01;
      const [x0, y0] = equalEarth(lon, lat);
      const [x1] = equalEarth(lon + d, lat);
      const [, y1] = equalEarth(lon, lat + d);
      return ((x1 - x0) * (y1 - y0)) / (d * d) / Math.cos((lat * Math.PI) / 180);
    };
    const atEquator = cellArea(0, 0);
    for (const [lon, lat] of [
      [0, 20],
      [77, 28],
      [-100, 45],
      [150, -35],
      [20, 70],
    ]) {
      expect(cellArea(lon, lat) / atEquator).toBeCloseTo(1, 2);
    }
  });
});

describe("projectPoint", () => {
  it("fits the world into the map box", () => {
    expect(projectPoint(0, MAP_NORTH)[0]).toBeCloseTo(MAP_WIDTH / 2, 6);
    expect(projectPoint(0, MAP_NORTH)[1]).toBeCloseTo(0, 6);
    expect(projectPoint(-180, 0)[0]).toBeCloseTo(0, 6);
    expect(projectPoint(180, 0)[0]).toBeCloseTo(MAP_WIDTH, 6);
    expect(projectPoint(0, MAP_SOUTH)[1]).toBeCloseTo(MAP_HEIGHT, 0);
    expect(MAP_HEIGHT).toBe(435);
    expect(WORLD_VIEW.width / WORLD_VIEW.height).toBeCloseTo(2.25, 2);
  });

  it("puts north up and east right", () => {
    const delhi = projectPoint(77.21, 28.61);
    const london = projectPoint(-0.13, 51.5);
    const sydney = projectPoint(151.2, -33.87);
    expect(london[0]).toBeLessThan(delhi[0]);
    expect(delhi[0]).toBeLessThan(sydney[0]);
    expect(london[1]).toBeLessThan(delhi[1]);
    expect(delhi[1]).toBeLessThan(sydney[1]);
    expect(delhi[0]).toBeCloseTo(701.85, 1);
    expect(delhi[1]).toBeCloseTo(136.69, 1);
  });

  it("keeps every small-place dot inside the map", () => {
    for (const [code, , lon, lat] of POINT_COUNTRIES) {
      const [x, y] = projectPoint(lon, lat);
      expect(x, code).toBeGreaterThanOrEqual(0);
      expect(x, code).toBeLessThanOrEqual(MAP_WIDTH);
      expect(y, code).toBeGreaterThanOrEqual(0);
      expect(y, code).toBeLessThanOrEqual(MAP_HEIGHT);
    }
  });
});

describe("computeBins", () => {
  it("spaces a heavy-tailed set on a log scale with round bounds", () => {
    const values = [41203, 7488, 2042, 1938, 1631, 1384, 901, 731, 338, 288, 233, 175, 130, 12];
    const bounds = computeBins(values);
    expect(bounds).toEqual([1, 60, 300, 1500, 8000]);
    expect(values.map((value) => binIndex(value, bounds))).toEqual([4, 3, 3, 3, 3, 2, 2, 2, 2, 1, 1, 1, 1, 0]);
  });

  it("never returns more classes than asked for or than there are distinct values", () => {
    expect(computeBins([5, 5, 5])).toEqual([1]);
    expect(computeBins([7])).toEqual([1]);
    expect(computeBins([1, 2])).toHaveLength(2);
    expect(computeBins([10, 1000]).length).toBeLessThanOrEqual(2);
    expect(computeBins([3, 30, 300], 5).length).toBeLessThanOrEqual(3);
    const many = Array.from({ length: 80 }, (_, i) => Math.round(50_000 / (i + 1) ** 1.6) + 1);
    expect(computeBins(many)).toHaveLength(5);
    expect(computeBins(many, 3)).toHaveLength(3);
  });

  it("returns ascending whole bounds that start at 1 and stay within the data", () => {
    const sets = [
      [1, 2, 3, 4, 5, 6],
      [1, 1, 1, 2],
      [9, 10, 11, 12, 13],
      [100, 101, 102, 103, 104, 105],
      [1, 1_000_000],
      [3, 17, 250, 4100, 90_000, 2_500_000],
      Array.from({ length: 40 }, (_, i) => i * i + 1),
    ];
    for (const values of sets) {
      const bounds = computeBins(values);
      expect(bounds[0]).toBe(1);
      for (let i = 1; i < bounds.length; i++) {
        expect(Number.isInteger(bounds[i])).toBe(true);
        expect(bounds[i]).toBeGreaterThan(bounds[i - 1]);
      }
      expect(bounds[bounds.length - 1]).toBeLessThanOrEqual(Math.max(...values));
      // The largest value is always in the darkest class there is.
      expect(binIndex(Math.max(...values), bounds)).toBe(bounds.length - 1);
    }
  });

  it("gives values that are not positive no class", () => {
    expect(computeBins([])).toEqual([]);
    expect(computeBins([0, -4, Number.NaN, Number.POSITIVE_INFINITY])).toEqual([]);
    expect(computeBins([0, 12, Number.NaN])).toEqual([1]);
  });
});

describe("binIndex", () => {
  const bounds = [1, 60, 300, 1500, 8000];
  it("puts a value in the class whose lower bound it has reached", () => {
    expect(binIndex(1, bounds)).toBe(0);
    expect(binIndex(59, bounds)).toBe(0);
    expect(binIndex(60, bounds)).toBe(1);
    expect(binIndex(7999, bounds)).toBe(3);
    expect(binIndex(8000, bounds)).toBe(4);
    expect(binIndex(10_000_000, bounds)).toBe(4);
  });
  it("has no class for nothing", () => {
    expect(binIndex(0, bounds)).toBe(-1);
    expect(binIndex(-3, bounds)).toBe(-1);
    expect(binIndex(Number.NaN, bounds)).toBe(-1);
    expect(binIndex(5, [])).toBe(-1);
  });
});

describe("rampSteps", () => {
  it("spreads fewer classes over the whole ramp, light to dark", () => {
    expect(rampSteps(5)).toEqual([0, 1, 2, 3, 4]);
    expect(rampSteps(3)).toEqual([0, 2, 4]);
    expect(rampSteps(2)).toEqual([1, 3]);
    expect(rampSteps(1)).toEqual([3]);
    for (let n = 1; n <= 5; n++) {
      const steps = rampSteps(n);
      expect(steps).toHaveLength(n);
      expect([...steps].sort((a, b) => a - b)).toEqual(steps);
    }
    expect(rampSteps(0)).toEqual(rampSteps(1));
    expect(rampSteps(9)).toEqual(rampSteps(5));
  });
});

describe("fitView", () => {
  const boxAt = (lon: number, lat: number, size = 20): Rect => {
    const [x, y] = projectPoint(lon, lat);
    return { x: x - size / 2, y: y - size / 2, width: size, height: size };
  };
  const aspect = WORLD_VIEW.width / WORLD_VIEW.height;
  const inside = (box: Rect, view: Rect) =>
    box.x >= view.x && box.y >= view.y && box.x + box.width <= view.x + view.width && box.y + box.height <= view.y + view.height;

  it("zooms an India-heavy set onto India and says what is left out", () => {
    const india = boxAt(79, 22, 70);
    const fit = fitView(
      [
        { box: india, value: 6200 },
        { box: boxAt(-98, 39, 120), value: 1100 },
        { box: boxAt(54, 24, 8), value: 500 },
        { box: boxAt(-2, 54, 14), value: 400 },
        { box: boxAt(103.8, 1.35, 0), value: 300 },
      ],
      WORLD_VIEW
    );
    expect(fit).not.toBeNull();
    if (!fit) return;
    expect(inside(india, fit.view)).toBe(true);
    expect(fit.view.width).toBeLessThan(WORLD_VIEW.width * 0.5);
    expect(fit.view.width / fit.view.height).toBeCloseTo(aspect, 6);
    expect(fit.inView).toBeGreaterThanOrEqual(8500 * FIT_MIN_SHARE);
    expect(fit.outside).toBeGreaterThanOrEqual(2);
    expect(inside(fit.view, WORLD_VIEW)).toBe(true);
  });

  it("keeps a minimum extent around a single small place", () => {
    const fit = fitView([{ box: boxAt(103.8, 1.35, 0), value: 10 }], WORLD_VIEW);
    expect(fit?.view.width).toBeCloseTo(WORLD_VIEW.width * FIT_MIN_WIDTH, 6);
    expect(fit?.view.width && fit.view.width / fit.view.height).toBeCloseTo(aspect, 6);
    expect(fit?.outside).toBe(0);
    expect(fit?.inView).toBe(10);
  });

  it("stays inside the world when the data is at its edge", () => {
    const fit = fitView([{ box: boxAt(174, -41, 10), value: 5 }], WORLD_VIEW);
    expect(fit).not.toBeNull();
    if (fit) expect(inside(fit.view, WORLD_VIEW)).toBe(true);
  });

  it("offers no zoom when the data is spread over the world or there is none", () => {
    expect(fitView([], WORLD_VIEW)).toBeNull();
    expect(fitView([{ box: boxAt(0, 0), value: 0 }], WORLD_VIEW)).toBeNull();
    const spread = fitView(
      [
        { box: boxAt(-120, 45), value: 100 },
        { box: boxAt(140, -30), value: 100 },
        { box: boxAt(10, 50), value: 100 },
        { box: boxAt(-60, -20), value: 100 },
      ],
      WORLD_VIEW
    );
    expect(spread).toBeNull();
    expect(FIT_MAX_WIDTH).toBeLessThan(1);
  });
});

describe("the shape file (public/geo/world-110m.json)", () => {
  const countries = loadWorld();
  const byCode = new Map(countries.map((country) => [country.code, country]));

  it("stays under the size budget", () => {
    expect(statSync(WORLD_FILE).size).toBeLessThan(SIZE_BUDGET_BYTES);
  });

  it("gives every country a name, an ISO numeric id and an alpha-2 code, each once", () => {
    expect(countries.length).toBeGreaterThanOrEqual(170);
    for (const country of countries) {
      expect(country.name.trim().length, country.id).toBeGreaterThan(1);
      expect(country.id, country.name).toMatch(/^\d{3}$/);
      expect(country.code, country.name).toMatch(/^[A-Z]{2}$/);
    }
    expect(new Set(countries.map((country) => country.id)).size).toBe(countries.length);
    expect(new Set(countries.map((country) => country.code)).size).toBe(countries.length);
    expect(new Set(countries.map((country) => country.name)).size).toBe(countries.length);
  });

  it("is exactly the table in lib/geo-names.ts, without Antarctica", () => {
    expect(countries.map((country) => `${country.code} ${country.id} ${country.name}`).sort()).toEqual(
      SHAPE_COUNTRIES.map(([code, id, name]) => `${code} ${id} ${name}`).sort()
    );
    expect(byCode.has("AQ")).toBe(false);
    expect(countries.some((country) => /antarctica/i.test(country.name))).toBe(false);
    for (const [code] of POINT_COUNTRIES) expect(byCode.has(code), code).toBe(false);
  });

  it("holds closed rings of real coordinates north of Antarctica", () => {
    for (const country of countries) {
      expect(country.rings.length, country.name).toBeGreaterThan(0);
      for (const ring of country.rings) {
        expect(ring.length, country.name).toBeGreaterThanOrEqual(3);
        for (const [lon, lat] of ring) {
          expect(Math.abs(lon), country.name).toBeLessThanOrEqual(180);
          expect(lat, country.name).toBeLessThanOrEqual(MAP_NORTH);
          expect(lat, country.name).toBeGreaterThanOrEqual(MAP_SOUTH);
        }
      }
    }
  });

  it("has no ring that crosses the antimeridian", () => {
    for (const country of countries) {
      for (const ring of country.rings) {
        for (let i = 0; i < ring.length; i++) {
          const step = Math.abs(ring[i][0] - ring[(i + 1) % ring.length][0]);
          expect(step, country.name).toBeLessThan(180);
        }
      }
    }
    // Russia is cut in two there: both sides of the Bering end are still Russia.
    const russia = byCode.get("RU");
    expect(russia && contains(russia, 177.5, 64.7)).toBe(true);
    expect(russia && contains(russia, -175, 66.5)).toBe(true);
    expect(russia && contains(russia, 0, 66.5)).toBe(false);
  });

  it("puts capitals inside their countries", () => {
    const capitals: [code: string, lon: number, lat: number][] = [
      ["IN", 77.21, 28.61],
      ["US", -77.04, 38.9],
      ["GB", -0.13, 51.5],
      ["AE", 54.37, 24.45],
      ["CA", -75.7, 45.42],
      ["AU", 149.13, -35.28],
      ["DE", 13.4, 52.52],
      ["NP", 85.32, 27.72],
      ["BD", 90.41, 23.81],
      ["LK", 80.64, 7.29],
      ["BR", -47.88, -15.79],
      ["ZA", 28.19, -25.75],
      ["JP", 139.69, 35.69],
      ["RU", 37.62, 55.75],
      ["CY", 33.36, 35.17],
      ["SO", 45.32, 2.05],
    ];
    for (const [code, lon, lat] of capitals) {
      const country = byCode.get(code);
      expect(country, code).toBeDefined();
      if (country) expect(contains(country, lon, lat), code).toBe(true);
    }
    // And not inside a neighbour.
    const pakistan = byCode.get("PK");
    expect(pakistan && contains(pakistan, 77.21, 28.61)).toBe(false);
  });

  it("outlines a country as a path with the box of its mainland", () => {
    const france = byCode.get("FR");
    const india = byCode.get("IN");
    expect(france && india).toBeTruthy();
    if (!france || !india) return;
    const outline = outlineCountry(france.rings);
    expect(outline.path.startsWith("M")).toBe(true);
    expect(outline.path.endsWith("Z")).toBe(true);
    expect(outline.path.split("Z").length - 1).toBe(france.rings.length);
    // Paris is inside the box; French Guiana is not.
    const paris = projectPoint(2.35, 48.86);
    const cayenne = projectPoint(-52.33, 4.92);
    const within = (p: [number, number], b: Rect) => p[0] >= b.x && p[0] <= b.x + b.width && p[1] >= b.y && p[1] <= b.y + b.height;
    expect(within(paris, outline.box)).toBe(true);
    expect(within(cayenne, outline.box)).toBe(false);
    // The main outline leaves small islands out: Corsica, the Arctic archipelago.
    expect(france.rings).toHaveLength(3);
    expect(outline.main.split("Z").length - 1).toBe(2);
    const canada = byCode.get("CA");
    const usa = byCode.get("US");
    const japan = byCode.get("JP");
    expect(canada && outlineCountry(canada.rings).main.split("Z").length - 1).toBe(1);
    expect(canada && canada.rings.length).toBeGreaterThan(10);
    // Alaska and Hokkaido are large enough to stay.
    expect(usa && outlineCountry(usa.rings).main.split("Z").length - 1).toBe(2);
    expect(japan && outlineCountry(japan.rings).main.split("Z").length - 1).toBeGreaterThanOrEqual(2);
    expect(outlineCountry([])).toEqual({ path: "", main: "", box: { x: 0, y: 0, width: 0, height: 0 } });
    const indiaBox = outlineCountry(india.rings).box;
    expect(within(projectPoint(77.21, 28.61), indiaBox)).toBe(true);
    expect(indiaBox.width).toBeGreaterThan(50);
    expect(indiaBox.width).toBeLessThan(120);
  });
});

describe("decodeWorld", () => {
  it("undoes the delta encoding", () => {
    const [country] = decodeWorld({
      precision: 10,
      countries: [{ id: "999", code: "ZZ", name: "Testland", rings: [[100, 200, 10, 0, 0, 10, -10, 0]] }],
    });
    expect(country).toEqual({
      id: "999",
      code: "ZZ",
      name: "Testland",
      rings: [
        [
          [10, 20],
          [11, 20],
          [11, 21],
          [10, 21],
        ],
      ],
    });
  });

  it("rejects what is not a shape file", () => {
    expect(() => decodeWorld(null)).toThrow();
    expect(() => decodeWorld({})).toThrow();
    expect(() => decodeWorld({ countries: [{ id: "1" }] })).toThrow();
    expect(() => decodeWorld({ countries: [{ id: "004", code: "AF", rings: [[1, 2, 3]] }] })).toThrow();
  });
});
