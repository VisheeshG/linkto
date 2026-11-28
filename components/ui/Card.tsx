import type { HTMLAttributes, ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "./cn";

/** Classes for a surface that isn't a <div> (e.g. an <article> or <li>). */
export const cardClasses =
  "min-w-0 rounded-xl border border-slate-200 bg-white shadow-card";

export function Card({
  className,
  padded = true,
  ...rest
}: HTMLAttributes<HTMLDivElement> & { padded?: boolean }) {
  return <div className={cn(cardClasses, padded && "p-4 sm:p-5", className)} {...rest} />;
}

/**
 * Title row for a card: title, optional one-line description and actions.
 * The optional icon is a quiet glyph beside the title, not a colored tile.
 */
export function CardHeader({
  title,
  description,
  icon: Icon,
  actions,
  className,
  as: Heading = "h2",
}: {
  title: ReactNode;
  description?: ReactNode;
  icon?: LucideIcon;
  actions?: ReactNode;
  className?: string;
  as?: "h2" | "h3";
}) {
  return (
    <div className={cn("mb-4 flex flex-wrap items-start justify-between gap-x-3 gap-y-2", className)}>
      <div className="min-w-0">
        <Heading className="flex items-center gap-2 text-sm font-semibold leading-5 text-slate-900">
          {Icon && <Icon className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />}
          <span className="min-w-0">{title}</span>
        </Heading>
        {description && <p className="mt-0.5 text-13 text-slate-500">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
