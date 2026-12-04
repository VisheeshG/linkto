import type { ReactNode } from "react";
import Link from "next/link";
import { BarChart3, Link2, ShieldCheck } from "lucide-react";
import { Logo } from "@/components/BrandLogo";
import { Skeleton } from "@/components/ui/States";
import { cn } from "@/components/ui/cn";

const PROOF_POINTS = [
  {
    icon: Link2,
    title: "A branded link for every creator",
    body: "Paste the handles, copy the links. Each one carries the creator's name.",
  },
  {
    icon: ShieldCheck,
    title: "Genuine clicks only",
    body: "Link previews, crawlers and cloud-server traffic are left out of the numbers.",
  },
  {
    icon: BarChart3,
    title: "Revenue per creator",
    body: "Signups and purchases on the brand's site, credited to the link that brought them.",
  },
];

/**
 * Sign-in and sign-up frame: the form on white, and what Linkto does on the
 * cyan field, in dark text. Wide screens put the form column (logo, form, footer) on
 * the left and the panel in the right half. Phones and tablets stack logo,
 * form, a shorter panel (titles only) and the footer, the form centred in
 * the first screen. The password pages pass `panelOnPhones={false}`: someone
 * recovering an account on a phone needs the form, not the pitch, so there the
 * panel shows on wide screens only.
 */
export function AuthLayout({ children, panelOnPhones = true }: { children: ReactNode; panelOnPhones?: boolean }) {
  return (
    <div className="grid min-h-svh grid-cols-1 grid-rows-[auto_1fr_auto_auto] bg-white lg:min-h-screen lg:grid-cols-2 lg:grid-rows-[auto_1fr_auto]">
      <div className="px-4 pt-5 sm:px-8 lg:px-12">
        <div className="flex h-10 items-center">
          <Link href="/" aria-label="Linkto home" className="flex rounded-lg">
            <Logo wordmarkClassName="text-slate-900" />
          </Link>
        </div>
      </div>
      <main id="main" className="flex min-w-0 items-center justify-center px-4 py-10 sm:px-8 sm:py-16 lg:px-12">
        <div className="w-full max-w-sm">{children}</div>
      </main>

      <aside
        aria-label="About Linkto"
        className={cn(
          "bg-brand-field px-4 py-10 sm:px-8 sm:py-12 lg:col-start-2 lg:row-span-3 lg:row-start-1 lg:flex lg:flex-col lg:justify-center lg:px-0 lg:py-0",
          !panelOnPhones && "hidden"
        )}
      >
        <div className="mx-auto w-full max-w-sm lg:max-w-md lg:px-12 lg:py-16">
          <p className="text-balance text-2xl font-semibold leading-tight tracking-[-0.025em] text-slate-900 lg:text-3xl">
            Know which creators drive sales, not just clicks.
          </p>
          <ul className="mt-6 space-y-3 lg:mt-10 lg:space-y-6">
            {PROOF_POINTS.map((point) => (
              <li key={point.title} className="flex gap-3 lg:gap-4">
                <point.icon className="mt-0.5 h-5 w-5 shrink-0 text-slate-900" aria-hidden />
                <div>
                  <p className="text-[15px] font-medium text-slate-900">{point.title}</p>
                  <p className="mt-1 hidden text-sm leading-6 text-slate-800 lg:block">{point.body}</p>
                </div>
              </li>
            ))}
          </ul>
          <p
            className="mt-8 border-t border-slate-900/15 pt-5 font-mono text-13 text-slate-800 lg:mt-10 lg:pt-6"
            translate="no"
          >
            linkto.in/acme/diwali/k3j9/
            <span className="border-b-2 border-slate-900 pb-0.5 text-slate-900">asha</span>
          </p>
        </div>
      </aside>

      <footer className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 px-4 py-5 text-xs text-slate-500 sm:px-8 lg:justify-start lg:px-12 lg:pt-0">
        <span>© {new Date().getFullYear()} Linkto</span>
        <Link href="/privacy" className="inline-flex min-h-8 items-center hover:text-slate-800">
          Privacy
        </Link>
        <Link href="/terms" className="inline-flex min-h-8 items-center hover:text-slate-800">
          Terms
        </Link>
        <Link href="/guide" className="inline-flex min-h-8 items-center hover:text-slate-800">
          Integration guide
        </Link>
      </footer>
    </div>
  );
}

/** Shown while the session check runs: the form's shape, not a spinner. */
export function AuthFormSkeleton({ fields = 2 }: { fields?: number }) {
  return (
    <div role="status" aria-live="polite">
      <span className="sr-only">Checking whether you are signed in…</span>
      <Skeleton className="h-8 w-48" />
      <Skeleton className="mt-3 h-4 w-64" />
      <div className="mt-8 space-y-5">
        {Array.from({ length: fields }, (_, i) => (
          <div key={i}>
            <Skeleton className="h-4 w-20" />
            <Skeleton className="mt-2 h-10 w-full rounded-lg" />
          </div>
        ))}
        <Skeleton className="h-11 w-full rounded-lg" />
      </div>
    </div>
  );
}
