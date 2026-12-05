import { ImageResponse } from "next/og";
import { appIconSvg, svgDataUrl } from "@/lib/brand-mark";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

/** The app icon (white k, cyan arm, on ink). iOS rounds the corners itself, so the tile is square here. */
export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex" }}>
        <img src={svgDataUrl(appIconSvg({ rounded: false, label: null }))} width={180} height={180} alt="" />
      </div>
    ),
    size
  );
}
