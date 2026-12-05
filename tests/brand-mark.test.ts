import { describe, expect, it } from "vitest";
import {
  APP_ICON,
  BRAND_CYAN,
  MARK_PATHS,
  appIconSvg,
  lockupSvg,
  markEdges,
  markPaths,
  pagesMarkPaths,
} from "@/lib/brand-mark";

/** Every x or y coordinate of the straight (M/L) points in a path. */
function points(d: string): [number, number][] {
  return [...d.matchAll(/[ML]([\d.-]+) ([\d.-]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
}

describe("markPaths", () => {
  it("is the master drawing from 64px up", () => {
    expect(markPaths(64)).toEqual(MARK_PATHS);
    expect(markPaths(512)).toEqual(MARK_PATHS);
  });

  it.each([16, 20, 24, 28, 32, 40, 48])("puts the k's straight edges on whole pixels at %ipx", (px) => {
    const unit = px / 64;
    const k = markPaths(px);
    // The stem: a rectangle, the first four points of the ink path.
    const stem = points(k.ink).slice(0, 4);
    for (const [x, y] of stem) {
      expect(Math.abs(x * unit - Math.round(x * unit))).toBeLessThan(0.01);
      expect(Math.abs(y * unit - Math.round(y * unit))).toBeLessThan(0.01);
    }
    // Nothing moves by more than half a pixel.
    points(MARK_PATHS.ink).forEach(([x, y], i) => {
      const [sx, sy] = points(k.ink)[i];
      expect(Math.abs(sx - x) * unit).toBeLessThanOrEqual(0.51);
      expect(Math.abs(sy - y) * unit).toBeLessThanOrEqual(0.51);
    });
  });

  it("draws a 3px stem and a 3px arm at 16px", () => {
    const k = markPaths(16);
    const [[left], [right]] = points(k.ink);
    expect((right - left) / 4).toBe(3);
    expect(k.arm).toContain("L52 20L52 32"); // the arm's flat run: y 20 to 32, 3px
    expect(markEdges(16)).toEqual({ left: 8, right: 52 });
  });

  it.each([16, 28, 32, 48])("keeps the stem within half a pixel of its drawn width at %ipx", (px) => {
    const [[left], [right]] = points(markPaths(px).ink);
    expect(Math.abs(((right - left) * px) / 64 - (10.8 * px) / 64)).toBeLessThanOrEqual(0.5);
  });

  it.each([32, 48])("keeps the stem and arm weights in the %ipx app icon", (size) => {
    const glyph = size * APP_ICON.markScale;
    const inset = (size * (1 - APP_ICON.markScale)) / 2;
    const k = markPaths(glyph, inset, inset);
    const unit = glyph / 64;
    const [[left], [right]] = points(k.ink);
    expect(Math.abs((right - left) * unit - 10.8 * unit)).toBeLessThanOrEqual(0.5);
    // The arm's flat run: its end, top and bottom (y 21 and 30.8 in the master).
    const run = points(k.arm).filter(([x]) => x === Math.max(...points(k.arm).map(([px]) => px)));
    const [top, bottom] = run.map(([, y]) => y).sort((a, b) => a - b);
    expect(Math.abs((bottom - top) * unit - 9.8 * unit)).toBeLessThanOrEqual(0.5);
    // Every snapped edge is a whole pixel of the tile.
    for (const v of [left, right, top, bottom]) expect(Math.abs(inset + v * unit - Math.round(inset + v * unit))).toBeLessThan(0.01);
    // The 32px favicon tile carries this exact drawing.
    expect(appIconSvg({ px: size })).toContain(k.ink);
  });

  it("starts the cropped lockup k exactly on its left pixel", () => {
    const px = 28;
    const originX = (-10 * px) / 64;
    expect(markEdges(px, originX).left).toBeCloseTo(10, 5);
  });
});

describe("pagesMarkPaths", () => {
  it("puts the p's stem on whole pixels at 16px, three pixels wide", () => {
    const stem = points(pagesMarkPaths(16).ink);
    for (const [x, y] of stem) {
      expect(Number.isInteger(x / 4)).toBe(true);
      expect(Number.isInteger(y / 4)).toBe(true);
    }
    expect((stem[1][0] - stem[0][0]) / 4).toBe(3);
  });

  it("keeps the bowl's quarter turns quarter turns when it snaps", () => {
    const arcs = [...pagesMarkPaths(16).bowl.matchAll(/([\d.]+) ([\d.]+)A([\d.]+) ([\d.]+) 0 0 1 ([\d.]+) ([\d.]+)/g)];
    // The bowl's outer curve: two quarter turns, from the top to the side and back.
    expect(arcs.length).toBeGreaterThanOrEqual(2);
    for (const [, x0, y0, rx, ry, x1, y1] of arcs.slice(1, 3).map((m) => m.map(Number))) {
      expect(Math.abs(x1 - x0)).toBeCloseTo(rx, 1);
      expect(Math.abs(y1 - y0)).toBeCloseTo(ry, 1);
    }
  });
});

describe("lockupSvg", () => {
  it.each(["mono", "monoWhite"] as const)("draws the %s lockup in one colour, arm included", (tone) => {
    for (const product of ["linkto", "pages"] as const) {
      const fills = new Set([...lockupSvg({ product, tone }).matchAll(/fill="([^"]+)"/g)].map((m) => m[1]));
      expect(fills.size).toBe(1);
      expect(fills.has(BRAND_CYAN)).toBe(false);
    }
  });

  it("crops the Linkto Pages lockup below the g's descender", () => {
    const [, y, , h] = /viewBox="([^"]+)"/.exec(lockupSvg({ product: "pages" }))![1].split(" ").map(Number);
    expect(y + h).toBeGreaterThanOrEqual(160 + 162 * 0.18797 - 0.01);
  });
});
