// Writes every logo file from the drawings in lib/brand-mark.ts:
//
//   npx tsx scripts/build-brand-assets.ts
//
// public/favicon.svg, public/logo.svg, public/logo.png, public/apple-touch-icon.png,
// app/icon1.svg, app/favicon.ico (16, 32 and 48px) and public/brand/ (see its README.md).
// PNGs are drawn with next/og (the renderer behind app/icon.tsx), so nothing
// else needs installing. Change a drawing in lib/brand-mark.ts, run this, commit.

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { ImageResponse } from "next/og";
import {
  MARK_COLORS,
  WORDMARK_COLORS,
  appIconSvg,
  lockupSvg,
  markSvg,
  pagesMarkSvg,
  svgDataUrl,
  wordmarkSvg,
} from "../lib/brand-mark";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const brandDir = join(root, "public", "brand");
mkdirSync(brandDir, { recursive: true });

/** Width and height an SVG's viewBox asks for at a given width (or height, for tall art). */
function sizeFor(svg: string, long: number): { width: number; height: number } {
  const [, , w, h] = /viewBox="([^"]+)"/.exec(svg)![1].split(" ").map(Number);
  return w >= h ? { width: long, height: Math.round((long * h) / w) } : { width: Math.round((long * w) / h), height: long };
}

async function png(svg: string, size: { width: number; height: number }): Promise<Buffer> {
  const image = createElement("img", { src: svgDataUrl(svg), width: size.width, height: size.height, alt: "" });
  const response = new ImageResponse(image, size);
  return Buffer.from(await response.arrayBuffer());
}

/** An .ico of PNG frames (every browser and Windows since Vista read them). */
function ico(frames: { size: number; data: Buffer }[]): Buffer {
  const header = Buffer.alloc(6 + 16 * frames.length);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(frames.length, 4);
  let offset = header.length;
  frames.forEach(({ size, data }, i) => {
    const at = 6 + 16 * i;
    header.writeUInt8(size >= 256 ? 0 : size, at);
    header.writeUInt8(size >= 256 ? 0 : size, at + 1);
    header.writeUInt8(0, at + 2); // no palette
    header.writeUInt8(0, at + 3);
    header.writeUInt16LE(1, at + 4); // colour planes
    header.writeUInt16LE(32, at + 6); // bits per pixel
    header.writeUInt32LE(data.length, at + 8);
    header.writeUInt32LE(offset, at + 12);
    offset += data.length;
  });
  return Buffer.concat([header, ...frames.map((f) => f.data)]);
}

const write = (path: string, data: string | Buffer) => {
  writeFileSync(join(root, path), data);
  console.log("wrote", path);
};

/** public/brand: every file as SVG and a 512px PNG (512 wide for the horizontal ones). */
const BRAND_FILES: [string, string][] = [
  ["linkto-mark", markSvg()],
  ["linkto-mark-reversed", markSvg({ colors: MARK_COLORS.reversed })],
  ["linkto-mark-mono", markSvg({ colors: MARK_COLORS.mono })],
  ["linkto-mark-mono-white", markSvg({ colors: MARK_COLORS.monoWhite })],
  ["linkto-wordmark", wordmarkSvg()],
  ["linkto-wordmark-reversed", wordmarkSvg({ colors: WORDMARK_COLORS.reversed })],
  ["linkto-wordmark-mono", wordmarkSvg({ colors: WORDMARK_COLORS.mono })],
  ["linkto-wordmark-mono-white", wordmarkSvg({ colors: WORDMARK_COLORS.monoWhite })],
  ["linkto-lockup", lockupSvg()],
  ["linkto-lockup-reversed", lockupSvg({ tone: "reversed" })],
  ["linkto-lockup-mono", lockupSvg({ tone: "mono" })],
  ["linkto-lockup-mono-white", lockupSvg({ tone: "monoWhite" })],
  ["linkto-app-icon", appIconSvg()],
  ["linkto-app-icon-cyan", appIconSvg({ tone: "cyan" })],
  // Full-bleed square for the web manifest's "maskable" icon: Android crops it to its own shape.
  ["linkto-app-icon-maskable", appIconSvg({ rounded: false })],
  ["pages-mark", pagesMarkSvg()],
  ["pages-mark-reversed", pagesMarkSvg({ colors: MARK_COLORS.reversed })],
  ["pages-mark-mono", pagesMarkSvg({ colors: MARK_COLORS.mono })],
  ["pages-mark-mono-white", pagesMarkSvg({ colors: MARK_COLORS.monoWhite })],
  ["pages-lockup", lockupSvg({ product: "pages" })],
  ["pages-lockup-reversed", lockupSvg({ product: "pages", tone: "reversed" })],
  ["pages-lockup-mono", lockupSvg({ product: "pages", tone: "mono" })],
  ["pages-lockup-mono-white", lockupSvg({ product: "pages", tone: "monoWhite" })],
  // "linkto Pages" without the p: pages.linkto.in's header (the tab shows the mark).
  ["pages-wordmark", lockupSvg({ product: "pages", mark: false })],
  ["pages-wordmark-reversed", lockupSvg({ product: "pages", tone: "reversed", mark: false })],
  ["pages-app-icon", appIconSvg({ product: "pages" })],
];

/**
 * A favicon .ico: the ink app icon at 16, 32 and 48px, its glyph snapped to each
 * size's pixels. A raster icon cannot turn white in dark browser chrome as the
 * SVG does, and the bare ink glyph vanishes on a dark tab bar; the tile reads on both.
 */
async function faviconIco(product: "linkto" | "pages"): Promise<Buffer> {
  const frames = [];
  for (const size of [16, 32, 48]) {
    frames.push({ size, data: await png(appIconSvg({ product, px: size }), { width: size, height: size }) });
  }
  return ico(frames);
}

async function main() {
  for (const [name, svg] of BRAND_FILES) {
    write(`public/brand/${name}.svg`, svg + "\n");
    write(`public/brand/${name}.png`, await png(svg, sizeFor(svg, 512)));
  }

  // Browser tab: the k alone, snapped to the 16px grid (crisp at 16 and 32), white in dark browser chrome.
  // app/icon1.svg is the copy Next links (with a cache-busting hash) beside app/icon.tsx;
  // public/favicon.svg answers tools that ask for /favicon.svg. The .ico is for browsers without SVG.
  const favicon = markSvg({ px: 16, darkInk: "#FFFFFF" }) + "\n";
  const faviconIcon = await faviconIco("linkto");
  write("public/favicon.svg", favicon);
  write("app/icon1.svg", favicon);
  write("app/favicon.ico", faviconIcon);
  // The same pair for other sites, and the Linkto Pages one (pages.linkto.in).
  write("public/brand/linkto-favicon.svg", favicon);
  write("public/brand/linkto-favicon.ico", faviconIcon);
  write("public/brand/pages-favicon.svg", pagesMarkSvg({ px: 16, darkInk: "#FFFFFF" }) + "\n");
  write("public/brand/pages-favicon.ico", await faviconIco("pages"));

  // The app icon for anything that asks for "the logo" (web manifest, link previews of /logo.png).
  write("public/logo.svg", appIconSvg() + "\n");
  write("public/logo.png", await png(appIconSvg(), { width: 512, height: 512 }));
  // iOS rounds the corners itself, so its tile is square (same as app/apple-icon.tsx).
  write("public/apple-touch-icon.png", await png(appIconSvg({ rounded: false }), { width: 180, height: 180 }));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
