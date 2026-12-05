import { ImageResponse } from "next/og";
import { markSvg, svgDataUrl } from "@/lib/brand-mark";

export const size = { width: 32, height: 32 };
export const contentType = "image/png";

/**
 * Browser tab icon: the k alone, its edges snapped to this size's pixels.
 * public/favicon.svg is the same k for browsers that take SVG, white in dark
 * browser chrome; app/favicon.ico carries it at 16, 32 and 48px.
 */
export default function Icon() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex" }}>
        <img src={svgDataUrl(markSvg({ px: 32, label: null }))} width={32} height={32} alt="" />
      </div>
    ),
    size
  );
}
