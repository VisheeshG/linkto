import Link from "next/link";
import { Logo } from "@/components/BrandLogo";
import { cn } from "@/components/ui/cn";
import { buttonClasses } from "@/components/ui/button-classes";
import { marketingContainer } from "@/components/marketing/layout";
import { MarketingLink } from "./MarketingLink";
import { MARKETING_NAV, type MarketingNavId } from "./nav";
import { MobileMenu } from "./MobileMenu";

/** The header's text links, Sign in among them: ink on hover, no pill. */
const navLink =
  "h-9 items-center rounded-lg px-3 text-sm font-medium text-slate-600 transition-colors hover:text-slate-900 aria-[current=page]:text-slate-900";

/** Visually hidden until focused: lets keyboard users jump past the header. */
export function SkipLink({ target = "main" }: { target?: string }) {
  return (
    <a
      href={`#${target}`}
      className="sr-only z-[60] rounded-lg bg-white px-4 py-2.5 text-sm font-medium text-slate-900 shadow-pop focus:not-sr-only focus:fixed focus:left-4 focus:top-3"
    >
      Skip to content
    </a>
  );
}

/** Sticky header of every public page: logo, the main links, sign in and sign up. */
export function MarketingHeader({ current }: { current?: MarketingNavId }) {
  return (
    <>
      <SkipLink />
      {/* Solid white on every page: a see-through header would tint cyan over the home page's cyan field. */}
      <header data-marketing-header className="sticky top-0 z-50 border-b border-slate-200/80 bg-white">
        <div className={cn(marketingContainer, "flex h-16 items-center gap-4")}>
          {/* A flex box, not an inline one: no line box under the logo, so it centres with the links. */}
          <Link href="/" aria-label="Linkto home" className="flex rounded-lg">
            <Logo wordmarkClassName="text-slate-900" />
          </Link>
          <nav aria-label="Main" className="ml-6 hidden md:block">
            <ul className="flex items-center gap-1">
              {MARKETING_NAV.map((item) => (
                <li key={item.id}>
                  <MarketingLink
                    href={item.href}
                    aria-current={current === item.id ? "page" : undefined}
                    className={cn("inline-flex", navLink)}
                  >
                    {item.label}
                  </MarketingLink>
                </li>
              ))}
            </ul>
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <Link href="/login" className={cn("hidden md:inline-flex", navLink)}>
              Sign in
            </Link>
            <Link href="/signup" className={buttonClasses()}>
              Start free
            </Link>
            <MobileMenu current={current} />
          </div>
        </div>
      </header>
    </>
  );
}
