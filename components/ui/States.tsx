"use client";

import type { CSSProperties, ReactNode } from "react";
import { AlertTriangle, RotateCw, type LucideIcon } from "lucide-react";
import { Button } from "./Button";
import { cn } from "./cn";

export function Skeleton({ className, style }: { className?: string; style?: CSSProperties }) {
  return <div aria-hidden className={cn("ui-skeleton rounded-md", className)} style={style} />;
}

/** Screen-reader announcement + visual skeleton block. */
export function LoadingBlock({
  label = "Loading",
  children,
}: {
  label?: string;
  children: ReactNode;
}) {
  return (
    <div role="status" aria-live="polite">
      <span className="sr-only">{label}…</span>
      {children}
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
  compact = false,
}: {
  icon?: LucideIcon;
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
  /** Smaller padding, for empty states inside a card or dialog. */
  compact?: boolean;
}) {
  return (
    <div
      className={cn(
        "relative flex flex-col items-center overflow-hidden rounded-xl border border-slate-200 bg-white text-center shadow-card",
        compact ? "px-5 py-8" : "px-6 py-12 sm:py-14",
        className
      )}
    >
      <div
        aria-hidden
        className="ui-dots pointer-events-none absolute inset-0 [mask-image:radial-gradient(ellipse_60%_70%_at_50%_0%,black,transparent)]"
      />
      {Icon && (
        <div className="relative mb-4 flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 shadow-xs">
          <Icon className="h-5 w-5" aria-hidden />
        </div>
      )}
      <h3 className="relative text-sm font-semibold text-slate-900">{title}</h3>
      {description && (
        <p className="relative mt-1 max-w-md text-13 leading-5 text-slate-600">{description}</p>
      )}
      {action && <div className="relative mt-5 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}

export function ErrorState({
  title = "Something went wrong",
  message,
  onRetry,
  className,
}: {
  title?: ReactNode;
  message?: ReactNode;
  onRetry?: () => void;
  className?: string;
}) {
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 sm:flex-row sm:items-center",
        className
      )}
    >
      <AlertTriangle className="h-5 w-5 shrink-0 text-rose-600" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-rose-900">{title}</p>
        {message && <p className="break-words text-13 text-rose-800">{message}</p>}
      </div>
      {onRetry && (
        <Button variant="secondary" size="sm" icon={RotateCw} onClick={onRetry}>
          Retry
        </Button>
      )}
    </div>
  );
}
