import { cn } from "@/components/ui/cn";

/**
 * Button look-alikes for links on the public pages. Mirrors
 * components/ui/Button (whose `buttonClasses` lives in a client module and so
 * cannot be called from a server component), plus an inverted pair for dark
 * surfaces, where an ink button would disappear.
 */
export type MarketingButtonVariant = "primary" | "secondary" | "ghost";
export type MarketingTone = "light" | "dark";

const BASE =
  "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap font-medium select-none transition-[background-color,border-color,color,box-shadow,transform] duration-150 active:scale-[0.98]";

const SIZE = {
  md: "h-9 rounded-lg px-3.5 text-sm pointer-coarse:h-10",
  lg: "h-11 rounded-lg px-5 text-[15px]",
} as const;

const VARIANT: Record<MarketingTone, Record<MarketingButtonVariant, string>> = {
  light: {
    primary:
      "bg-slate-900 text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.14),0_1px_2px_rgb(15_23_42/0.35)] hover:bg-slate-800 active:bg-slate-950",
    secondary:
      "border border-slate-200 bg-white text-slate-800 shadow-xs hover:border-slate-300 hover:bg-slate-50 active:bg-slate-100",
    ghost: "text-slate-700 hover:bg-slate-100 hover:text-slate-900",
  },
  dark: {
    primary: "bg-white text-slate-900 shadow-xs hover:bg-slate-100 active:bg-slate-200",
    secondary:
      "border border-white/20 bg-white/5 text-white hover:border-white/30 hover:bg-white/10 active:bg-white/15",
    ghost: "text-slate-300 hover:bg-white/10 hover:text-white",
  },
};

export function marketingButton({
  variant = "primary",
  tone = "light",
  size = "md",
  className,
}: {
  variant?: MarketingButtonVariant;
  tone?: MarketingTone;
  size?: keyof typeof SIZE;
  className?: string;
} = {}): string {
  return cn(BASE, SIZE[size], VARIANT[tone][variant], className);
}

/** Page gutters and width shared by every public page. */
export const marketingContainer = "mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8";
