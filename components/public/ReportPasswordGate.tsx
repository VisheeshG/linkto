"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Eye, EyeOff, Info, Lock } from "lucide-react";
import { Button, Input } from "@/components/ui";
import { PublicShell } from "./PublicShell";

export type PasswordCheck = { ok: true } | { ok: false; message: string };

export type ReportPasswordGateProps = {
  /** Shown as the card's title. */
  projectName: string;
  /** Checks the password; resolves `{ ok: true }` once the report can open. */
  onVerify: (password: string) => Promise<PasswordCheck>;
  /** Why the screen is back (for example an access that expired). */
  notice?: string | null;
};

/**
 * The password screen in front of a protected shared report: one field with
 * show / hide, inline errors, and who to ask. Works with password managers
 * and keeps a wrong password in the field, selected, so it can be retyped
 * or corrected.
 */
export function ReportPasswordGate({ projectName, onVerify, notice }: ReportPasswordGateProps) {
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Autofocus (also when the screen comes back after the access expired).
  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (checking) return;
    if (!password) {
      setError("Enter the password you were given.");
      inputRef.current?.focus();
      return;
    }
    setChecking(true);
    setError(null);
    let result: PasswordCheck;
    try {
      result = await onVerify(password);
    } catch {
      result = { ok: false, message: "Couldn't check the password. Try again in a moment." };
    }
    setChecking(false);
    if (!result.ok) {
      setError(result.message);
      // After the re-render enables the field again.
      requestAnimationFrame(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      });
    }
  };

  const errorId = "report-password-error";
  const noticeId = "report-password-notice";

  return (
    <PublicShell className="flex flex-col items-center justify-center">
      <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-card sm:p-8">
        <div className="text-center">
          <span
            aria-hidden
            className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-slate-700 ring-1 ring-inset ring-slate-200"
          >
            <Lock className="h-5 w-5" />
          </span>
          <h1 className="text-lg font-semibold tracking-tight text-slate-900 [overflow-wrap:anywhere]">{projectName}</h1>
          <p className="mt-1 text-sm text-slate-600">This report is protected. Enter the password you were given.</p>
        </div>

        {notice && (
          <p
            id={noticeId}
            role="status"
            className="mt-5 flex gap-2 rounded-lg bg-slate-50 px-3 py-2.5 text-13 text-slate-700 ring-1 ring-inset ring-slate-200"
          >
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" aria-hidden />
            <span>{notice}</span>
          </p>
        )}

        <form onSubmit={submit} noValidate className="mt-6 space-y-4">
          {/* Lets password managers file the password under this report. */}
          <input type="text" name="username" autoComplete="username" value={projectName} readOnly hidden />
          <div>
            <label htmlFor="report-password" className="mb-1.5 block text-sm font-medium text-slate-800">
              Password
            </label>
            <div className="relative">
              <Input
                ref={inputRef}
                id="report-password"
                name="password"
                type={visible ? "text" : "password"}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (error) setError(null);
                }}
                invalid={Boolean(error)}
                aria-invalid={error ? true : undefined}
                aria-describedby={[error ? errorId : null, notice ? noticeId : null].filter(Boolean).join(" ") || undefined}
                autoComplete="current-password"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                readOnly={checking}
                className="pr-11"
              />
              <button
                type="button"
                onClick={() => {
                  setVisible((v) => !v);
                  inputRef.current?.focus();
                }}
                className="absolute right-1 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-800 pointer-coarse:h-9 pointer-coarse:w-9"
                aria-label={visible ? "Hide password" : "Show password"}
                aria-pressed={visible}
              >
                {visible ? <EyeOff className="h-4 w-4" aria-hidden /> : <Eye className="h-4 w-4" aria-hidden />}
              </button>
            </div>
            <p id={errorId} role="alert" className="mt-1.5 min-h-5 text-13 text-rose-700 empty:mt-0 empty:min-h-0">
              {error ?? ""}
            </p>
          </div>

          <Button type="submit" size="lg" loading={checking} className="w-full">
            {checking ? "Checking…" : "View report"}
          </Button>
        </form>

        <p className="mt-6 border-t border-slate-100 pt-4 text-center text-13 text-slate-500">
          No password? Ask the person who shared this link.
        </p>
      </div>
    </PublicShell>
  );
}
