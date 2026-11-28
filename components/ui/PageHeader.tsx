import type { ReactNode } from "react";
import { cn } from "./cn";

/** Page title block: optional overline, title (+ inline meta), description and actions. */
export function PageHeader({
  title,
  description,
  meta,
  actions,
  icon,
  eyebrow,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  meta?: ReactNode;
  actions?: ReactNode;
  icon?: ReactNode;
  /** Small line above the title (e.g. the parent brand). */
  eyebrow?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "mb-6 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between",
        className
      )}
    >
      <div className="flex min-w-0 items-start gap-3">
        {icon}
        <div className="min-w-0">
          {eyebrow && <div className="mb-1 text-13 font-medium text-slate-500">{eyebrow}</div>}
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <h1 className="min-w-0 break-words text-2xl font-semibold tracking-tight text-slate-900">
              {title}
            </h1>
            {meta}
          </div>
          {description && <div className="mt-1 text-sm text-slate-600">{description}</div>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 sm:shrink-0">{actions}</div>}
    </div>
  );
}
