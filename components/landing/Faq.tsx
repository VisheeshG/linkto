import { Plus } from "lucide-react";
import { cn } from "@/components/ui/cn";
import { marketingContainer } from "@/components/marketing/layout";
import { CONTACT_EMAIL } from "@/components/marketing/nav";
import { LANDING_FAQ } from "./landing-data";

export function Faq() {
  return (
    <section id="faq" aria-labelledby="faq-title" className="scroll-mt-16 py-14 sm:py-20">
      <div className={cn(marketingContainer, "grid gap-10 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-16")}>
        <div>
          <h2
            id="faq-title"
            className="max-w-sm text-balance text-[1.875rem] font-semibold leading-[1.15] tracking-[-0.025em] text-slate-900 sm:text-[2.5rem] sm:leading-[1.1]"
          >
            What brands and agencies ask first
          </h2>
          <p className="mt-4 text-base leading-7 text-slate-600">
            Something else? Write to{" "}
            <a
              href={`mailto:${CONTACT_EMAIL}`}
              className="font-medium text-slate-900 underline decoration-slate-300 underline-offset-4 hover:decoration-slate-900"
            >
              {CONTACT_EMAIL}
            </a>
          </p>
        </div>
        <div className="border-t border-slate-200">
          {LANDING_FAQ.map((item) => (
            <details key={item.q} className="group border-b border-slate-200">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-5 text-left text-base font-medium text-slate-900 transition-colors hover:text-slate-600 [&::-webkit-details-marker]:hidden">
                <h3>{item.q}</h3>
                <Plus
                  className="h-4 w-4 shrink-0 text-slate-500 transition-transform duration-200 group-open:rotate-45"
                  aria-hidden
                />
              </summary>
              <p className="-mt-1 max-w-2xl pb-6 pr-10 text-[15px] leading-7 text-slate-600">{item.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
