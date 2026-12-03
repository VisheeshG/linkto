import type { ReactNode } from "react";
import { Info, ShieldCheck, TriangleAlert, type LucideIcon } from "lucide-react";
import { cn } from "@/components/ui/cn";
import { MarketingHeader } from "./MarketingHeader";
import { MarketingFooter } from "./MarketingFooter";
import { marketingContainer } from "@/components/marketing/layout";
import type { MarketingNavId } from "./nav";

/** Header + main + footer for the light public pages (guide, legal, errors). */
export function MarketingShell({
  children,
  current,
  className,
}: {
  children: ReactNode;
  current?: MarketingNavId;
  className?: string;
}) {
  return (
    <div className="flex min-h-screen flex-col bg-white text-slate-900">
      <MarketingHeader tone="light" current={current} />
      <main id="main" tabIndex={-1} className={cn("flex-1 outline-none", className)}>
        {children}
      </main>
      <MarketingFooter />
    </div>
  );
}

/** Title block at the top of a docs page. */
export function DocsHero({
  eyebrow,
  title,
  description,
  meta,
  children,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  meta?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="border-b border-slate-200 bg-slate-50">
      <div className={cn(marketingContainer, "py-10 sm:py-14")}>
        <div className="max-w-[44rem]">
          {eyebrow && (
            <p className="text-11 font-medium uppercase tracking-wider text-primary-700">{eyebrow}</p>
          )}
          <h1 className="mt-2 text-balance text-3xl font-semibold tracking-tight text-slate-900 sm:text-4xl">{title}</h1>
          {description && <p className="mt-3 text-base leading-7 text-slate-600 sm:text-lg">{description}</p>}
          {meta && <p className="mt-3 text-sm text-slate-500">{meta}</p>}
        </div>
        {children}
      </div>
    </div>
  );
}

/**
 * Long-form text with a readable measure (about 70 characters). Styles plain
 * h2/h3/p/ul/ol/code so page content stays simple markup.
 */
export const proseClasses = cn(
  "max-w-[42rem] text-[15px] leading-7 text-slate-700",
  "[&_h2]:mt-12 [&_h2]:scroll-mt-24 [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:tracking-tight [&_h2]:text-slate-900 first:[&_h2]:mt-0",
  "[&_h3]:mt-8 [&_h3]:text-base [&_h3]:font-semibold [&_h3]:text-slate-900",
  "[&_p]:mt-3 [&_ul]:mt-3 [&_ol]:mt-3 [&_li]:mt-1.5",
  "[&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_li]:pl-1 [&_ol>li]:marker:font-medium [&_ol>li]:marker:text-slate-900 [&_ul>li]:marker:text-slate-400",
  "[&_strong]:font-semibold [&_strong]:text-slate-900",
  "[&_a]:font-medium [&_a]:text-primary-700 [&_a]:underline [&_a]:decoration-primary-700/30 [&_a]:underline-offset-2 hover:[&_a]:decoration-primary-700",
  "[&_:not(pre)>code]:rounded [&_:not(pre)>code]:bg-slate-100 [&_:not(pre)>code]:px-1.5 [&_:not(pre)>code]:py-0.5 [&_:not(pre)>code]:font-mono [&_:not(pre)>code]:text-[13px] [&_:not(pre)>code]:text-slate-800 [&_:not(pre)>code]:whitespace-nowrap"
);

const CALLOUT: Record<"info" | "success" | "warning", { icon: LucideIcon; box: string; icon_: string }> = {
  info: { icon: Info, box: "border-sky-200 bg-sky-50 text-sky-950", icon_: "text-sky-700" },
  success: { icon: ShieldCheck, box: "border-emerald-200 bg-emerald-50 text-emerald-950", icon_: "text-emerald-700" },
  warning: { icon: TriangleAlert, box: "border-amber-200 bg-amber-50 text-amber-950", icon_: "text-amber-700" },
};

/** Highlighted note inside docs text. The icon repeats what the title says. */
export function Callout({
  tone = "info",
  title,
  children,
  className,
}: {
  tone?: keyof typeof CALLOUT;
  title?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const style = CALLOUT[tone];
  const Icon = style.icon;
  return (
    <div className={cn("mt-5 flex gap-3 rounded-xl border px-4 py-3.5 text-sm leading-6", style.box, className)}>
      <Icon className={cn("mt-0.5 h-4 w-4 shrink-0", style.icon_)} aria-hidden />
      <div className="min-w-0 [&_p]:m-0! [&_p+p]:mt-2!">
        {title && <strong className="mb-1 block font-semibold">{title}</strong>}
        {children}
      </div>
    </div>
  );
}

/** Sticky "On this page" list for wide screens. */
export function TableOfContents({ items }: { items: { id: string; label: string }[] }) {
  return (
    <nav aria-label="On this page" className="sticky top-24 hidden lg:block">
      <p className="text-11 font-medium uppercase tracking-wider text-slate-500">On this page</p>
      <ul className="mt-3 space-y-0.5 border-l border-slate-200">
        {items.map((item) => (
          <li key={item.id}>
            <a
              href={`#${item.id}`}
              className="-ml-px block border-l border-transparent py-1.5 pl-3 text-13 text-slate-600 transition-colors hover:border-slate-400 hover:text-slate-900"
            >
              {item.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
