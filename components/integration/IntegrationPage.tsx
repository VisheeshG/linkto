"use client";

import { useCallback, useEffect, useId, useMemo, useState, type FormEvent, type ReactNode } from "react";
import useSWR from "swr";
import {
  ArrowRight,
  BookOpen,
  Check,
  ChevronDown,
  ExternalLink,
  KeyRound,
  Link2,
  MoreHorizontal,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import toast from "react-hot-toast";
import { AppPage } from "@/components/app/AppPage";
import {
  Avatar,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  CopyButton,
  Dialog,
  DropdownMenu,
  ErrorState,
  Field,
  Input,
  LoadingBlock,
  PageHeader,
  Select,
  Skeleton,
  Switch,
  buttonClasses,
  cn,
} from "@/components/ui";
import { supabase, type TrackingSite } from "@/lib/supabase";
import { describeError, describeLoadFailure } from "@/lib/describe-error";
import { formatRelative } from "@/lib/format";
import { PLACEHOLDER_SECRET_KEY, integrationPlatforms, testModeUrl } from "@/lib/integration-snippets";
import { PlatformSteps } from "./PlatformSteps";

// `*` so the page still loads on a database without the newer optional columns.
const SITE_COLUMNS = "*";

const CURRENCIES = ["INR", "USD", "EUR", "GBP", "AED", "SGD", "AUD", "CAD"];

/** How long the page keeps checking for test events after "Open website in test mode". */
const TEST_WATCH_MS = 5 * 60 * 1000;
const TEST_POLL_MS = 3000;

type DbError = { code?: string; message?: string };

function isMissingSchema(error: DbError): boolean {
  return (
    error.code === "PGRST205" ||
    error.code === "PGRST202" ||
    error.code === "42P01" ||
    /schema cache|does not exist/i.test(error.message ?? "")
  );
}

class SitesLoadError extends Error {
  constructor(
    message: string,
    readonly notMigrated: boolean
  ) {
    super(message);
  }
}

async function loadSites(): Promise<TrackingSite[]> {
  const { data, error } = await supabase
    .from("tracking_sites")
    .select(SITE_COLUMNS)
    .order("created_at", { ascending: true });
  if (error) throw new SitesLoadError(describeLoadFailure(error), isMissingSchema(error));
  return (data as TrackingSite[]) ?? [];
}

// ---- Where a website is in its setup ------------------------------------------

type StepId = "install" | "test" | "live";

/** Which setup steps are done, from what Linkto has actually received. */
export function setupProgress(site: Pick<TrackingSite, "last_event_at" | "test_visit_at" | "test_signup_at" | "test_purchase_at">) {
  const live = !!site.last_event_at;
  const install = live || !!site.test_visit_at;
  const test = live || (!!site.test_visit_at && !!site.test_signup_at && !!site.test_purchase_at);
  const done: Record<StepId, boolean> = { install, test, live };
  const current: StepId | null = !install ? "install" : !test ? "test" : !live ? "live" : null;
  return { done, current };
}

function StatusBadge({ site }: { site: TrackingSite }) {
  if (site.last_event_at) {
    return (
      <Badge tone="success" dot>
        Receiving events
      </Badge>
    );
  }
  if (site.test_visit_at) {
    return (
      <Badge tone="info" dot>
        Tested, waiting for real traffic
      </Badge>
    );
  }
  return (
    <Badge tone="warning" dot>
      Not installed yet
    </Badge>
  );
}

// ---- The page -------------------------------------------------------------------

export function IntegrationPage({ userId }: { userId: string }) {
  const { data: sites, error, mutate, isLoading } = useSWR(["tracking-sites", userId], loadSites, {
    keepPreviousData: true,
    revalidateOnFocus: true,
    dedupingInterval: 2000,
    shouldRetryOnError: false,
  });
  const loadError = error instanceof SitesLoadError ? error : error ? new SitesLoadError(describeLoadFailure(error), false) : null;
  const notMigrated = !!loadError?.notMigrated;

  const [showNew, setShowNew] = useState(false);
  const [revealed, setRevealed] = useState<{ siteName: string; secret: string; rotated: boolean } | null>(null);
  const [removing, setRemoving] = useState<TrackingSite | null>(null);
  const [rotating, setRotating] = useState<TrackingSite | null>(null);
  const [origin, setOrigin] = useState("");
  useEffect(() => setOrigin(window.location.origin), []);

  const refresh = useCallback(() => mutate(), [mutate]);

  /** Swap one website in the cached list. */
  const patchSite = useCallback(
    (id: string, patch: Partial<TrackingSite>) =>
      mutate((list) => list?.map((s) => (s.id === id ? { ...s, ...patch } : s)), { revalidate: false }),
    [mutate]
  );

  const createSite = async (values: { name: string; domain: string; currency: string }): Promise<string | null> => {
    const { data, error: rpcError } = await supabase.rpc("create_tracking_site", {
      p_name: values.name,
      p_domain: values.domain || null,
      p_default_currency: values.currency,
    });
    const created = (data as { id: string; public_key: string; secret_key: string }[] | null)?.[0];
    if (rpcError || !created) {
      return `Couldn't add the website: ${describeError(rpcError ?? "no response")}. Try again.`;
    }
    await mutate();
    setRevealed({ siteName: values.name, secret: created.secret_key, rotated: false });
    return null;
  };

  const removeSite = async (site: TrackingSite) => {
    const { error: deleteError } = await supabase.from("tracking_sites").delete().eq("id", site.id);
    if (deleteError) {
      toast.error(`Couldn't remove ${site.name}: ${describeError(deleteError)}`);
      return;
    }
    await mutate((list) => list?.filter((s) => s.id !== site.id), { revalidate: true });
    toast.success(`${site.name} removed`);
  };

  const rotateSecret = async (site: TrackingSite) => {
    const { data, error: rpcError } = await supabase.rpc("rotate_tracking_site_secret", { p_site_id: site.id });
    if (rpcError || typeof data !== "string") {
      toast.error(`Couldn't create a new key: ${describeError(rpcError ?? "no response")}`);
      return;
    }
    await mutate();
    setRevealed({ siteName: site.name, secret: data, rotated: true });
  };

  const crumbs = [{ label: "Dashboard", href: "/dashboard" }, { label: "Conversion tracking" }];

  return (
    <AppPage crumbs={crumbs}>
      <PageHeader
        title="Conversion tracking"
        description="See the visits, signups and purchases each creator drives."
        actions={
          <>
            <a href="/guide" target="_blank" rel="noopener" className={buttonClasses({ variant: "secondary" })}>
              <BookOpen className="h-[18px] w-[18px]" aria-hidden />
              <span>Integration guide</span>
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
            {/* With no websites yet, the call to action sits under the explainer. */}
            {!notMigrated && sites && sites.length > 0 && (
              <Button icon={Plus} onClick={() => setShowNew(true)}>
                Add website
              </Button>
            )}
          </>
        }
      />

      {notMigrated ? (
        <ErrorState
          title="Conversion tracking isn't enabled on this database yet"
          message="Apply supabase/migrations/20261112000000_conversion_tracking.sql (for example with `supabase db push`), then reload this page."
          onRetry={refresh}
        />
      ) : loadError && !sites ? (
        <ErrorState title="Couldn't load your websites" message={loadError.message} onRetry={refresh} />
      ) : !sites || isLoading ? (
        <SitesSkeleton />
      ) : sites.length === 0 ? (
        <HowItWorks onAdd={() => setShowNew(true)} />
      ) : (
        <div className="space-y-4">
          {loadError && (
            <ErrorState title="Couldn't refresh your websites" message={loadError.message} onRetry={refresh} />
          )}
          {sites.map((site) => (
            <SiteCard
              key={site.id}
              site={site}
              origin={origin}
              onRefresh={refresh}
              onPatch={(patch) => patchSite(site.id, patch)}
              onRemove={() => setRemoving(site)}
              onRotate={() => setRotating(site)}
            />
          ))}
        </div>
      )}

      <NewSiteDialog open={showNew} onClose={() => setShowNew(false)} onSubmit={createSite} />
      <SecretDialog revealed={revealed} onClose={() => setRevealed(null)} />
      <ConfirmDialog
        open={removing !== null}
        onClose={() => setRemoving(null)}
        onConfirm={async () => {
          if (removing) await removeSite(removing);
          setRemoving(null);
        }}
        title={`Remove ${removing?.name ?? "this website"}?`}
        description="Its keys stop working at once, so the website can no longer report visits, signups or purchases. Events already recorded stay in your reports."
        confirmLabel="Remove website"
      />
      <ConfirmDialog
        open={rotating !== null}
        onClose={() => setRotating(null)}
        onConfirm={async () => {
          const site = rotating;
          setRotating(null);
          if (site) await rotateSecret(site);
        }}
        title="Create a new secret key?"
        description={`The current secret key of ${rotating?.name ?? "this website"} stops working at once: purchases its server sends with the old key are rejected until the server uses the new one. The snippet on the website is not affected.`}
        confirmLabel="Create new key"
        tone="primary"
      />
    </AppPage>
  );
}

function SitesSkeleton() {
  return (
    <LoadingBlock label="Loading websites">
      <div className="space-y-4" aria-hidden>
        {[0, 1].map((i) => (
          <div key={i} className="rounded-xl border border-slate-200 bg-white p-4 shadow-card sm:p-5">
            <Skeleton className="h-5 w-48" />
            <Skeleton className="mt-2 h-4 w-64 max-w-full" />
            <div className="mt-6 space-y-4">
              {[0, 1, 2].map((j) => (
                <div key={j} className="flex items-center gap-3">
                  <Skeleton className="h-6 w-6 rounded-full" />
                  <Skeleton className="h-4 w-56 max-w-full" />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </LoadingBlock>
  );
}

// ---- No websites yet: how it works ---------------------------------------------

function HowItWorks({ onAdd }: { onAdd: () => void }) {
  const steps: { title: string; body: string; diagram: ReactNode }[] = [
    {
      title: "A click gets an ID",
      body: "When someone opens a creator's link, Linkto adds a small tag to the page address it opens.",
      diagram: (
        <div className="space-y-2 text-xs">
          <div className="flex items-center gap-2">
            <Avatar name="fitwithriya" size="xs" />
            <span className="truncate text-slate-700">fitwithriya&apos;s link</span>
          </div>
          <div className="flex items-center gap-1.5 text-slate-400" aria-hidden>
            <ArrowRight className="h-3.5 w-3.5" />
          </div>
          <div className="truncate rounded-md bg-white px-2 py-1.5 font-mono text-[11px] text-slate-700 ring-1 ring-inset ring-slate-200">
            brand.com/shop?<span className="rounded bg-primary-50 px-0.5 text-primary-800">lt_id=lt_8f2k</span>
          </div>
        </div>
      ),
    },
    {
      title: "The website reports what happened",
      body: "A snippet you paste once tells Linkto when that visitor signs up or pays.",
      diagram: (
        <ul className="space-y-1.5 text-xs">
          {[
            ["Visit", "landed"],
            ["Signup", "created an account"],
            ["Purchase", "₹1,499"],
          ].map(([event, detail]) => (
            <li key={event} className="flex items-center gap-2 rounded-md bg-white px-2 py-1.5 ring-1 ring-inset ring-slate-200">
              <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden />
              <span className="font-medium text-slate-800">{event}</span>
              <span className="ml-auto truncate text-slate-500">{detail}</span>
            </li>
          ))}
        </ul>
      ),
    },
    {
      title: "You see results per creator",
      body: "Visits, signups, purchases and revenue sit next to the clicks you already track.",
      diagram: (
        <div className="overflow-hidden rounded-md bg-white text-xs ring-1 ring-inset ring-slate-200">
          <div className="flex justify-between border-b border-slate-100 bg-slate-50 px-2 py-1 text-[11px] text-slate-500">
            <span>Creator</span>
            <span>Revenue</span>
          </div>
          {[
            ["fitwithriya", "₹71,762"],
            ["rohan.lifts", "₹44,276"],
          ].map(([name, revenue]) => (
            <div key={name} className="flex items-center gap-2 border-b border-slate-100 px-2 py-1.5 last:border-0">
              <Avatar name={name} size="xs" />
              <span className="truncate text-slate-800">{name}</span>
              <span className="ml-auto font-medium tabular-nums text-slate-900">{revenue}</span>
            </div>
          ))}
        </div>
      ),
    },
  ];

  return (
    <section aria-labelledby="how-heading" className="space-y-5">
      <div>
        <h2 id="how-heading" className="text-base font-semibold tracking-tight text-slate-900">
          How it works
        </h2>
        <p className="mt-0.5 text-sm text-slate-600">
          Three steps, about ten minutes for whoever looks after the brand&apos;s website. No coupon codes or referral system.
        </p>
      </div>
      <ol className="grid gap-3 sm:gap-4 md:grid-cols-3">
        {steps.map((step, i) => (
          <li key={step.title}>
            <Card className="flex h-full flex-col">
              <div aria-hidden className="mb-4 rounded-lg bg-slate-50 p-3 ring-1 ring-inset ring-slate-100">
                {step.diagram}
              </div>
              <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-900 text-[11px] font-semibold text-white">
                  {i + 1}
                </span>
                {step.title}
              </h3>
              <p className="mt-1 text-13 leading-5 text-slate-600">{step.body}</p>
            </Card>
          </li>
        ))}
      </ol>
      <Card className="flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">Add the brand&apos;s website</h3>
          <p className="mt-0.5 text-13 text-slate-600">
            One entry per website or app. You get the snippet and a guide link to send to the developer.
          </p>
        </div>
        <Button icon={Plus} onClick={onAdd} className="max-sm:w-full">
          Add website
        </Button>
      </Card>
    </section>
  );
}

// ---- One website ------------------------------------------------------------------

function SiteCard({
  site,
  origin,
  onRefresh,
  onPatch,
  onRemove,
  onRotate,
}: {
  site: TrackingSite;
  origin: string;
  onRefresh: () => void;
  onPatch: (patch: Partial<TrackingSite>) => void;
  onRemove: () => void;
  onRotate: () => void;
}) {
  const { done, current } = setupProgress(site);
  const [openSteps, setOpenSteps] = useState<Set<StepId>>(() => new Set(current ? [current] : []));
  // When a step completes, open the next one.
  useEffect(() => {
    if (current) setOpenSteps((prev) => (prev.has(current) ? prev : new Set([...prev, current])));
  }, [current]);
  const toggle = (id: StepId) =>
    setOpenSteps((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const idBase = `site-${site.id}`;
  const lastEvent = formatRelative(site.last_event_at);

  return (
    <Card padded={false}>
      <div className="flex items-start gap-3 p-4 sm:p-5">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
            <h2 className="min-w-0 break-words text-base font-semibold tracking-tight text-slate-900">{site.name}</h2>
            <StatusBadge site={site} />
          </div>
          <p className="mt-1 flex flex-wrap gap-x-1.5 text-13 text-slate-500">
            <span className="min-w-0 break-all">{site.domain || "No website address"}</span>
            {site.last_event_at && (
              <>
                <span aria-hidden>·</span>
                <span title={new Date(site.last_event_at).toLocaleString("en-IN")}>last event {lastEvent}</span>
              </>
            )}
          </p>
        </div>
        <DropdownMenu
          label={`More actions for ${site.name}`}
          align="end"
          items={[
            {
              label: "New secret key",
              description: "The old key stops working",
              icon: KeyRound,
              onSelect: onRotate,
            },
            { separator: true },
            { label: "Remove website", icon: Trash2, tone: "danger", onSelect: onRemove },
          ]}
          trigger={(props) => (
            <button
              {...props}
              type="button"
              aria-label={`More actions for ${site.name}`}
              className={buttonClasses({ variant: "ghost", iconOnly: true, className: "-mr-1.5 -mt-1" })}
            >
              <MoreHorizontal className="h-[18px] w-[18px]" aria-hidden />
            </button>
          )}
        />
      </div>

      <ol className="border-t border-slate-100 px-4 py-2 sm:px-5" aria-label={`Setup of ${site.name}`}>
        <SetupStep
          id={`${idBase}-install`}
          number={1}
          title="Install the snippet"
          summary={done.install ? "The website sent its first event" : undefined}
          done={done.install}
          current={current === "install"}
          open={openSteps.has("install")}
          onToggle={() => toggle("install")}
        >
          <InstallStep site={site} origin={origin} idBase={idBase} />
        </SetupStep>
        <SetupStep
          id={`${idBase}-test`}
          number={2}
          title="Test it"
          summary={
            done.test
              ? site.test_purchase_at
                ? "Visit, signup and purchase received"
                : "Real events are arriving"
              : undefined
          }
          done={done.test}
          current={current === "test"}
          open={openSteps.has("test")}
          onToggle={() => toggle("test")}
        >
          <TestStep site={site} onRefresh={onRefresh} />
        </SetupStep>
        <SetupStep
          id={`${idBase}-live`}
          number={3}
          title="Go live"
          summary={
            done.live
              ? `Receiving real events · ${site.server_purchases_only ? "server purchases only" : "website and server purchases"}`
              : undefined
          }
          done={done.live}
          current={current === "live"}
          open={openSteps.has("live")}
          onToggle={() => toggle("live")}
          last
        >
          <LiveStep site={site} onPatch={onPatch} />
        </SetupStep>
      </ol>

      <KeysSection site={site} onRotate={onRotate} />
    </Card>
  );
}

function SetupStep({
  id,
  number,
  title,
  summary,
  done,
  current,
  open,
  onToggle,
  last = false,
  children,
}: {
  id: string;
  number: number;
  title: string;
  summary?: string;
  done: boolean;
  current: boolean;
  open: boolean;
  onToggle: () => void;
  last?: boolean;
  children: ReactNode;
}) {
  return (
    <li className="relative flex gap-3 py-2" aria-current={current ? "step" : undefined}>
      {/* The rail between step markers. */}
      {!last && (
        <span
          aria-hidden
          className={cn("absolute bottom-0 left-3 top-10 w-px -translate-x-1/2 bg-slate-200", open && "max-sm:hidden")}
        />
      )}
      <span
        aria-hidden
        className={cn(
          "relative z-10 mt-1.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums",
          done
            ? "bg-emerald-600 text-white"
            : current
              ? "bg-slate-900 text-white"
              : "bg-white text-slate-500 ring-1 ring-inset ring-slate-300"
        )}
      >
        {done ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : number}
      </span>
      <div className="min-w-0 flex-1">
        <h3>
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={open}
            aria-controls={`${id}-panel`}
            className="group flex w-full items-center gap-2 rounded-md py-1.5 text-left"
          >
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-slate-900">
                <span className="sr-only">Step {number}: </span>
                {title}
                <span className="sr-only">{done ? " (done)" : current ? " (next)" : ""}</span>
              </span>
              {summary && !open && <span className="block text-13 text-slate-500">{summary}</span>}
            </span>
            <ChevronDown
              className={cn("h-4 w-4 shrink-0 text-slate-400 transition-transform group-hover:text-slate-700", open && "rotate-180")}
              aria-hidden
            />
          </button>
        </h3>
        {/* On phones an open step uses the card's full width; the marker column stays above it. */}
        <div id={`${id}-panel`} hidden={!open} className="pb-3 pt-2 max-sm:-ml-9">
          {open && children}
        </div>
      </div>
    </li>
  );
}

function InstallStep({ site, origin, idBase }: { site: TrackingSite; origin: string; idBase: string }) {
  const platforms = useMemo(
    () =>
      integrationPlatforms({
        origin,
        siteKey: site.public_key,
        secretKey: PLACEHOLDER_SECRET_KEY,
        currency: site.default_currency,
      }),
    [origin, site.public_key, site.default_currency]
  );
  const guideLink = origin ? `${origin}/guide?key=${encodeURIComponent(site.public_key)}` : "";

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 rounded-lg bg-slate-50 p-3.5 ring-1 ring-inset ring-slate-200 sm:flex-row sm:items-center">
        <Link2 className="hidden h-4 w-4 shrink-0 text-slate-500 sm:block" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-slate-900">Someone else looks after the website?</p>
          <p className="text-13 text-slate-600">
            Send them the guide link. It opens the same steps with this website&apos;s key already filled in.
          </p>
        </div>
        {guideLink && (
          <CopyButton
            text={guideLink}
            label="Copy guide link for your developer"
            copiedLabel="Guide link copied"
            variant="secondary"
            size="md"
            className="max-sm:w-full"
          />
        )}
      </div>
      <div>
        <p className="mb-3 text-13 font-medium text-slate-700">Doing it yourself? Pick the platform the website runs on.</p>
        {origin ? (
          <PlatformSteps platforms={platforms} idPrefix={idBase} stepHeading="h4" nested />
        ) : (
          <Skeleton className="h-40" />
        )}
      </div>
    </div>
  );
}

/** Seconds left of the five-minute watch, ticking. */
function useCountdown(until: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (until <= Date.now()) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [until]);
  return Math.min(TEST_WATCH_MS / 1000, Math.max(0, Math.ceil((until - now) / 1000)));
}

function TestStep({ site, onRefresh }: { site: TrackingSite; onRefresh: () => void }) {
  const [watchUntil, setWatchUntil] = useState(0);
  const left = useCountdown(watchUntil);
  const watching = left > 0;
  const allReceived = !!(site.test_visit_at && site.test_signup_at && site.test_purchase_at);

  // While watching, ask for the website's state every few seconds so the checks tick by themselves.
  useEffect(() => {
    if (!watching || allReceived) return;
    const timer = setInterval(onRefresh, TEST_POLL_MS);
    return () => clearInterval(timer);
  }, [watching, allReceived, onRefresh]);

  const start = () => {
    setWatchUntil(Date.now() + TEST_WATCH_MS);
    onRefresh();
  };

  const testUrl = testModeUrl(site.domain);
  const checks = [
    { label: "Visit", hint: "the page opened with the snippet", at: site.test_visit_at },
    { label: "Signup", hint: "an account was created", at: site.test_signup_at },
    { label: "Purchase", hint: "an order was paid", at: site.test_purchase_at },
  ];
  const minutes = Math.floor(left / 60);
  const seconds = String(left % 60).padStart(2, "0");

  return (
    <div className="space-y-4">
      <p className="text-13 leading-5 text-slate-600">
        Open the website in test mode, then sign up and buy something like a customer would. Each check below ticks as
        soon as Linkto hears about it. Test events never show up in reports.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {testUrl ? (
          <a
            href={testUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={start}
            className={buttonClasses({ variant: "secondary", className: "max-sm:w-full" })}
          >
            <ExternalLink className="h-[18px] w-[18px]" aria-hidden />
            <span>Open website in test mode</span>
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        ) : (
          <p className="w-full text-13 text-slate-700">
            Add <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-xs">?lt_id=lt_test_setup</code> to any
            page address of the website to open it in test mode.{" "}
            <button type="button" onClick={start} className="font-medium text-primary-700 hover:underline">
              Start checking
            </button>
          </p>
        )}
        <Button variant="ghost" icon={RefreshCw} onClick={onRefresh}>
          Check now
        </Button>
      </div>

      <div className="rounded-lg ring-1 ring-inset ring-slate-200">
        <div className="flex items-center gap-2 border-b border-slate-100 px-3.5 py-2 text-13" role="status">
          {allReceived ? (
            <span className="font-medium text-emerald-700">All three received. The website is set up correctly.</span>
          ) : watching ? (
            <>
              <span className="relative flex h-2 w-2" aria-hidden>
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary-500 opacity-60 motion-reduce:hidden" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-primary-600" />
              </span>
              <span className="text-slate-700">Checking for test events</span>
              <span className="ml-auto tabular-nums text-slate-500">
                {minutes}:{seconds} left
              </span>
              <button
                type="button"
                onClick={() => setWatchUntil(0)}
                className="rounded font-medium text-slate-600 hover:text-slate-900 hover:underline"
              >
                Stop
              </button>
            </>
          ) : (
            <span className="text-slate-500">Not checking right now. Open the website in test mode to start.</span>
          )}
        </div>
        <ul className="divide-y divide-slate-100">
          {checks.map((check) => (
            <li key={check.label} className="flex items-center gap-3 px-3.5 py-2.5 text-sm">
              {check.at ? (
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white">
                  <Check className="h-3 w-3" strokeWidth={3} aria-hidden />
                </span>
              ) : (
                <span aria-hidden className="h-5 w-5 shrink-0 rounded-full border-2 border-dashed border-slate-300" />
              )}
              <span className="min-w-0 flex-1">
                <span className={cn("font-medium", check.at ? "text-slate-900" : "text-slate-700")}>{check.label}</span>
                <span className="text-slate-500 max-sm:hidden"> · {check.hint}</span>
              </span>
              <span
                className={cn("shrink-0 text-13", check.at ? "text-emerald-700" : "text-slate-500")}
                title={check.at ? new Date(check.at).toLocaleString("en-IN") : undefined}
              >
                {check.at ? `Received ${formatRelative(check.at)}` : "Not yet"}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function LiveStep({ site, onPatch }: { site: TrackingSite; onPatch: (patch: Partial<TrackingSite>) => void }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const on = site.server_purchases_only ?? false;
  const descId = useId();

  const change = async (value: boolean) => {
    setSaving(true);
    setError(null);
    onPatch({ server_purchases_only: value });
    const { error: updateError } = await supabase
      .from("tracking_sites")
      .update({ server_purchases_only: value })
      .eq("id", site.id);
    setSaving(false);
    if (updateError) {
      onPatch({ server_purchases_only: !value });
      setError(
        isMissingSchema(updateError) || updateError.code === "PGRST204" || updateError.code === "42501"
          ? "Apply the migration 20261118000000_server_purchases_only.sql first, then try again."
          : `Couldn't save: ${describeError(updateError)}`
      );
      return;
    }
    toast.success(value ? "Only server purchases count now" : "Website purchases count again");
  };

  return (
    <div className="space-y-4">
      <p className="text-13 leading-5 text-slate-600">
        {site.last_event_at
          ? "Real visits, signups and purchases are arriving and show up in your reports per creator."
          : "Once creators' links get real traffic, this step completes by itself and the numbers appear in your reports."}
      </p>
      <div className="rounded-lg p-3.5 ring-1 ring-inset ring-slate-200">
        <div className="flex items-start gap-3">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" aria-hidden />
          <div className="min-w-0 flex-1">
            <h4 className="text-sm font-medium text-slate-900">Which purchases count?</h4>
            <p id={descId} className="mt-0.5 text-13 leading-5 text-slate-600">
              Decide this if payouts or invoices depend on purchase numbers. Anything sent from a browser can be faked;
              purchases your server sends with the secret key cannot.
            </p>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <div className={cn("rounded-md p-3 text-13 ring-1 ring-inset", !on ? "bg-slate-50 ring-slate-300" : "ring-slate-200")}>
                <p className="font-medium text-slate-900">
                  Website and server {!on && <Badge className="ml-1">Current</Badge>}
                </p>
                <p className="mt-0.5 text-slate-600">Easiest: the snippet alone is enough. Numbers could be inflated from a browser.</p>
              </div>
              <div className={cn("rounded-md p-3 text-13 ring-1 ring-inset", on ? "bg-slate-50 ring-slate-300" : "ring-slate-200")}>
                <p className="font-medium text-slate-900">
                  Server only (verified) {on && <Badge className="ml-1">Current</Badge>}
                </p>
                <p className="mt-0.5 text-slate-600">
                  Purchases from the snippet are ignored. The server must report purchases with the &ldquo;Server
                  (verified)&rdquo; option, or none are counted.
                </p>
              </div>
            </div>
            <Switch
              checked={on}
              onChange={change}
              disabled={saving}
              label="Only count purchases sent from the server"
              description="Takes up to a minute to apply."
              className="mt-3 items-start"
            />
            {error && (
              <p role="alert" className="mt-2 text-13 text-rose-700">
                {error}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function KeysSection({ site, onRotate }: { site: TrackingSite; onRotate: () => void }) {
  return (
    <section
      aria-label={`Keys of ${site.name}`}
      className="rounded-b-xl border-t border-slate-100 bg-slate-50/60 px-4 py-3 text-13 sm:px-5"
    >
      <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
        <div className="flex min-w-0 items-center gap-2">
          <dt className="shrink-0 text-slate-500">Site key</dt>
          <dd className="flex min-w-0 items-center gap-1">
            <code className="truncate font-mono text-xs text-slate-800">{site.public_key}</code>
            <CopyButton text={site.public_key} label="Copy site key" iconOnly variant="ghost" />
          </dd>
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <dt className="shrink-0 text-slate-500">Secret key</dt>
          <dd className="flex min-w-0 items-center gap-2">
            <code className="font-mono text-xs text-slate-800">lt_sec_••••{site.secret_key_hint}</code>
            <Button variant="secondary" size="sm" icon={RefreshCw} onClick={onRotate} className="-my-1">
              Replace secret key
            </Button>
          </dd>
        </div>
      </dl>
      <p className="mt-1.5 text-xs text-slate-500">
        The site key is public and goes in the snippet. The secret key is shown once, when it is made; only the
        website&apos;s server should have it. Replace it only if it leaked: the server must then switch to the new
        key.
      </p>
    </section>
  );
}

// ---- Dialogs --------------------------------------------------------------------

function NewSiteDialog({
  open,
  onClose,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  /** Resolves with an error message, or null when the website was added. */
  onSubmit: (values: { name: string; domain: string; currency: string }) => Promise<string | null>;
}) {
  const [name, setName] = useState("");
  const [domain, setDomain] = useState("");
  const [currency, setCurrency] = useState("INR");
  const [errors, setErrors] = useState<{ name?: string; domain?: string; form?: string }>({});
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName("");
    setDomain("");
    setCurrency("INR");
    setErrors({});
  }, [open]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const next: typeof errors = {};
    if (!name.trim()) next.name = "Enter a name, for example the brand's name.";
    const address = domain.trim();
    if (address && (!testModeUrl(address) || /\s/.test(address) || !new URL(testModeUrl(address) as string).hostname.includes("."))) {
      next.domain = "That doesn't look like a website address. Example: https://www.brand.com";
    }
    setErrors(next);
    if (Object.keys(next).length) return;
    setSubmitting(true);
    try {
      const failure = await onSubmit({ name: name.trim(), domain: domain.trim(), currency });
      if (failure) setErrors({ form: failure });
      else onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      dismissible={!submitting}
      title="Add website"
      description="One entry per brand website or app that should report signups and purchases."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" form="new-site-form" loading={submitting}>
            Add website
          </Button>
        </>
      }
    >
      <form id="new-site-form" onSubmit={submit} noValidate className="space-y-4">
        <Field label="Name" error={errors.name} hint="Only you see this.">
          <Input
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (errors.name) setErrors((x) => ({ ...x, name: undefined }));
            }}
            placeholder="e.g. Acme store"
            maxLength={120}
            autoFocus
          />
        </Field>
        <Field label="Website address" optional error={errors.domain} hint="Used for the “Open website in test mode” button.">
          <Input
            type="url"
            inputMode="url"
            value={domain}
            onChange={(e) => {
              setDomain(e.target.value);
              if (errors.domain) setErrors((x) => ({ ...x, domain: undefined }));
            }}
            placeholder="https://www.brand.com"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
          />
        </Field>
        <Field label="Currency" hint="Used when a purchase is reported without a currency.">
          <Select value={currency} onChange={(e) => setCurrency(e.target.value)}>
            {CURRENCIES.map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </Select>
        </Field>
        {errors.form && (
          <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-13 text-rose-800 ring-1 ring-inset ring-rose-200">
            {errors.form}
          </p>
        )}
      </form>
    </Dialog>
  );
}

function SecretDialog({
  revealed,
  onClose,
}: {
  revealed: { siteName: string; secret: string; rotated: boolean } | null;
  onClose: () => void;
}) {
  return (
    <Dialog
      open={revealed !== null}
      onClose={onClose}
      // Shown once: only "I've saved it" closes it (no Escape, backdrop or ×).
      dismissible={false}
      title="Save this secret key"
      description={`${revealed?.siteName ?? "This website"}${revealed?.rotated ? " has a new secret key" : " is added"}. This is the only time the key is shown.`}
      footer={<Button onClick={onClose}>I&apos;ve saved it</Button>}
    >
      {revealed && (
        <div className="space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <code className="min-w-0 flex-1 select-all break-all rounded-lg bg-slate-100 px-3 py-2.5 font-mono text-xs text-slate-900">
              {revealed.secret}
            </code>
            <CopyButton text={revealed.secret} label="Copy key" variant="secondary" size="md" />
          </div>
          <ul className="list-disc space-y-1 pl-5 text-13 text-slate-600">
            <li>
              It lets the brand&apos;s server report verified purchases. If the website only uses the snippet, you can
              ignore it.
            </li>
            <li>Keep it private: never put it in a web page or app. Store it in a password manager.</li>
            {revealed.rotated && <li>The previous secret key no longer works. Update the server with this one.</li>}
          </ul>
        </div>
      )}
    </Dialog>
  );
}
