import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { MarketingShell } from "@/components/marketing/MarketingShell";
import { marketingContainer } from "@/components/marketing/layout";
import { buttonClasses } from "@/components/ui/button-classes";
import { CONTACT_EMAIL } from "@/components/marketing/nav";
import { cn } from "@/components/ui/cn";

export const metadata: Metadata = {
  title: "Page not found",
  robots: { index: false, follow: true },
};

const NEXT_STEPS = [
  { href: "/dashboard", label: "Your dashboard", body: "Brands, campaigns and links, if you are signed in." },
  { href: "/guide", label: "Integration guide", body: "Copy-paste steps for brands adding the snippet." },
  { href: "/how-it-works", label: "How it works", body: "A 30-second walkthrough, from click to purchase." },
];

export default function NotFound() {
  return (
    <MarketingShell>
      <div className={cn(marketingContainer, "py-16 sm:py-24")}>
        <div className="max-w-xl">
          <p className="text-13 font-medium tabular-nums text-slate-500">Error 404</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-900 sm:text-4xl">
            This page does not exist
          </h1>
          <p className="mt-4 text-base leading-7 text-slate-600">
            The address may be mistyped, or the page has moved. If you followed a creator&apos;s
            tracking link, ask them to check it: the link may have expired or been removed.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/" className={buttonClasses({ size: "lg" })}>
              Go to the home page
            </Link>
            <a href={`mailto:${CONTACT_EMAIL}`} className={buttonClasses({ variant: "secondary", size: "lg" })}>
              Contact us
            </a>
          </div>
        </div>
        <ul className="mt-14 grid max-w-4xl gap-3 sm:grid-cols-3">
          {NEXT_STEPS.map((step) => (
            <li key={step.href} className="relative rounded-xl border border-slate-200 bg-white p-4 shadow-card hover:bg-slate-50">
              <Link
                href={step.href}
                className="flex items-center gap-1 text-sm font-semibold text-slate-900 after:absolute after:inset-0 after:rounded-xl"
              >
                {step.label}
                <ArrowRight className="h-3.5 w-3.5 text-slate-400" aria-hidden />
              </Link>
              <p className="mt-1 text-13 leading-5 text-slate-600">{step.body}</p>
            </li>
          ))}
        </ul>
      </div>
    </MarketingShell>
  );
}
