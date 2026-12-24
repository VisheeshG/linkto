"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { BookOpen, ChevronLeft, LayoutDashboard, LogOut, Search, Settings, Target } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { Logo } from "@/components/BrandLogo";
import { Avatar, DropdownMenu, Kbd, cn } from "@/components/ui";
import { CommandPalette } from "./CommandPalette";

export type Crumb = { label: string; href?: string; onClick?: () => void };

const NAV = [
  { href: "/dashboard", label: "Dashboard", match: (path: string) => !path.startsWith("/dashboard/integration") },
  { href: "/dashboard/integration", label: "Conversion tracking", match: (path: string) => path.startsWith("/dashboard/integration") },
];

/**
 * Persistent top bar for signed-in pages: logo (→ dashboard), breadcrumb
 * trail, section links, search (⌘K) and the account menu. On phones the
 * trail collapses to a single "‹ Parent" link so the bar stays one line.
 */
export function AppHeader({ crumbs = [] }: { crumbs?: Crumb[] }) {
  const { user, signOut } = useAuth();
  const router = useRouter();
  const pathname = usePathname() ?? "";
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [isMac, setIsMac] = useState(true);

  useEffect(() => {
    setIsMac(/mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent));
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const parent = [...crumbs].slice(0, -1).reverse().find((c) => c.href || c.onClick);
  const email = user?.email ?? "";
  const fullName = ((user?.user_metadata?.full_name as string | undefined) ?? "").trim();
  const displayName = fullName || email.split("@")[0] || "Account";

  const crumbClass = "truncate rounded px-1 py-0.5 text-slate-500 transition-colors hover:text-slate-900";

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/85 backdrop-blur-md print-hidden">
      <div className="mx-auto flex h-14 max-w-7xl items-center gap-2 px-4 lg:px-8">
        <Link href="/dashboard" className="flex shrink-0 items-center rounded-lg" aria-label="Linkto dashboard">
          <Logo />
        </Link>

        {crumbs.length > 0 && (
          <>
            {/* Phones: one back link to the nearest parent. */}
            {parent &&
              (parent.onClick ? (
                <button
                  type="button"
                  onClick={parent.onClick}
                  className="flex min-w-0 items-center gap-0.5 text-sm font-medium text-slate-700 hover:text-slate-900 sm:hidden"
                >
                  <ChevronLeft className="h-4 w-4 shrink-0" aria-hidden />
                  <span className="truncate">{parent.label}</span>
                </button>
              ) : (
                <Link
                  href={parent.href!}
                  className="flex min-w-0 items-center gap-0.5 text-sm font-medium text-slate-700 hover:text-slate-900 sm:hidden"
                >
                  <ChevronLeft className="h-4 w-4 shrink-0" aria-hidden />
                  <span className="truncate">{parent.label}</span>
                </Link>
              ))}
            {/* Tablet/desktop: full trail. */}
            <nav aria-label="Breadcrumb" className="hidden min-w-0 sm:block">
              <ol className="flex min-w-0 items-center text-sm">
                {crumbs.map((crumb, i) => {
                  const last = i === crumbs.length - 1;
                  return (
                    <li
                      key={`${crumb.label}-${i}`}
                      // The current page is also the page title right below, so it gives way
                      // first; "Dashboard" never truncates, the parents only after the current page and
                      // never below a few letters.
                      className={cn(
                        "flex items-center",
                        i === 0 ? "shrink-0" : last ? "min-w-[4.5rem] shrink-[6]" : "min-w-[4.5rem]"
                      )}
                    >
                      <span aria-hidden className="mx-1.5 select-none text-slate-300">
                        /
                      </span>
                      {crumb.onClick && !last ? (
                        <button type="button" onClick={crumb.onClick} className={crumbClass}>
                          {crumb.label}
                        </button>
                      ) : crumb.href && !last ? (
                        <Link href={crumb.href} className={crumbClass}>
                          {crumb.label}
                        </Link>
                      ) : (
                        <span
                          aria-current={last ? "page" : undefined}
                          className="max-w-[18rem] truncate px-1 font-medium text-slate-900"
                        >
                          {crumb.label}
                        </span>
                      )}
                    </li>
                  );
                })}
              </ol>
            </nav>
          </>
        )}

        <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-2">
          {/* Section links: always on wide screens, and whenever there is no trail to fit. */}
          {(
            <nav
              aria-label="Sections"
              className={cn("mr-1 hidden items-center gap-1", crumbs.length === 0 ? "md:flex" : "2xl:flex")}
            >
              {NAV.map((item) => {
                const current = item.match(pathname);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={current ? "page" : undefined}
                    className={cn(
                      "rounded-md px-2.5 py-1.5 text-sm font-medium transition-colors",
                      current ? "bg-slate-100 text-slate-900" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                    )}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          )}

          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            aria-label="Search"
            aria-keyshortcuts={isMac ? "Meta+K" : "Control+K"}
            className={cn(
              "inline-flex h-9 items-center gap-2 rounded-lg px-2.5 text-sm text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 pointer-coarse:h-10",
              // With a trail, the search box only widens from lg, so on tablets the trail keeps its room.
              crumbs.length > 0
                ? "lg:w-56 lg:border lg:border-slate-200 lg:bg-slate-50 lg:hover:border-slate-300 lg:hover:bg-white"
                : "md:w-56 md:border md:border-slate-200 md:bg-slate-50 md:hover:border-slate-300 md:hover:bg-white"
            )}
          >
            <Search className="h-4 w-4 shrink-0" aria-hidden />
            <span className={cn("hidden flex-1 text-left", crumbs.length > 0 ? "lg:inline" : "md:inline")}>Search…</span>
            <span className={cn("hidden items-center gap-0.5", crumbs.length > 0 ? "lg:flex" : "md:flex")} aria-hidden>
              <Kbd>{isMac ? "⌘" : "Ctrl"}</Kbd>
              <Kbd>K</Kbd>
            </span>
          </button>

          <DropdownMenu
            label="Account"
            header={
              <div className="flex items-center gap-2.5">
                <Avatar name={displayName} size="md" />
                <div className="min-w-0">
                  <p className="truncate text-13 font-semibold text-slate-900">{displayName}</p>
                  <p className="truncate text-xs text-slate-500">{email}</p>
                </div>
              </div>
            }
            items={[
              { label: "Dashboard", icon: LayoutDashboard, onSelect: () => router.push("/dashboard") },
              {
                label: "Conversion tracking",
                description: "Websites, snippet and keys",
                icon: Target,
                onSelect: () => router.push("/dashboard/integration"),
              },
              {
                label: "Integration guide",
                description: "Opens in a new tab",
                icon: BookOpen,
                onSelect: () => window.open("/guide", "_blank", "noopener"),
              },
              { separator: true },
              {
                label: "Account settings",
                description: "Name, email, password",
                icon: Settings,
                onSelect: () => router.push("/dashboard/account"),
              },
              { label: "Sign out", icon: LogOut, onSelect: () => void signOut() },
            ]}
            trigger={(props) => (
              <button
                {...props}
                type="button"
                aria-label={`Account menu for ${email || displayName}`}
                className="flex h-9 w-9 items-center justify-center rounded-full transition-shadow hover:ring-4 hover:ring-slate-100 pointer-coarse:h-10 pointer-coarse:w-10"
              >
                <Avatar name={displayName} size="md" />
              </button>
            )}
          />
        </div>
      </div>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </header>
  );
}
