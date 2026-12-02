// Client-side access to a shared report: the password token kept in
// localStorage, the project request, and what each failure means for the
// reader.

import type { Link } from "@/lib/supabase";
import type { LinkStatsResult } from "@/lib/click-report";

export type SharedProject = {
  /** The owner's description is private and not sent. */
  project: { id: string; name: string; slug: string };
  brandSlug: string | null;
  links: Link[];
  linkStats: LinkStatsResult | null;
};

/** A failed request for the shared project. */
export class SharedReportError extends Error {
  constructor(
    message: string,
    /** HTTP status; 0 when the server could not be reached. */
    readonly status: number,
    /** 401: the project's name, so the password screen can show it. */
    readonly projectName: string | null = null
  ) {
    super(message);
    this.name = "SharedReportError";
  }
}

type StoredAuth = { accessToken: string; expiresAt: string };

export function storageKey(projectSlug: string): string {
  return `project_auth_${projectSlug}`;
}

/**
 * The saved token for this report. `expired` is true when one was saved but
 * its time is up (it is removed), so the password screen can say why it is
 * back.
 */
export function readStoredToken(
  projectSlug: string,
  now: Date = new Date()
): { token: string | null; expired: boolean } {
  try {
    const raw = localStorage.getItem(storageKey(projectSlug));
    if (!raw) return { token: null, expired: false };
    const parsed = JSON.parse(raw) as Partial<StoredAuth>;
    if (!parsed.accessToken || !parsed.expiresAt) {
      localStorage.removeItem(storageKey(projectSlug));
      return { token: null, expired: false };
    }
    if (new Date(parsed.expiresAt) <= now) {
      localStorage.removeItem(storageKey(projectSlug));
      return { token: null, expired: true };
    }
    return { token: parsed.accessToken, expired: false };
  } catch {
    return { token: null, expired: false };
  }
}

export function storeToken(projectSlug: string, accessToken: string, expiresAt: string): void {
  try {
    localStorage.setItem(storageKey(projectSlug), JSON.stringify({ accessToken, expiresAt }));
  } catch {
    // Storage blocked (private mode): the token still works for this visit.
  }
}

export function clearStoredToken(projectSlug: string): void {
  try {
    localStorage.removeItem(storageKey(projectSlug));
  } catch {
    // ignore
  }
}

function isNetworkError(error: unknown): boolean {
  return error instanceof TypeError || /failed to fetch|networkerror|load failed/i.test(String(error));
}

/** GET /api/public/projects/{slug}; throws SharedReportError. */
export async function fetchSharedProject(projectSlug: string, token: string | null): Promise<SharedProject> {
  let response: Response;
  try {
    response = await fetch(`/api/public/projects/${encodeURIComponent(projectSlug)}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      cache: "no-store",
    });
  } catch (error) {
    throw new SharedReportError(
      isNetworkError(error) ? "Linkto could not be reached. Check your connection and try again." : String(error),
      0
    );
  }

  if (response.status === 401) {
    const body = (await response.json().catch(() => null)) as { project?: { name?: string } } | null;
    throw new SharedReportError("Password required", 401, body?.project?.name ?? null);
  }
  if (response.status === 404) throw new SharedReportError("Report not found", 404);
  if (response.status === 429) {
    throw new SharedReportError("This report was opened too often in the last minute. Wait a minute and try again.", 429);
  }
  if (!response.ok) {
    throw new SharedReportError("The report could not be loaded. Try again in a moment.", response.status);
  }

  const data = (await response.json()) as Partial<SharedProject> & {
    locked?: boolean;
    project?: { name?: string | null };
  };
  // Protected and no valid token: the password screen.
  if (data.locked) throw new SharedReportError("Password required", 401, data.project?.name ?? null);
  if (!data.project) throw new SharedReportError("Report not found", 404);
  return {
    project: data.project,
    brandSlug: data.brandSlug ?? null,
    links: data.links ?? [],
    linkStats: data.linkStats ?? null,
  };
}

export type VerifyResult =
  | { ok: true; accessToken: string | null; expiresAt: string | null }
  | { ok: false; reason: "wrong" | "rate_limited" | "not_found" | "failed"; message: string };

/** POST /api/verify-project-password, with every outcome spelled out for the reader. */
export async function verifyReportPassword(projectSlug: string, password: string): Promise<VerifyResult> {
  let response: Response;
  try {
    response = await fetch("/api/verify-project-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ project_slug: projectSlug, password }),
    });
  } catch {
    return {
      ok: false,
      reason: "failed",
      message: "Linkto could not be reached. Check your connection and try again.",
    };
  }
  const data = (await response.json().catch(() => ({}))) as {
    valid?: boolean;
    accessToken?: string;
    expiresAt?: string;
    error?: string;
  };

  if (response.status === 429) {
    return {
      ok: false,
      reason: "rate_limited",
      message: data.error || "Too many attempts. Wait a few minutes, then try again.",
    };
  }
  if (response.status === 404) {
    return { ok: false, reason: "not_found", message: "This report no longer exists or is no longer shared." };
  }
  if (data.valid) {
    return { ok: true, accessToken: data.accessToken ?? null, expiresAt: data.expiresAt ?? null };
  }
  if (response.status === 401 || data.valid === false) {
    return { ok: false, reason: "wrong", message: "That password didn't work. Check it and try again." };
  }
  return { ok: false, reason: "failed", message: "Couldn't check the password. Try again in a moment." };
}

/** "India Standard Time" for "Asia/Kolkata"; the IANA name when the browser has no long name. */
export function timeZoneName(timeZone: string, at: Date = new Date()): string {
  try {
    const part = new Intl.DateTimeFormat("en-IN", { timeZone, timeZoneName: "long" })
      .formatToParts(at)
      .find((p) => p.type === "timeZoneName");
    return part?.value ?? timeZone;
  } catch {
    return timeZone;
  }
}
