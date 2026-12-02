import { cn } from "./cn";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "subtle";
export type ButtonSize = "sm" | "md" | "lg";

const VARIANT: Record<ButtonVariant, string> = {
  // Ink: the one filled action per view.
  primary:
    "bg-slate-900 text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.14),0_1px_2px_rgb(15_23_42/0.35)] hover:bg-slate-800 active:bg-slate-950 [&:disabled:not([data-loading])]:bg-slate-300 [&:disabled:not([data-loading])]:shadow-none",
  secondary:
    "border border-slate-200 bg-white text-slate-800 shadow-xs hover:border-slate-300 hover:bg-slate-50 active:bg-slate-100 disabled:text-slate-400 disabled:shadow-none",
  ghost:
    "text-slate-600 hover:bg-slate-100 hover:text-slate-900 active:bg-slate-200 disabled:text-slate-400 disabled:hover:bg-transparent",
  subtle:
    "bg-primary-50 text-primary-800 ring-1 ring-inset ring-primary-200/80 hover:bg-primary-100 active:bg-primary-200 disabled:text-primary-400",
  danger:
    "bg-rose-600 text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.16),0_1px_2px_rgb(159_18_57/0.35)] hover:bg-rose-700 active:bg-rose-800 [&:disabled:not([data-loading])]:bg-rose-300 [&:disabled:not([data-loading])]:shadow-none",
};

// Heights grow on touch screens so every control is a comfortable target.
const SIZE: Record<ButtonSize, string> = {
  sm: "h-8 gap-1.5 rounded-md px-2.5 text-13 pointer-coarse:h-9",
  md: "h-9 gap-2 rounded-lg px-3.5 text-sm pointer-coarse:h-10",
  lg: "h-11 gap-2 rounded-lg px-5 text-[15px]",
};

const ICON_ONLY_SIZE: Record<ButtonSize, string> = {
  sm: "h-8 w-8 rounded-md pointer-coarse:h-9 pointer-coarse:w-9",
  md: "h-9 w-9 rounded-lg pointer-coarse:h-10 pointer-coarse:w-10",
  lg: "h-11 w-11 rounded-lg",
};

// On dark surfaces (the marketing hero and footer) an ink button would
// disappear, so the pair inverts.
const DARK_VARIANT: Partial<Record<ButtonVariant, string>> = {
  primary: "bg-white text-slate-900 shadow-xs hover:bg-slate-100 active:bg-slate-200",
  secondary:
    "border border-white/20 bg-white/5 text-white hover:border-white/30 hover:bg-white/10 active:bg-white/15",
  ghost: "text-slate-300 hover:bg-white/10 hover:text-white",
};

/**
 * Classes for a button look-alike (e.g. a Next.js <Link>). A plain module, so
 * server components can call it too.
 */
export function buttonClasses({
  variant = "primary",
  size = "md",
  iconOnly = false,
  tone = "light",
  className,
}: {
  variant?: ButtonVariant;
  size?: ButtonSize;
  iconOnly?: boolean;
  /** `dark` for buttons on a dark surface. */
  tone?: "light" | "dark";
  className?: string;
} = {}): string {
  return cn(
    "inline-flex shrink-0 items-center justify-center font-medium whitespace-nowrap select-none",
    "transition-[background-color,border-color,color,box-shadow,transform] duration-150 active:scale-[0.98]",
    "disabled:cursor-not-allowed disabled:active:scale-100 data-loading:cursor-progress data-loading:opacity-80 aria-disabled:pointer-events-none aria-disabled:opacity-60",
    (tone === "dark" && DARK_VARIANT[variant]) || VARIANT[variant],
    iconOnly ? ICON_ONLY_SIZE[size] : SIZE[size],
    className
  );
}

