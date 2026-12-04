import type { ReactNode } from "react";
import { ArrowRight } from "lucide-react";
import { cn } from "@/components/ui/cn";
import { MarketingLink } from "./MarketingLink";

/**
 * The public pages' secondary action: ink text and an arrow that nudges on
 * hover, sized as a comfortable tap target. Paths go through `Link`; anchors
 * on the same page and `mailto:` stay plain links (`MarketingLink`).
 */
export function ArrowLink({
  href,
  children,
  className,
}: {
  href: string;
  children: ReactNode;
  className?: string;
}) {
  const classes = cn(
    "group inline-flex min-h-11 items-center gap-1.5 text-[15px] font-medium text-slate-900 transition-colors hover:text-primary-700",
    className
  );
  return (
    <MarketingLink href={href} className={classes}>
      {children}
      <ArrowRight
        className="h-4 w-4 shrink-0 transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transition-none"
        aria-hidden
      />
    </MarketingLink>
  );
}
