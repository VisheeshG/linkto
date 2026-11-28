"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { SearchX } from "lucide-react";
import { AppHeader, type Crumb } from "./AppHeader";
import { EmptyState, LoadingBlock, Skeleton, buttonClasses, cn } from "@/components/ui";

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

/** Skeleton shaped like a typical page (title, KPI row, list). */
export function PageSkeleton({ label = "Loading" }: { label?: string }) {
  return (
    <div className="min-h-screen bg-slate-50">
      <div className="h-14 border-b border-slate-200/80 bg-white" />
      <main className={cn(pageContainer, "py-6 sm:py-8")}>
        <LoadingBlock label={label}>
          <Skeleton className="mb-2 h-7 w-56" />
          <Skeleton className="mb-7 h-4 w-80 max-w-full" />
          <Skeleton className="mb-6 h-[88px] rounded-xl" />
          <div className="space-y-3">
            <Skeleton className="h-20 rounded-xl" />
            <Skeleton className="h-20 rounded-xl" />
            <Skeleton className="h-20 rounded-xl" />
          </div>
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
