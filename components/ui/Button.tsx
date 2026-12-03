"use client";

import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { Loader2, type LucideIcon } from "lucide-react";
import { cn } from "./cn";
import { buttonClasses, type ButtonSize, type ButtonVariant } from "./button-classes";
import { Tooltip } from "./Tooltip";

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
