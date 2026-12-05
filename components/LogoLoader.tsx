import { cn } from "@/components/ui/cn";
import { BRAND_CYAN, MARK_BOX, MARK_STROKES } from "@/lib/brand-mark";

/**
 * The loading k: the stem rises, the cyan arm swings up and out, the leg
 * kicks down, then the k fades and draws again (globals.css, `logo-loader`).
 * For a whole page or panel that is waiting with nothing to show yet; buttons
 * keep their small spinner and content keeps its skeleton. With reduced motion
 * the k is simply drawn, still.
 */
export function LogoLoader({
  size = 40,
  label = "Loading",
  className,
}: {
  /** Height of the k in pixels. */
  size?: number;
  /** Read out to screen readers. */
  label?: string;
  className?: string;
}) {
  const w = MARK_BOX.right - MARK_BOX.left;
  const h = MARK_BOX.bottom - MARK_BOX.top;
  return (
    <span role="status" className={cn("inline-flex text-brand-ink", className)}>
      <svg
        className="logo-loader"
        width={(size * w) / h}
        height={size}
        viewBox={`${MARK_BOX.left} ${MARK_BOX.top} ${w} ${h}`}
        aria-hidden
      >
        <path className="logo-loader-stem" fill="currentColor" d={MARK_STROKES.stem} />
        <path className="logo-loader-arm" fill={BRAND_CYAN} d={MARK_STROKES.arm} />
        <path className="logo-loader-leg" fill="currentColor" d={MARK_STROKES.leg} />
      </svg>
      <span className="sr-only">{label}…</span>
    </span>
  );
}

/** The loading k centred in the space a page would fill. */
export function PageLoader({ label, className }: { label?: string; className?: string }) {
  return (
    <div className={cn("flex min-h-[60vh] flex-1 items-center justify-center", className)}>
      <LogoLoader label={label} />
    </div>
  );
}
