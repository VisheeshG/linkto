import { describe, expect, it } from "vitest";
import { MARK_PATHS, lockupSvg, markEdges, markPaths } from "@/lib/brand-mark";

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

  it("starts the cropped lockup k exactly on its left pixel", () => {
    const px = 28;
    const originX = (-10 * px) / 64;
    expect(markEdges(px, originX).left).toBeCloseTo(10, 5);
  });
});

describe("lockupSvg", () => {
  it("crops the Linkto Pages lockup below the g's descender", () => {
    const [, y, , h] = /viewBox="([^"]+)"/.exec(lockupSvg({ product: "pages" }))![1].split(" ").map(Number);
    expect(y + h).toBeGreaterThanOrEqual(160 + 162 * 0.18797 - 0.01);
  });
});
