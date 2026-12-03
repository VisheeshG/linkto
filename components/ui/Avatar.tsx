import { cn } from "./cn";

// Soft tints with dark text of the same hue (all above 4.5:1).
const TINTS = [
  "bg-primary-100 text-primary-900",
  "bg-violet-100 text-violet-900",
  "bg-amber-100 text-amber-900",
  "bg-emerald-100 text-emerald-900",
  "bg-rose-100 text-rose-900",
  "bg-sky-100 text-sky-900",
  "bg-fuchsia-100 text-fuchsia-900",
  "bg-lime-100 text-lime-900",
];

function hash(value: string): number {
  let h = 0;
  for (let i = 0; i < value.length; i += 1) h = (h * 31 + value.charCodeAt(i)) | 0;
  return Math.abs(h);
}

const SIZE = {
  xs: "h-5 w-5 text-[10px]",
  sm: "h-6 w-6 text-11",
  md: "h-8 w-8 text-13",
  lg: "h-10 w-10 text-sm",
};

/**
 * Initial on a tint that is stable for a given name, so the same creator or
 * brand is recognisable wherever it appears. Decorative: always shown next
 * to the name itself.
 */
export function Avatar({
  name,
  size = "sm",
  shape = "circle",
  className,
}: {
  name: string;
  size?: keyof typeof SIZE;
  shape?: "circle" | "square";
  className?: string;
}) {
  const trimmed = name.trim();
  const initial = (trimmed.match(/[\p{L}\p{N}]/u)?.[0] ?? "?").toUpperCase();
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex shrink-0 items-center justify-center font-semibold uppercase select-none",
        shape === "circle" ? "rounded-full" : "rounded-lg",
        SIZE[size],
        trimmed ? TINTS[hash(trimmed.toLowerCase()) % TINTS.length] : "bg-slate-100 text-slate-600",
        className
      )}
    >
      {initial}
    </span>
  );
}
