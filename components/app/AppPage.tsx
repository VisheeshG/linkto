"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { SearchX } from "lucide-react";
import { AppHeader, type Crumb } from "./AppHeader";
import { EmptyState, LoadingBlock, Skeleton, buttonClasses, cardClasses, cn } from "@/components/ui";
import { Logo } from "@/components/BrandLogo";
import { useAuth } from "@/contexts/AuthContext";

/** Width and gutters shared by every signed-in page. */
export const pageContainer = "mx-auto w-full max-w-7xl px-4 lg:px-8";

/** Signed-in page frame: header + centered content column. */
export function AppPage({
  crumbs,
  children,
  className,
}: {
  crumbs?: Crumb[];
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <AppHeader crumbs={crumbs} />
      <main className={cn(pageContainer, "flex-1 py-6 sm:py-8", className)}>{children}</main>
    </div>
  );
}

export type PageSkeletonVariant = "dashboard" | "project" | "analytics" | "list" | "form";

/** The header's shape while the session is checked: logo, links, search, avatar. */
function HeaderSkeleton() {
  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/85 backdrop-blur-md print-hidden">
      <div className="mx-auto flex h-14 max-w-7xl items-center gap-2 px-4 lg:px-8">
        <Link href="/dashboard" className="relative flex shrink-0 items-center rounded-lg after:absolute after:inset-y-0 after:left-1/2 after:w-7 after:-translate-x-1/2 after:content-['']" aria-label="Linkto dashboard">
          <Logo wordmarkClassName="hidden sm:block" />
        </Link>
        <div className="ml-auto flex items-center gap-2">
          <Skeleton className="hidden h-5 w-20 md:block" />
          <Skeleton className="hidden h-5 w-32 md:block" />
          <Skeleton className="h-9 w-9 rounded-lg md:w-56" />
          <Skeleton className="h-9 w-9 rounded-full" />
        </div>
      </div>
    </header>
  );
}

function KpiSkeleton({ cells = 4 }: { cells?: number }) {
  return (
    <div className={cn(cardClasses, "grid grid-cols-2 overflow-hidden lg:grid-cols-4")}>
      {Array.from({ length: cells }, (_, i) => (
        <div key={i} className="border-b border-r border-slate-100 p-4 sm:p-5">
          <Skeleton className="h-3.5 w-24" />
          <Skeleton className="mt-3 h-7 w-20" />
          <Skeleton className="mt-2 h-3 w-28" />
        </div>
      ))}
    </div>
  );
}

function ChartCardSkeleton({ className }: { className?: string }) {
  return (
    <div className={cn(cardClasses, "p-4 sm:p-5", className)}>
      <Skeleton className="h-4 w-32" />
      <Skeleton className="mt-2 h-3 w-48" />
      <div className="mt-6 flex h-40 items-end justify-around border-b border-slate-100 sm:h-52">
        {[40, 55, 35, 60, 72, 50, 65, 80, 58, 70, 45, 62].map((h, i) => (
          <Skeleton key={i} className={cn("w-4 rounded-b-none sm:w-6", i > 8 && "hidden sm:block")} style={{ height: `${h}%` }} />
        ))}
      </div>
    </div>
  );
}

function ListCardSkeleton({ rows = 5, title = true }: { rows?: number; title?: boolean }) {
  return (
    <div className={cn(cardClasses, "overflow-hidden")}>
      {title && (
        <div className="border-b border-slate-100 p-4 sm:px-5">
          <Skeleton className="h-4 w-28" />
        </div>
      )}
      <div className="divide-y divide-slate-100">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="flex items-center gap-3 px-4 py-3.5 sm:px-5">
            <Skeleton className="h-8 w-8 shrink-0 rounded-full" />
            <div className="min-w-0 flex-1">
              <Skeleton className="h-4 w-40 max-w-full" />
              <Skeleton className="mt-1.5 h-3 w-56 max-w-full" />
            </div>
            <Skeleton className="h-4 w-12" />
          </div>
        ))}
      </div>
    </div>
  );
}

function TabsSkeleton() {
  return (
    <div className="mb-6 flex gap-6 border-b border-slate-200 pb-3">
      {[16, 20, 24, 18].map((w, i) => (
        <Skeleton key={i} className="h-4" style={{ width: `${w * 4}px` }} />
      ))}
    </div>
  );
}

/**
 * First-load placeholder in the shape of the page that is coming: the real
 * header (or its outline while the session is checked) and the page's own
 * layout of title, tabs, KPI row, chart and lists.
 */
export function PageSkeleton({
  label = "Loading",
  variant = "list",
}: {
  label?: string;
  variant?: PageSkeletonVariant;
}) {
  const { user } = useAuth();
  const withEyebrow = variant === "project" || variant === "analytics";
  return (
    <div className="min-h-screen bg-slate-50">
      {user ? <AppHeader /> : <HeaderSkeleton />}
      <main className={cn(pageContainer, "py-6 sm:py-8", variant === "form" && "max-w-3xl")}>
        <LoadingBlock label={label}>
          <div className="mb-6">
            {withEyebrow && <Skeleton className="mb-2 h-3.5 w-28" />}
            <Skeleton className="h-7 w-56 max-w-full" />
            <Skeleton className="mt-2 h-4 w-80 max-w-full" />
          </div>
          {withEyebrow && <TabsSkeleton />}
          {variant === "analytics" && (
            <div className="mb-4 flex flex-wrap gap-2">
              <Skeleton className="h-9 w-40 rounded-lg" />
              <Skeleton className="h-9 w-24 rounded-lg" />
              <Skeleton className="ml-auto h-9 w-28 rounded-lg" />
            </div>
          )}
          {variant === "form" ? (
            <div className="space-y-4">
              {[0, 1, 2].map((i) => (
                <div key={i} className={cn(cardClasses, "p-4 sm:p-5")}>
                  <Skeleton className="h-4 w-28" />
                  <Skeleton className="mt-2 h-3 w-56 max-w-full" />
                  <Skeleton className="mt-5 h-9 w-full max-w-sm rounded-lg" />
                  <Skeleton className="mt-4 h-9 w-28 rounded-lg" />
                </div>
              ))}
            </div>
          ) : variant === "list" ? (
            <ListCardSkeleton rows={6} />
          ) : (
            <div className="space-y-4">
              <KpiSkeleton />
              {variant === "project" ? (
                <ListCardSkeleton rows={6} />
              ) : (
                <>
                  <ChartCardSkeleton />
                  <div className="grid gap-3 sm:gap-4 lg:grid-cols-2">
                    <ListCardSkeleton rows={4} />
                    <ListCardSkeleton rows={4} />
                  </div>
                </>
              )}
            </div>
          )}
        </LoadingBlock>
      </main>
    </div>
  );
}

export function PageNotFound({
  title,
  description,
  crumbs,
}: {
  title: string;
  description: ReactNode;
  crumbs?: Crumb[];
}) {
  return (
    <AppPage crumbs={crumbs}>
      <EmptyState
        icon={SearchX}
        title={title}
        description={description}
        action={
          <Link href="/dashboard" className={buttonClasses({ variant: "primary" })}>
            Back to dashboard
          </Link>
        }
        className="mt-6"
      />
    </AppPage>
  );
}
