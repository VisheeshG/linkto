"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import useSWR from "swr";
import { SearchX } from "lucide-react";
import { Analytics } from "@/components/Analytics";
import Link from "next/link";
import { EmptyState, ErrorState, buttonClasses } from "@/components/ui";
import { PublicShell } from "@/components/public/PublicShell";
import { ReportPasswordGate, type PasswordCheck } from "@/components/public/ReportPasswordGate";
import { ReportSkeleton, SharedReport } from "@/components/public/SharedReport";
import {
  SharedReportError,
  clearStoredToken,
  fetchSharedProject,
  readStoredToken,
  storeToken,
  verifyReportPassword,
} from "@/components/public/report-access";
import type { ClickSource } from "@/lib/click-source";

const EXPIRED_NOTICE = "Your access to this report has expired. Enter the password again to keep viewing it.";

/** The `?link_id=` in the address bar (a link's own report inside the shared report). */
function readLinkId(): string | null {
  return new URLSearchParams(window.location.search).get("link_id");
}

export default function SharedReportPage() {
  const params = useParams();
  const projectSlug = params.projectSlug as string;

  // The saved token is read after mount, so server and client markup agree.
  const [auth, setAuth] = useState<{ token: string | null; notice: string | null } | null>(null);
  useEffect(() => {
    const stored = readStoredToken(projectSlug);
    setAuth({ token: stored.token, notice: stored.expired ? EXPIRED_NOTICE : null });
  }, [projectSlug]);

  const token = auth?.token ?? null;
  const { data, error, isLoading, mutate } = useSWR(
    auth ? ["shared-project", projectSlug, token] : null,
    () => fetchSharedProject(projectSlug, token),
    { keepPreviousData: false, revalidateOnFocus: true, dedupingInterval: 10_000, shouldRetryOnError: false }
  );
  const failure = error instanceof SharedReportError ? error : error ? new SharedReportError(String(error), 500) : null;

  // A token we sent was refused: it expired (or the password was changed).
  const refused = failure?.status === 401 && token !== null;
  useEffect(() => {
    if (!refused) return;
    clearStoredToken(projectSlug);
    setAuth({ token: null, notice: EXPIRED_NOTICE });
  }, [refused, projectSlug]);

  const onLocked = useCallback(() => {
    clearStoredToken(projectSlug);
    setAuth({ token: null, notice: EXPIRED_NOTICE });
  }, [projectSlug]);

  const verify = async (password: string): Promise<PasswordCheck> => {
    const result = await verifyReportPassword(projectSlug, password);
    if (!result.ok) return { ok: false, message: result.message };
    if (result.accessToken && result.expiresAt) storeToken(projectSlug, result.accessToken, result.expiresAt);
    setAuth({ token: result.accessToken, notice: null });
    return { ok: true };
  };

  // ---- Which link's own report is open (?link_id=) ----------------------------
  const [linkId, setLinkId] = useState<string | null>(null);
  useEffect(() => {
    const sync = () => setLinkId(readLinkId());
    sync();
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);

  const openLink = useCallback((id: string) => {
    const url = new URL(window.location.href);
    url.searchParams.set("link_id", id);
    url.hash = "";
    window.history.pushState({ reportLink: id }, "", url.toString());
    setLinkId(id);
    window.scrollTo(0, 0);
  }, []);

  const closeLink = useCallback(() => {
    if ((window.history.state as { reportLink?: string } | null)?.reportLink) {
      window.history.back();
      return;
    }
    const url = new URL(window.location.href);
    url.searchParams.delete("link_id");
    url.hash = "";
    window.history.replaceState(null, "", url.toString());
    setLinkId(null);
  }, []);

  const source = useMemo<Extract<ClickSource, { kind: "public" }>>(
    () => ({ kind: "public", projectSlug, accessToken: token }),
    [projectSlug, token]
  );

  const title = data?.project.name ?? (failure?.status === 401 ? failure.projectName : null);
  useEffect(() => {
    if (title) document.title = `${title} · Shared report`;
  }, [title]);

  // ---- States -----------------------------------------------------------------
  if (failure?.status === 401 && !refused) {
    return (
      <ReportPasswordGate
        key={auth?.notice ?? "gate"}
        projectName={failure.projectName ?? "Shared report"}
        onVerify={verify}
        notice={auth?.notice}
      />
    );
  }

  if (failure?.status === 404) {
    return (
      <PublicShell>
        <EmptyState
          icon={SearchX}
          title="Report not found"
          description="The link may be mistyped or cut short, or the report is no longer shared. Ask the person who sent it for a fresh link."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Link href="/" className={buttonClasses({ variant: "secondary" })}>
                What is Linkto?
              </Link>
              <Link href="/login" className={buttonClasses({ variant: "ghost" })}>
                Sign in to your reports
              </Link>
            </div>
          }
          className="mt-4 sm:mt-10"
        />
      </PublicShell>
    );
  }

  if (failure && !refused) {
    return (
      <PublicShell>
        <ErrorState
          title="Couldn't load this report"
          message={failure.message}
          onRetry={() => void mutate()}
          className="mt-4 sm:mt-10"
        />
      </PublicShell>
    );
  }

  if (!data || isLoading || refused) {
    return (
      <PublicShell printable>
        <ReportSkeleton withHeader />
      </PublicShell>
    );
  }

  const selected = linkId ? data.links.find((l) => l.id === linkId) : undefined;
  if (selected) {
    return (
      <Analytics
        link={selected}
        projectSlug={data.project.slug}
        brandSlug={data.brandSlug}
        clickSource={source}
        projectName={data.project.name}
        onBack={closeLink}
      />
    );
  }

  return (
    <PublicShell printable>
      <SharedReport
        source={source}
        project={data.project}
        links={data.links}
        linkStats={data.linkStats}
        onOpenLink={openLink}
        onLocked={onLocked}
      />
    </PublicShell>
  );
}
