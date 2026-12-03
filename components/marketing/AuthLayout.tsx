import type { ReactNode } from "react";
import Link from "next/link";
import { BarChart3, Link2, ShieldCheck } from "lucide-react";
import { Logo } from "@/components/BrandLogo";
import { Skeleton } from "@/components/ui/States";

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
 * Sign-in and sign-up frame: the form on the left, a calm brand panel on the
 * right on wide screens; one column on phones.
 */
export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-screen bg-white lg:grid-cols-2">
      <div className="flex min-w-0 flex-col px-4 py-5 sm:px-8 lg:px-12">
        <div className="flex h-10 items-center">
          <Link href="/" aria-label="Linkto home" className="rounded-lg">
            <Logo wordmarkClassName="text-slate-900" />
          </Link>
        </div>
        <main id="main" className="flex flex-1 items-center justify-center py-10 sm:py-16">
          <div className="w-full max-w-sm">{children}</div>
        </main>
        <footer className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-slate-500 lg:justify-start">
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

      <aside
        aria-label="About Linkto"
        className="relative hidden overflow-hidden bg-slate-950 text-white lg:flex lg:flex-col lg:justify-center"
      >
        <div className="landing-grid pointer-events-none absolute inset-0" aria-hidden />
        <div className="landing-glow pointer-events-none absolute inset-x-0 top-0 h-[420px]" aria-hidden />
        <div className="relative mx-auto w-full max-w-md px-12 py-16">
          <p className="text-3xl font-semibold leading-tight tracking-tight">
            Know which creators drive <span className="brand-gradient-text">sales</span>, not just clicks.
          </p>
          <ul className="mt-10 space-y-6">
            {PROOF_POINTS.map((point) => (
              <li key={point.title} className="flex gap-4">
                <point.icon className="mt-0.5 h-5 w-5 shrink-0 text-primary-300" aria-hidden />
                <div>
                  <p className="text-[15px] font-medium text-white">{point.title}</p>
                  <p className="mt-1 text-sm leading-6 text-slate-400">{point.body}</p>
                </div>
              </li>
            ))}
          </ul>
          <p className="mt-10 border-t border-white/10 pt-6 font-mono text-13 text-slate-400" translate="no">
            linkto.in/acme/diwali/k3j9/<span className="text-white">asha</span>
          </p>
        </div>
      </aside>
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
