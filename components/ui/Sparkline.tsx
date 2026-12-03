import { cn } from "./cn";

/**
 * Tiny trend line for a stat or a list row. Decorative: the number it
 * accompanies is always shown as text, so it is hidden from screen readers
 * unless a `label` is given.
 */
export function Sparkline({
  data,
  className,
  label,
  muted = false,
}: {
  /** Oldest → newest. */
  data: number[];
  className?: string;
  label?: string;
  /** Gray instead of the accent (e.g. when every value is zero). */
  muted?: boolean;
}) {
  const W = 100;
  const H = 28;
  const PAD = 3;
  const points = data.length === 1 ? [data[0], data[0]] : data;
  const max = Math.max(...points, 0);
  const flat = max === 0;
  const x = (i: number) => (points.length <= 1 ? W : (i / (points.length - 1)) * W);
  const y = (v: number) => (flat ? H - PAD : H - PAD - (v / max) * (H - PAD * 2));
  const line = points.map((v, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(2)} ${y(v).toFixed(2)}`).join(" ");
  const area = `${line} L${W} ${H} L0 ${H} Z`;
  const color = muted || flat ? "#cbd5e1" : "var(--chart-1)";

  if (points.length === 0) return <span className={cn("block", className)} aria-hidden />;

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="none"
      className={cn("block h-7 w-24 overflow-visible", className)}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      {!flat && <path d={area} fill={color} opacity={0.1} />}
      <path
        d={line}
        fill="none"
        stroke={color}
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
