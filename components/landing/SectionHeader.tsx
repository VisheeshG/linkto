import type { ReactNode } from "react";
import { cn } from "@/components/ui/cn";

/**
 * A section's title and its one-paragraph lead. Side by side on wide
 * screens (title left, lead in the right column), stacked on phones.
 */
export function SectionHeader({
  id,
  title,
  children,
  className,
}: {
  id: string;
  title: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("grid gap-x-16 gap-y-4 lg:grid-cols-2 lg:items-end", className)}>
      <h2
        id={id}
        className="max-w-xl text-balance text-[1.875rem] font-semibold leading-[1.15] tracking-[-0.025em] text-slate-900 sm:text-[2.5rem] sm:leading-[1.1]"
      >
        {title}
      </h2>
      {children && <p className="max-w-md text-pretty text-base leading-7 text-slate-600 lg:pb-1">{children}</p>}
    </div>
  );
}
