"use client";

import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { Loader2, type LucideIcon } from "lucide-react";
import { cn } from "./cn";
import { Tooltip } from "./Tooltip";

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

/** Classes for a button look-alike (e.g. a Next.js <Link>). */
export function buttonClasses({
  variant = "primary",
  size = "md",
  iconOnly = false,
  className,
}: {
  variant?: ButtonVariant;
  size?: ButtonSize;
  iconOnly?: boolean;
  className?: string;
} = {}): string {
  return cn(
    "inline-flex shrink-0 items-center justify-center font-medium whitespace-nowrap select-none",
    "transition-[background-color,border-color,color,box-shadow,transform] duration-150 active:scale-[0.98]",
    "disabled:cursor-not-allowed disabled:active:scale-100 data-loading:cursor-progress data-loading:opacity-80 aria-disabled:pointer-events-none aria-disabled:opacity-60",
    VARIANT[variant],
    iconOnly ? ICON_ONLY_SIZE[size] : SIZE[size],
    className
  );
}

type BaseProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: LucideIcon;
  /** Extra classes for the icon. */
  iconClassName?: string;
};

type WithLabel = BaseProps & { children: ReactNode; label?: never };
/** Icon-only buttons must name themselves for screen readers. */
type IconOnly = BaseProps & { children?: undefined; label: string; icon: LucideIcon };

export type ButtonProps = WithLabel | IconOnly;

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = "primary",
    size = "md",
    loading = false,
    icon: Icon,
    iconClassName,
    className,
    children,
    label,
    disabled,
    type = "button",
    ...rest
  },
  ref
) {
  const iconOnly = children === undefined;
  const iconSize = size === "lg" ? "h-[18px] w-[18px]" : "h-4 w-4";
  const button = (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-label={iconOnly ? label : rest["aria-label"]}
      aria-busy={loading || undefined}
      data-loading={loading || undefined}
      className={buttonClasses({ variant, size, iconOnly, className })}
      {...rest}
    >
      {loading ? (
        <Loader2 className={cn(iconSize, "animate-spin")} aria-hidden />
      ) : Icon ? (
        <Icon className={cn(iconSize, "shrink-0", iconClassName)} aria-hidden />
      ) : null}
      {children}
    </button>
  );
  // An icon on its own gets its name shown on hover / keyboard focus.
  return iconOnly && label ? <Tooltip label={label}>{button}</Tooltip> : button;
});
