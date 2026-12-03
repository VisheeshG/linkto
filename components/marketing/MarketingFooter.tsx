import Link from "next/link";
import { Logo } from "@/components/BrandLogo";
import { cn } from "@/components/ui/cn";
import { marketingContainer } from "@/components/marketing/layout";
import { MarketingLink } from "./MarketingLink";
import { CONTACT_EMAIL } from "./nav";

const COLUMNS = [
  {
    title: "Product",
    links: [
      { href: "/#features", label: "Features" },
      { href: "/how-it-works", label: "How it works" },
      { href: "/#compare", label: "Compare" },
      { href: "/#faq", label: "FAQ" },
    ],
  },
  {
    title: "For brands",
    links: [
      { href: "/guide", label: "Integration guide" },
      { href: "/guide#verified", label: "Verified purchases" },
      { href: "/guide#test", label: "Test your setup" },
    ],
  },
  {
    title: "Company",
    links: [
      { href: `mailto:${CONTACT_EMAIL}`, label: "Contact" },
      { href: "/privacy", label: "Privacy" },
      { href: "/terms", label: "Terms" },
    ],
  },
] as const;

/**
 * Footer of every public page. On wide screens it splits in two halves like
 * the sections above it, so the links start on the same line as their leads.
 */
export function MarketingFooter() {
  return (
    <footer className="border-t border-slate-200 bg-slate-50 text-slate-600">
      <div className={cn(marketingContainer, "py-12 sm:py-16")}>
        <div className="grid gap-y-10 lg:grid-cols-2 lg:gap-x-16">
          <div className="max-w-xs">
            <Link href="/" aria-label="Linkto home" className="inline-flex rounded-lg">
              <Logo wordmarkClassName="text-slate-900" />
            </Link>
            <p className="mt-4 text-sm leading-6">Branded creator links, tracked from the click to the purchase.</p>
          </div>
          <div className="grid grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-3">
            {COLUMNS.map((col) => (
              <nav key={col.title} aria-label={col.title}>
                <h2 className="text-sm font-medium text-slate-900">{col.title}</h2>
                <ul className="mt-3 space-y-1">
                  {col.links.map((link) => (
                    <li key={link.href}>
                      <MarketingLink
                        href={link.href}
                        className="inline-flex min-h-8 items-center text-sm transition-colors hover:text-slate-900"
                      >
                        {link.label}
                      </MarketingLink>
                    </li>
                  ))}
                </ul>
              </nav>
            ))}
          </div>
        </div>
        <div className="mt-12 flex flex-col gap-2 border-t border-slate-200 pt-6 text-13 text-slate-500 sm:flex-row sm:justify-between">
          <p>© {new Date().getFullYear()} Linkto</p>
          <p className="text-pretty">Made for agencies and brands running creator campaigns in India.</p>
        </div>
      </div>
    </footer>
  );
}
