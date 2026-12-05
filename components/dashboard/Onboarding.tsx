"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, FolderPlus, X } from "lucide-react";
import { Button, buttonClasses, cardClasses, cn } from "@/components/ui";
import { TrackingUrl } from "@/components/links";
import type { OnboardingState } from "@/hooks/useWorkspace";
import { siteConfig } from "@/lib/site-config";
import { buildTrackingUrlTemplate } from "@/lib/tracking-url";

const EXAMPLE_URL = buildTrackingUrlTemplate({
  baseUrl: siteConfig.url,
  brandSlug: "yourbrand",
  projectSlug: "christmas-launch",
  shortCode: "insta",
});

type StepId = "project" | "link" | "share" | "conversions";

const STEPS: { id: StepId; title: string; text: string }[] = [
  {
    id: "project",
    title: "Create a project",
    text: "One project per campaign. Its links, numbers and client report live together.",
  },
  {
    id: "link",
    title: "Add a link",
    text: "Where creators should send people: a product page, a store, a signup form.",
  },
  {
    id: "share",
    title: "Send creators their links",
    text: "Paste the creators' handles and copy one ready URL per creator. Clicks show up here.",
  },
  {
    id: "conversions",
    title: "Optional: track signups and sales",
    text: "Add a small script to the brand's website once to see which creator drove revenue.",
  },
];

/** Where each step's action goes, for an account that has a project. */
export type OnboardingTargets = {
  /** The project to add the first link to, or to share links from. */
  project: { id: string; name: string } | null;
};

function StepAction({
  step,
  targets,
  onNewProject,
  size = "md",
}: {
  step: StepId;
  targets: OnboardingTargets;
  onNewProject: () => void;
  size?: "sm" | "md";
}) {
  if (step === "project" || !targets.project) {
    return (
      <Button icon={FolderPlus} onClick={onNewProject} size={size}>
        Create a project
      </Button>
    );
  }
  const href = `/dashboard/${targets.project.id}`;
  return (
    <Link href={href} className={buttonClasses({ variant: "primary", size })}>
      {step === "link" ? "Add a link" : "Get creator links"}
      <ArrowRight className="h-4 w-4" aria-hidden />
      <span className="sr-only"> in {targets.project.name}</span>
    </Link>
  );
}

function Checklist({ state, compact = false }: { state: OnboardingState; compact?: boolean }) {
  return (
    <ol className={cn("grid gap-x-6", compact ? "gap-y-3 sm:grid-cols-2 lg:grid-cols-4" : "gap-y-4")}>
      {STEPS.map((step, index) => {
        const done = step.id !== "conversions" && state.done[step.id];
        const current = state.current === step.id;
        return (
          <li key={step.id} className="flex min-w-0 items-start gap-3" aria-current={current ? "step" : undefined}>
            <span
              aria-hidden
              className={cn(
                "mt-px flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums",
                done
                  ? "bg-emerald-600 text-white"
                  : current
                    ? "bg-slate-900 text-white"
                    : "border border-slate-300 bg-white text-slate-600"
              )}
            >
              {done ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : index + 1}
            </span>
            <div className="min-w-0">
              <p
                className={cn(
                  "text-sm font-medium",
                  done ? "text-slate-500 line-through decoration-slate-400" : "text-slate-900"
                )}
              >
                {step.title}
                <span className="sr-only">{done ? " (done)" : current ? " (next step)" : ""}</span>
              </p>
              {!compact && <p className="mt-0.5 text-13 leading-5 text-slate-600">{step.text}</p>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * The whole dashboard for an account with nothing in it yet: what Linkto
 * will do, the four steps to the first tracked click, and what a creator's
 * tracking URL looks like.
 */
export function FirstRunPanel({
  state,
  targets,
  onNewProject,
}: {
  state: OnboardingState;
  targets: OnboardingTargets;
  onNewProject: () => void;
}) {
  const current = state.current ?? "project";
  return (
    <section aria-labelledby="first-run-title" className={cn(cardClasses, "overflow-hidden")}>
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
        <div className="p-5 sm:p-8">
          <h2 id="first-run-title" className="text-xl font-semibold tracking-tight text-slate-900">
            Get your first creator link live in two minutes
          </h2>
          <p className="mt-1.5 max-w-xl text-sm text-slate-600">
            Give every creator their own URL, then see who drove clicks, signups and sales, and share a live
            report with your client.
          </p>
          <div className="mt-6">
            <Checklist state={state} />
          </div>
          <div className="mt-6 flex flex-wrap items-center gap-2">
            <StepAction step={current} targets={targets} onNewProject={onNewProject} />
          </div>
        </div>
        <div className="border-t border-slate-200 bg-slate-50 p-5 sm:p-8 lg:border-l lg:border-t-0">
          <p className="text-11 font-medium uppercase tracking-wider text-slate-500">What creators share</p>
          <div className="mt-3 rounded-lg border border-slate-200 bg-white px-3 py-2.5 shadow-xs">
            <TrackingUrl url={EXAMPLE_URL} wrap />
          </div>
          <dl className="mt-4 space-y-2.5 text-13 text-slate-600">
            <div className="flex gap-2">
              <dt className="w-28 shrink-0 font-mono text-xs leading-5 text-slate-700">yourbrand</dt>
              <dd>The brand (optional), so the URL looks like theirs.</dd>
            </div>
            <div className="flex gap-2">
              <dt className="w-28 shrink-0 font-mono text-xs leading-5 text-slate-700">christmas-launch</dt>
              <dd>The project: one campaign.</dd>
            </div>
            <div className="flex gap-2">
              <dt className="w-28 shrink-0 font-mono text-xs leading-5 text-slate-700">insta</dt>
              <dd>The link: where people land.</dd>
            </div>
            <div className="flex gap-2">
              <dt className="w-28 shrink-0 font-mono text-xs leading-5 text-slate-700">creator</dt>
              <dd>Each creator&apos;s handle, so every click is credited.</dd>
            </div>
          </dl>
        </div>
      </div>
    </section>
  );
}

const DISMISS_KEY = "linkto:onboarding-dismissed";

function readDismissed(userId: string): boolean {
  try {
    return localStorage.getItem(`${DISMISS_KEY}:${userId}`) === "1";
  } catch {
    return false;
  }
}

/**
 * The same steps as a slim card above the dashboard, for an account that has
 * started but has no link or no click yet. Hidden for good once dismissed.
 */
export function ChecklistCard({
  userId,
  state,
  targets,
  onNewProject,
}: {
  userId: string;
  state: OnboardingState;
  targets: OnboardingTargets;
  onNewProject: () => void;
}) {
  // Hidden until storage has been read, so a dismissed card never flashes.
  const [dismissed, setDismissed] = useState(true);
  useEffect(() => setDismissed(readDismissed(userId)), [userId]);

  if (dismissed || !state.current) return null;
  const doneCount = Object.values(state.done).filter(Boolean).length;

  const dismiss = () => {
    setDismissed(true);
    try {
      localStorage.setItem(`${DISMISS_KEY}:${userId}`, "1");
    } catch {
      // Storage blocked: hidden for this visit only.
    }
  };

  return (
    <section aria-labelledby="checklist-title" className={cn(cardClasses, "relative p-4 sm:p-5")}>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:gap-8 lg:pr-8">
        <div className="min-w-0 lg:w-56 lg:shrink-0">
          <h2 id="checklist-title" className="pr-10 text-sm font-semibold text-slate-900 lg:pr-0">
            Get your first click
          </h2>
          <p className="mt-0.5 text-13 text-slate-500">
            {doneCount} of 3 steps done
          </p>
        </div>
        <div className="min-w-0 flex-1">
          <Checklist state={state} compact />
        </div>
        <div className="shrink-0">
          <StepAction step={state.current} targets={targets} onNewProject={onNewProject} size="sm" />
        </div>
      </div>
      <Button
        variant="ghost"
        size="sm"
        icon={X}
        label="Hide these steps"
        onClick={dismiss}
        className="absolute right-2 top-2"
      />
    </section>
  );
}
