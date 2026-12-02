"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import useSWR from "swr";
import { ExternalLink, Globe, Lock, Mail, MessageCircle, Share2 } from "lucide-react";
import {
  ConfirmDialog,
  CopyButton,
  Dialog,
  ErrorState,
  LoadingBlock,
  Skeleton,
  buttonClasses,
  cn,
} from "@/components/ui";
import { TrackingUrl } from "@/components/links";
import { ProjectPasswordManager, passwordName, type ProjectPassword } from "@/components/ProjectPasswordManager";
import { supabase } from "@/lib/supabase";

type Access = "anyone" | "password";

type Confirmation = { kind: "remove-all" } | { kind: "remove"; password: ProjectPassword } | null;

/** SWR key for a project's report passwords. */
export const projectPasswordsKey = (projectId: string) => ["project-passwords", projectId] as const;

async function authHeader(): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Your session has ended. Sign in again.");
  return { Authorization: `Bearer ${token}` };
}

async function readError(response: Response, fallback: string): Promise<string> {
  const body = (await response.json().catch(() => ({}))) as { error?: unknown };
  return typeof body.error === "string" && body.error ? body.error : fallback;
}

async function fetchPasswords(projectId: string): Promise<ProjectPassword[]> {
  const response = await fetch(`/api/project-passwords?project_id=${encodeURIComponent(projectId)}`, {
    headers: await authHeader(),
  });
  if (!response.ok) throw new Error(await readError(response, "The report's passwords could not be loaded."));
  const data = (await response.json()) as { passwords?: ProjectPassword[] };
  return data.passwords ?? [];
}

async function deletePassword(id: string): Promise<void> {
  const response = await fetch(`/api/project-passwords?id=${encodeURIComponent(id)}`, {
    method: "DELETE",
    headers: await authHeader(),
  });
  if (!response.ok) throw new Error(await readError(response, "The password could not be removed. Try again."));
}

const errorText = (error: unknown, fallback: string) =>
  error instanceof Error && error.message ? error.message : fallback;

function AccessOption({
  name,
  value,
  checked,
  onSelect,
  icon: Icon,
  title,
  description,
  disabled,
}: {
  name: string;
  value: Access;
  checked: boolean;
  onSelect: (value: Access) => void;
  icon: typeof Globe;
  title: string;
  description: ReactNode;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <label
      htmlFor={id}
      className={cn(
        "flex cursor-pointer items-start gap-3 rounded-lg border bg-white px-3 py-2.5 transition-colors",
        checked ? "border-slate-900 ring-1 ring-slate-900" : "border-slate-200 hover:border-slate-300",
        disabled && "cursor-not-allowed opacity-60"
      )}
    >
      <input
        id={id}
        type="radio"
        name={name}
        value={value}
        checked={checked}
        disabled={disabled}
        onChange={() => onSelect(value)}
        aria-describedby={`${id}-desc`}
        className="mt-1 h-4 w-4 shrink-0 accent-slate-900"
      />
      <span className="min-w-0">
        <span className="flex items-center gap-1.5 text-sm font-medium text-slate-900">
          <Icon className="h-4 w-4 text-slate-500" aria-hidden />
          {title}
        </span>
        <span id={`${id}-desc`} className="mt-0.5 block text-13 text-slate-500">
          {description}
        </span>
      </span>
    </label>
  );
}

/**
 * "Who can open this report?": anyone with the link, or only people with a
 * password (the state follows whether passwords exist). Then the report link
 * to copy or open, the passwords when it is protected, and quick ways to
 * send it. Load and save problems show in place; confirmations open next to
 * this dialog, not inside it, so Escape closes only the top one.
 */
export function ShareAccessDialog({
  open,
  onClose,
  projectId,
  projectName,
  projectSlug,
  projectUrl,
}: {
  open: boolean;
  onClose: () => void;
  projectId: string;
  projectName: string;
  projectSlug: string;
  projectUrl: string;
}) {
  const groupName = useId();
  const passwordsQuery = useSWR(open ? projectPasswordsKey(projectId) : null, () => fetchPasswords(projectId), {
    keepPreviousData: true,
    revalidateOnFocus: true,
    dedupingInterval: 10_000,
  });
  const passwords = passwordsQuery.data;
  const [wantPassword, setWantPassword] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [confirm, setConfirm] = useState<Confirmation>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [canNativeShare, setCanNativeShare] = useState(false);
  const keepConfirmOpen = useRef(false);

  useEffect(() => {
    setCanNativeShare(typeof navigator !== "undefined" && typeof navigator.share === "function");
  }, []);

  useEffect(() => {
    if (!open) return;
    setWantPassword(false);
    setFormOpen(false);
    setConfirm(null);
    setConfirmError(null);
  }, [open]);

  const count = passwords?.length ?? 0;
  const protectedNow = count > 0;
  const access: Access = protectedNow || wantPassword ? "password" : "anyone";

  const choose = (next: Access) => {
    if (next === access) return;
    if (next === "password") {
      setWantPassword(true);
      setFormOpen(true);
      return;
    }
    if (protectedNow) {
      setConfirmError(null);
      setConfirm({ kind: "remove-all" });
      return;
    }
    setWantPassword(false);
    setFormOpen(false);
  };

  const forgetOwnAccess = () => {
    // The owner's own saved access to the report (from opening it) may rely on a removed password.
    try {
      localStorage.removeItem(`project_auth_${projectSlug}`);
    } catch {
      // Storage blocked: nothing saved to forget.
    }
  };

  const addPassword = async (input: { password: string; description: string | null }): Promise<string | null> => {
    try {
      const response = await fetch("/api/project-passwords", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(await authHeader()) },
        body: JSON.stringify({ project_id: projectId, password: input.password, description: input.description }),
      });
      if (!response.ok) return await readError(response, "The password could not be added. Try again.");
      const data = (await response.json()) as { password: ProjectPassword };
      await passwordsQuery.mutate((current) => [data.password, ...(current ?? [])], { revalidate: false });
      setWantPassword(false);
      return null;
    } catch (error) {
      return errorText(error, "The password could not be added. Try again.");
    }
  };

  const runConfirmed = async () => {
    if (!confirm || !passwords) return;
    const targets = confirm.kind === "remove-all" ? passwords : [confirm.password];
    setConfirmError(null);
    const removed: string[] = [];
    let failed = false;
    try {
      for (const target of targets) {
        setRemovingId(target.id);
        await deletePassword(target.id);
        removed.push(target.id);
      }
    } catch (error) {
      failed = true;
      keepConfirmOpen.current = true;
      const left = targets.length - removed.length;
      setConfirmError(
        `${errorText(error, "A password could not be removed.")}${
          removed.length ? ` ${removed.length} removed, ${left} still active.` : ""
        }`
      );
    } finally {
      setRemovingId(null);
      if (removed.length) {
        await passwordsQuery.mutate((current) => current?.filter((item) => !removed.includes(item.id)), {
          revalidate: false,
        });
        forgetOwnAccess();
      }
    }
    if (!failed && confirm.kind === "remove-all") {
      setWantPassword(false);
      setFormOpen(false);
    }
  };

  const protectedNote = protectedNow ? " It's password protected: I'll send you the password separately." : "";
  const message = `Live report for ${projectName}: ${projectUrl}${protectedNote}`;
  const enc = encodeURIComponent;
  const sendTargets = [
    { label: "WhatsApp", icon: MessageCircle, href: `https://wa.me/?text=${enc(message)}` },
    {
      label: "Email",
      icon: Mail,
      href: `mailto:?subject=${enc(`Campaign report: ${projectName}`)}&body=${enc(
        `Hi,\n\nHere is the live report for ${projectName}:\n${projectUrl}\n${protectedNote ? `\n${protectedNote.trim()}\n` : ""}`
      )}`,
    },
  ];

  const last = confirm?.kind === "remove" && count === 1;
  const confirmTitle =
    confirm?.kind === "remove-all"
      ? `Remove ${count === 1 ? "the password" : `all ${count} passwords`}?`
      : `Remove “${confirm ? passwordName(confirm.password) : ""}”?`;
  const confirmBody =
    confirm?.kind === "remove-all" ? (
      <p>
        Anyone with the link will be able to open the report again, without a password.{" "}
        {count === 1 ? "The password stops working." : `All ${count} passwords stop working.`}
      </p>
    ) : last ? (
      <p>This is the only password: once it is removed, anyone with the link can open the report.</p>
    ) : (
      <p>People using this password lose access. Everyone with another password keeps it.</p>
    );

  let accessBody: ReactNode;
  if (passwordsQuery.error && !passwords) {
    accessBody = (
      <ErrorState
        title="Couldn't check who can open the report"
        message={errorText(passwordsQuery.error, "Try again.")}
        onRetry={() => void passwordsQuery.mutate()}
      />
    );
  } else if (!passwords) {
    accessBody = (
      <LoadingBlock label="Checking who can open the report">
        <div className="grid gap-2 sm:grid-cols-2">
          <Skeleton className="h-[74px] rounded-lg" />
          <Skeleton className="h-[74px] rounded-lg" />
        </div>
      </LoadingBlock>
    );
  } else {
    accessBody = (
      <div className="space-y-3">
        <div className="grid gap-2 sm:grid-cols-2">
          <AccessOption
            name={groupName}
            value="anyone"
            checked={access === "anyone"}
            onSelect={choose}
            icon={Globe}
            title="Anyone with the link"
            description="No sign-in or password needed."
          />
          <AccessOption
            name={groupName}
            value="password"
            checked={access === "password"}
            onSelect={choose}
            icon={Lock}
            title="Only people with a password"
            description={
              protectedNow
                ? `${count} ${count === 1 ? "password" : "passwords"} active.`
                : "They enter a password you give them."
            }
          />
        </div>

        {access === "password" && (
          <div className="space-y-2">
            {!protectedNow && (
              <p className="text-13 text-slate-600">
                Add a password to protect the report. Until then, anyone with the link can open it.
              </p>
            )}
            <ProjectPasswordManager
              passwords={passwords}
              formOpen={formOpen}
              onFormOpenChange={(next) => {
                setFormOpen(next);
                if (!next && !protectedNow) setWantPassword(false);
              }}
              onAdd={addPassword}
              onRemove={(password) => {
                setConfirmError(null);
                setConfirm({ kind: "remove", password });
              }}
              removingId={removingId}
            />
            {protectedNow && (
              <p className="text-xs leading-5 text-slate-500">
                Every password opens the same report. Removing one only locks out the people who use it.
              </p>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <>
      <Dialog
        open={open}
        onClose={onClose}
        title="Share report"
        description="A live, read-only report of this project's links and clicks."
        size="lg"
      >
        <div className="space-y-6">
          <fieldset className="min-w-0">
            <legend className="mb-2 text-sm font-semibold text-slate-900">Who can open this report?</legend>
            {accessBody}
          </fieldset>

          <section aria-labelledby={`${groupName}-link`} className="min-w-0">
            <h3 id={`${groupName}-link`} className="mb-2 text-sm font-semibold text-slate-900">
              Report link
            </h3>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
              <TrackingUrl url={projectUrl} />
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <CopyButton text={projectUrl} label="Copy link" variant="primary" size="md" />
              <a
                href={projectUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={buttonClasses({ variant: "secondary", size: "md", className: "gap-2" })}
              >
                <ExternalLink className="h-4 w-4" aria-hidden />
                Open
                <span className="sr-only">(opens in a new tab)</span>
              </a>
            </div>
          </section>

          <div className="flex flex-wrap items-center gap-x-1 gap-y-2 border-t border-slate-100 pt-4">
            <span className="mr-1 text-13 text-slate-500">Send by</span>
            {sendTargets.map(({ label, icon: Icon, href }) => (
              <a
                key={label}
                href={href}
                target={href.startsWith("mailto:") ? undefined : "_blank"}
                rel="noopener noreferrer"
                className={buttonClasses({ variant: "ghost", size: "sm" })}
              >
                <Icon className="h-4 w-4" aria-hidden />
                {label}
              </a>
            ))}
            {canNativeShare && (
              <button
                type="button"
                className={buttonClasses({ variant: "ghost", size: "sm" })}
                onClick={() =>
                  navigator.share({ title: `Report: ${projectName}`, text: message, url: projectUrl }).catch(() => undefined)
                }
              >
                <Share2 className="h-4 w-4" aria-hidden />
                More…
              </button>
            )}
          </div>
        </div>
      </Dialog>

      {/* A sibling of the dialog: nested, Escape would close both. */}
      <ConfirmDialog
        open={confirm !== null}
        onClose={() => {
          if (keepConfirmOpen.current) {
            keepConfirmOpen.current = false;
            return;
          }
          setConfirm(null);
          setConfirmError(null);
        }}
        onConfirm={runConfirmed}
        title={confirmTitle}
        description={
          <>
            {confirmBody}
            {confirmError && (
              <p role="alert" className="mt-3 text-13 text-rose-700">
                {confirmError}
              </p>
            )}
          </>
        }
        confirmLabel={
          confirmError ? "Try again" : confirm?.kind === "remove-all" ? "Remove and open to anyone" : "Remove password"
        }
      />
    </>
  );
}
