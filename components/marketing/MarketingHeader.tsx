import Link from "next/link";
import { Logo } from "@/components/BrandLogo";
import { cn } from "@/components/ui/cn";
import { MARKETING_NAV, type MarketingNavId } from "./nav";
import { MobileMenu } from "./MobileMenu";
import { marketingContainer, type MarketingTone } from "@/components/marketing/layout";
import { buttonClasses } from "@/components/ui/button-classes";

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

/**
 * Sticky header of the public pages. "dark" sits on the landing hero; "light"
 * on docs, legal and auth-adjacent pages. Same logo, links and buttons.
 */
export function MarketingHeader({
  tone = "light",
  current,
}: {
  tone?: MarketingTone;
  current?: MarketingNavId;
}) {
  const dark = tone === "dark";
  return (
    <>
      <SkipLink />
      <header
        className={cn(
          "sticky top-0 z-50 border-b backdrop-blur-xl",
          dark ? "border-white/10 bg-slate-950" : "border-slate-200 bg-white/90"
        )}
      >
        <div className={cn(marketingContainer, "relative flex h-16 items-center gap-4")}>
          <Link href="/" aria-label="Linkto home" className="rounded-lg">
            <Logo
              variant={dark ? "plain" : "tile"}
              className={dark ? "text-white" : undefined}
              wordmarkClassName={dark ? "text-white" : "text-slate-900"}
            />
          </Link>
          <nav aria-label="Main" className="ml-6 hidden md:block">
            <ul className="flex items-center gap-1">
              {MARKETING_NAV.map((item) => (
                <li key={item.id}>
                  <Link
                    href={item.href}
                    aria-current={current === item.id ? "page" : undefined}
                    className={cn(
                      "inline-flex h-9 items-center rounded-lg px-3 text-sm font-medium transition-colors",
                      dark
                        ? "text-slate-300 hover:bg-white/10 hover:text-white aria-[current=page]:text-white"
                        : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 aria-[current=page]:text-slate-900"
                    )}
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <Link
              href="/login"
              className={buttonClasses({ variant: "ghost", tone, className: "hidden md:inline-flex" })}
            >
              Sign in
            </Link>
            <Link href="/signup" className={buttonClasses({ variant: "primary", tone })}>
              Start free
            </Link>
            <MobileMenu tone={tone} current={current} />
          </div>
        </div>
      </header>
    </>
  );
}
