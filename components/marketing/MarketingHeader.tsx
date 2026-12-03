import Link from "next/link";
import { Logo } from "@/components/BrandLogo";
import { cn } from "@/components/ui/cn";
import { buttonClasses } from "@/components/ui/button-classes";
import { marketingContainer } from "@/components/marketing/layout";
import { MARKETING_NAV, type MarketingNavId } from "./nav";
import { MobileMenu } from "./MobileMenu";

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
      <header className="sticky top-0 z-50 border-b border-slate-200/80 bg-white/80 backdrop-blur-lg backdrop-saturate-150">
        <div className={cn(marketingContainer, "flex h-16 items-center gap-4")}>
          <Link href="/" aria-label="Linkto home" className="rounded-lg">
            <Logo wordmarkClassName="text-slate-900" />
          </Link>
          <nav aria-label="Main" className="ml-6 hidden md:block">
            <ul className="flex items-center gap-1">
              {MARKETING_NAV.map((item) => (
                <li key={item.id}>
                  <Link
                    href={item.href}
                    aria-current={current === item.id ? "page" : undefined}
                    className="inline-flex h-9 items-center rounded-lg px-3 text-sm font-medium text-slate-600 transition-colors hover:text-slate-900 aria-[current=page]:text-slate-900"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <Link href="/login" className={buttonClasses({ variant: "ghost", className: "hidden md:inline-flex" })}>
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
