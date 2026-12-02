"use client";

import { useEffect } from "react";
import Link from "next/link";
import { RotateCw } from "lucide-react";
import { MarketingShell } from "@/components/marketing/MarketingShell";
import { marketingContainer } from "@/components/marketing/layout";
import { buttonClasses } from "@/components/ui/button-classes";
import { CONTACT_EMAIL } from "@/components/marketing/nav";
import { cn } from "@/components/ui/cn";

/** Error boundary for every page: explains, offers a retry and a way out. */
export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <MarketingShell>
      <div className={cn(marketingContainer, "py-16 sm:py-24")}>
        <div className="max-w-xl">
          <p className="text-13 font-medium text-slate-500">Something went wrong</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-900 sm:text-4xl">
            This page could not be shown
          </h1>
          <p className="mt-4 text-base leading-7 text-slate-600">
            It may be a brief connection problem. Try again; if it keeps happening, email{" "}
            <a href={`mailto:${CONTACT_EMAIL}`} className="font-medium text-primary-700 hover:underline">
              {CONTACT_EMAIL}
            </a>
            {error.digest ? (
              <>
                {" "}
                and mention the reference <span className="font-mono text-sm text-slate-800">{error.digest}</span>
              </>
            ) : null}
            .
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <button type="button" onClick={reset} className={buttonClasses({ size: "lg" })}>
              <RotateCw className="h-4 w-4" aria-hidden />
              Try again
            </button>
            <Link href="/" className={buttonClasses({ variant: "secondary", size: "lg" })}>
              Go to the home page
            </Link>
          </div>
        </div>
      </div>
    </MarketingShell>
  );
}
