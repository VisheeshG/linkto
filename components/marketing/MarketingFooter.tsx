import Link from "next/link";
import { Logo } from "@/components/BrandLogo";
import { cn } from "@/components/ui/cn";
import { marketingContainer } from "@/components/marketing/layout";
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

/** Footer of every public page. */
export function MarketingFooter() {
  return (
    <footer className="border-t border-white/10 bg-slate-950 text-slate-400">
      <div className={cn(marketingContainer, "py-12 sm:py-16")}>
        <div className="grid grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-3 lg:grid-cols-[2fr_1fr_1fr_1fr]">
          <div className="col-span-2 max-w-xs sm:col-span-3 lg:col-span-1">
            <Link href="/" aria-label="Linkto home" className="inline-flex rounded-lg">
              <Logo variant="plain" className="text-white" wordmarkClassName="text-white" />
            </Link>
            <p className="mt-3 text-sm leading-6">
              Branded creator links, tracked from the click to the purchase.
            </p>
          </div>
          {COLUMNS.map((col) => (
            <nav key={col.title} aria-label={col.title}>
              <h2 className="text-11 font-medium uppercase tracking-wider text-slate-400">{col.title}</h2>
              <ul className="mt-3 space-y-1">
                {col.links.map((link) => (
                  <li key={link.href}>
                    <Link
                      href={link.href}
                      className="inline-flex min-h-8 items-center text-sm text-slate-300 transition-colors hover:text-white"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
        <p className="mt-12 border-t border-white/10 pt-6 text-xs">
          © {new Date().getFullYear()} Linkto. Made for agencies and brands running creator campaigns in India.
        </p>
      </div>
    </footer>
  );
}
