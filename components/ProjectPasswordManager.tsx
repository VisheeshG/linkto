"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Eye, EyeOff, KeyRound, Plus } from "lucide-react";
import { Button, Field, Input, cn } from "@/components/ui";
import { formatRelative } from "@/lib/format";

export interface ProjectPassword {
  id: string;
  description: string | null;
  created_at: string;
  created_by: string | null;
}

export const MIN_PASSWORD_LENGTH = 6;

/** Name of a password in sentences: who it is for, or a neutral stand-in. */
export function passwordName(password: Pick<ProjectPassword, "description">): string {
  return password.description?.trim() || "Unnamed password";
}

/**
 * The passwords that open a project's shared report, and the form that adds
 * one. Controlled: the caller loads and saves, and confirms removals (render
 * that confirmation next to, not inside, any dialog this sits in).
 */
export function ProjectPasswordManager({
  passwords,
  formOpen,
  onFormOpenChange,
  onAdd,
  onRemove,
  removingId = null,
  now,
}: {
  passwords: ProjectPassword[];
  formOpen: boolean;
  onFormOpenChange: (open: boolean) => void;
  /** Resolves with an error message, or null once the password is saved. */
  onAdd: (input: { password: string; description: string | null }) => Promise<string | null>;
  /** Asks to remove a password (the caller confirms first). */
  onRemove: (password: ProjectPassword) => void;
  removingId?: string | null;
  now?: number;
}) {
  const passwordId = useId();
  const [password, setPassword] = useState("");
  const [description, setDescription] = useState("");
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const passwordRef = useRef<HTMLInputElement>(null);
  const addRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(formOpen);

  useEffect(() => {
    if (formOpen && !wasOpen.current) {
      setPassword("");
      setDescription("");
      setVisible(false);
      setError(null);
      window.requestAnimationFrame(() => passwordRef.current?.focus());
    }
    wasOpen.current = formOpen;
  }, [formOpen]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (password.trim().length < MIN_PASSWORD_LENGTH) {
      setError(`Use at least ${MIN_PASSWORD_LENGTH} characters.`);
      passwordRef.current?.focus();
      return;
    }
    setSaving(true);
    try {
      const problem = await onAdd({ password, description: description.trim() || null });
      if (problem) {
        setError(problem);
        passwordRef.current?.focus();
        return;
      }
      onFormOpenChange(false);
      window.requestAnimationFrame(() => addRef.current?.focus());
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-3">
      {passwords.length > 0 && (
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white" aria-label="Passwords">
          {passwords.map((item) => (
            <li key={item.id} className={cn("flex items-center gap-3 px-3 py-2", removingId === item.id && "ui-refreshing")}>
              <KeyRound className="h-4 w-4 shrink-0 text-slate-500" aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-slate-900" title={passwordName(item)}>
                  {passwordName(item)}
                </p>
                <p className="text-xs text-slate-500">
                  Added{" "}
                  <time dateTime={item.created_at} title={new Date(item.created_at).toLocaleString("en-IN")}>
                    {formatRelative(item.created_at, now) ?? "—"}
                  </time>
                </p>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onRemove(item)}
                disabled={removingId !== null}
                aria-label={`Remove ${passwordName(item)}`}
              >
                Remove
              </Button>
            </li>
          ))}
        </ul>
      )}

      {formOpen ? (
        <form
          onSubmit={submit}
          noValidate
          aria-label="Add a password"
          className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:p-4"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="min-w-0">
              <label htmlFor={passwordId} className="mb-1.5 block text-13 font-medium text-slate-700">
                Password
              </label>
              <div className="relative">
                <Input
                  ref={passwordRef}
                  id={passwordId}
                  type={visible ? "text" : "password"}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (error) setError(null);
                  }}
                  autoComplete="new-password"
                  aria-describedby={error ? `${passwordId}-error` : `${passwordId}-hint`}
                  invalid={Boolean(error)}
                  className="pr-10"
                  disabled={saving}
                />
                <button
                  type="button"
                  onClick={() => setVisible((v) => !v)}
                  aria-label={visible ? "Hide password" : "Show password"}
                  aria-pressed={visible}
                  className="absolute right-1 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                >
                  {visible ? <EyeOff className="h-4 w-4" aria-hidden /> : <Eye className="h-4 w-4" aria-hidden />}
                </button>
              </div>
              {error ? (
                <p id={`${passwordId}-error`} role="alert" className="mt-1.5 text-13 text-rose-700">
                  {error}
                </p>
              ) : (
                <p id={`${passwordId}-hint`} className="mt-1.5 text-xs leading-5 text-slate-500">
                  At least {MIN_PASSWORD_LENGTH} characters. Send it to them yourself.
                </p>
              )}
            </div>
            <Field label="Who is it for?" optional hint="e.g. “Acme marketing team”, so you know which one to remove later.">
              <Input value={description} maxLength={80} onChange={(e) => setDescription(e.target.value)} disabled={saving} />
            </Field>
          </div>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" size="sm" onClick={() => onFormOpenChange(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" size="sm" loading={saving}>
              Add password
            </Button>
          </div>
        </form>
      ) : (
        <Button ref={addRef} variant="secondary" size="sm" icon={Plus} onClick={() => onFormOpenChange(true)}>
          Add password
        </Button>
      )}
    </div>
  );
}
