import { ImageResponse } from "next/og";
import { appIconSvg, svgDataUrl } from "@/lib/brand-mark";

export const size = { width: 32, height: 32 };
export const contentType = "image/png";

/**
 * Browser tab icon for browsers that do not take the SVG (Safari, bookmarks,
 * search results): the ink app icon, its k snapped to this size's pixels. A
 * PNG cannot follow the browser's light or dark chrome, and the bare ink k
 * vanishes on a dark tab bar; the tile reads on both.
 *
 * app/icon1.svg is the bare k for browsers that take SVG (white in dark
 * browser chrome); public/favicon.svg is an unlinked copy for tools that ask
 * for /favicon.svg; app/favicon.ico carries this tile at 16, 32 and 48px.
 */
export default function Icon() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex" }}>
        <img src={svgDataUrl(appIconSvg({ px: 32, label: null }))} width={32} height={32} alt="" />
      </div>
    ),
    size
  );
}
