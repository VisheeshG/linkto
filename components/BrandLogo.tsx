import { useId } from "react";
import { cn } from "@/components/ui/cn";

type LogoMarkProps = {
  /** Rendered size in pixels (the mark is square). */
  size?: number;
  /**
   * "tile": the mark on its dark rounded square (app header, auth pages).
   * "plain": links in the current text color, for dark marketing surfaces.
   */
  variant?: "tile" | "plain";
  className?: string;
  /** Accessible name; omit when the wordmark sits next to it. */
  title?: string;
};

const ARROW = "M10.2 21.8 22 10M16.2 9.5h6.3v6.3";

/**
 * Linkto mark as a vector: two chain links with the growth arrow through
 * them (same drawing as /public/logo.png), so it stays sharp at 16px.
 */
export function LogoMark({ size = 28, variant = "tile", className, title }: LogoMarkProps) {
  const id = useId();
  const gradient = `${id}-g`;
  const cut = `${id}-m`;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      className={cn("shrink-0", className)}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      <defs>
        <linearGradient id={gradient} x1="8" y1="24" x2="24" y2="8" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#3aa0d2" />
          <stop offset=".5" stopColor="#06c3d4" />
          <stop offset="1" stopColor="#12dd9d" />
        </linearGradient>
        {/* The arrow passes in front of the links: cut a gap around it. */}
        <mask id={cut} maskUnits="userSpaceOnUse" x="0" y="0" width="32" height="32">
          <rect width="32" height="32" fill="#fff" />
          <path d={ARROW} fill="none" stroke="#000" strokeWidth="5.2" strokeLinecap="round" strokeLinejoin="round" />
        </mask>
      </defs>
      {variant === "tile" && <rect width="32" height="32" rx="8" fill="#0b1220" />}
      <g
        fill="none"
        stroke={variant === "tile" ? "#fff" : "currentColor"}
        strokeOpacity={variant === "tile" ? 0.94 : 1}
        strokeWidth="2.1"
        mask={`url(#${cut})`}
      >
        <rect x="4.6" y="14.3" width="14.4" height="9.4" rx="4.7" transform="rotate(-40 11.8 19)" />
        <rect x="13" y="8.3" width="14.4" height="9.4" rx="4.7" transform="rotate(-40 20.2 13)" />
      </g>
      <path
        d={ARROW}
        fill="none"
        stroke={`url(#${gradient})`}
        strokeWidth="2.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Mark + wordmark, as used in headers. */
export function Logo({
  size = 28,
  variant = "tile",
  className,
  wordmarkClassName,
}: {
  size?: number;
  variant?: "tile" | "plain";
  className?: string;
  wordmarkClassName?: string;
}) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <LogoMark size={size} variant={variant} />
      <span className={cn("text-[17px] font-semibold tracking-tight", wordmarkClassName)}>Linkto</span>
    </span>
  );
}

/** @deprecated Use <LogoMark />. Kept so older call sites keep working. */
export function BrandLogo({
  size = 40,
  className = "",
}: {
  size?: number;
  className?: string;
  priority?: boolean;
}) {
  return <LogoMark size={size} className={className} title="Linkto" />;
}
