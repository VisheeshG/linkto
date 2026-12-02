import type { ReactNode } from "react";
import { DocsHero, MarketingShell, proseClasses } from "@/components/marketing/MarketingShell";
import { marketingContainer } from "@/components/marketing/buttons";
import { CONTACT_EMAIL } from "@/components/marketing/nav";
import { cn } from "@/components/ui/cn";

export { CONTACT_EMAIL };

/** Frame for the Privacy and Terms pages: shared header and footer, readable column. */
export function LegalPage({
  title,
  updated,
  intro,
  children,
}: {
  title: string;
  updated: string;
  intro: ReactNode;
  children: ReactNode;
}) {
  return (
    <MarketingShell>
      <DocsHero eyebrow="Legal" title={title} description={intro} meta={`Last updated ${updated}`} />
      <div className={cn(marketingContainer, "py-10 sm:py-14")}>
        <div className={cn(proseClasses, "space-y-10")}>{children}</div>
        <p className="mt-12 max-w-[42rem] border-t border-slate-200 pt-6 text-sm text-slate-600">
          Questions about this page? Email{" "}
          <a href={`mailto:${CONTACT_EMAIL}`} className="font-medium text-primary-700 hover:underline">
            {CONTACT_EMAIL}
          </a>
          .
        </p>
      </div>
    </MarketingShell>
  );
}

export function LegalSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2>{title}</h2>
      {children}
    </section>
  );
}
