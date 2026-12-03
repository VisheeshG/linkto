"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { AlertTriangle } from "lucide-react";
import { Button, Dialog, Field, Input, Textarea } from "@/components/ui";

export type DetailsValues = { name: string; description: string; slug?: string };

/**
 * What saving answered. `true` closes the dialog and `false` keeps it open
 * (the caller reported the problem itself). An object with a `message` shows
 * it under the named field, or above the form when no field is named.
 */
export type DetailsSaveResult =
  | boolean
  | { ok: true }
  | { ok: false; field?: "name" | "slug"; message: string };

type Errors = { name?: string; slug?: string; confirm?: string; form?: string };

/** Rename + describe a project or brand (and optionally change its slug). */
export function EditDetailsDialog({
  open,
  onClose,
  title,
  nameLabel = "Name",
  initial,
  slug,
  onSave,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  nameLabel?: string;
  initial: DetailsValues;
  /** Show a field for the short name used in URLs. */
  slug?: {
    /** What comes before the slug in a URL, e.g. "linkto.in/". */
    prefix: string;
    hint?: string;
    /** Returns an error, or null when the value can be used. */
    validate: (value: string) => string | null;
    /** Field label. Default "URL slug". */
    label?: string;
    /**
     * Changing the slug breaks URLs that were already shared: when given, a
     * warning with this text appears as soon as the slug differs from the
     * saved one, and saving needs its checkbox ticked.
     */
    confirmChange?: { warning: ReactNode; checkbox: ReactNode };
    /** Extra content under the field, given the slug as typed (e.g. a URL preview). */
    preview?: (value: string) => ReactNode;
  };
  onSave: (values: DetailsValues) => Promise<DetailsSaveResult>;
}) {
  const formId = useId();
  const confirmId = useId();
  const [values, setValues] = useState<DetailsValues>(initial);
  const [errors, setErrors] = useState<Errors>({});
  const [confirmed, setConfirmed] = useState(false);
  const [saving, setSaving] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const slugRef = useRef<HTMLInputElement>(null);
  const confirmRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setValues(initial);
      setErrors({});
      setConfirmed(false);
    }
    // Reset only when the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const cleanSlug = (values.slug ?? "").trim().toLowerCase();
  const slugChanged = Boolean(slug) && cleanSlug !== (initial.slug ?? "").trim().toLowerCase();
  const needsConfirm = Boolean(slug?.confirmChange) && slugChanged;

  const fail = (next: Errors) => {
    setErrors(next);
    if (next.name) nameRef.current?.focus();
    else if (next.slug) slugRef.current?.focus();
    else if (next.confirm) confirmRef.current?.focus();
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const next: Errors = {};
    if (!values.name.trim()) next.name = `Enter the ${nameLabel.toLowerCase()}.`;
    if (slug) {
      const problem = slug.validate(cleanSlug);
      if (problem) next.slug = problem;
    }
    if (needsConfirm && !confirmed && !next.slug) next.confirm = "Tick the box to confirm the change.";
    if (Object.keys(next).length) return fail(next);

    setErrors({});
    setSaving(true);
    try {
      const result = await onSave({
        name: values.name.trim(),
        description: values.description.trim(),
        slug: slug ? cleanSlug : undefined,
      });
      if (result === true || (typeof result === "object" && result.ok)) {
        onClose();
      } else if (typeof result === "object") {
        fail(result.field ? { [result.field]: result.message } : { form: result.message });
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      initialFocus={nameRef}
      open={open}
      onClose={onClose}
      dismissible={!saving}
      title={title}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={saving}>
            Save
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} noValidate className="space-y-4">
        {errors.form && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-13 text-rose-800"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden />
            <p className="min-w-0 break-words">{errors.form}</p>
          </div>
        )}
        <Field label={nameLabel} error={errors.name}>
          <Input
            ref={nameRef}
            value={values.name}
            onChange={(e) => {
              setValues((v) => ({ ...v, name: e.target.value }));
              if (errors.name) setErrors((current) => ({ ...current, name: undefined }));
            }}
          />
        </Field>
        {slug && (
          <div className="space-y-2">
            <Field
              label={slug.label ?? "URL slug"}
              error={errors.slug}
              hint={
                // A preview below already shows the whole URL.
                slug.preview ? (
                  slug.hint
                ) : (
                  <>
                    <span className="font-mono">
                      {slug.prefix}
                      <span className="font-semibold text-slate-700">{values.slug || "…"}</span>
                    </span>
                    {slug.hint ? ` · ${slug.hint}` : ""}
                  </>
                )
              }
            >
              <Input
                ref={slugRef}
                value={values.slug ?? ""}
                onChange={(e) => {
                  setValues((v) => ({ ...v, slug: e.target.value.toLowerCase().replace(/\s+/g, "-") }));
                  if (errors.slug) setErrors((current) => ({ ...current, slug: undefined }));
                }}
                className="font-mono"
                maxLength={48}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
              />
            </Field>
            {slug.preview?.(cleanSlug)}
            {needsConfirm && slug.confirmChange && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5">
                <div className="flex items-start gap-2 text-13 text-amber-900">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden />
                  <div className="min-w-0">{slug.confirmChange.warning}</div>
                </div>
                <div className="mt-2.5 flex items-start gap-2.5 pl-6">
                  <input
                    ref={confirmRef}
                    id={confirmId}
                    type="checkbox"
                    checked={confirmed}
                    onChange={(e) => {
                      setConfirmed(e.target.checked);
                      if (errors.confirm) setErrors((current) => ({ ...current, confirm: undefined }));
                    }}
                    aria-invalid={errors.confirm ? true : undefined}
                    aria-describedby={errors.confirm ? `${confirmId}-error` : undefined}
                    className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-400 accent-slate-900"
                  />
                  <div className="min-w-0">
                    <label htmlFor={confirmId} className="block text-13 font-medium text-slate-900">
                      {slug.confirmChange.checkbox}
                    </label>
                    {errors.confirm && (
                      <p id={`${confirmId}-error`} role="alert" className="mt-1 text-13 text-rose-700">
                        {errors.confirm}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
        <Field label="Description" optional hint="A note for you and your team. Clients don't see it on the shared report.">
          <Textarea
            value={values.description}
            onChange={(e) => setValues((v) => ({ ...v, description: e.target.value }))}
            rows={3}
          />
        </Field>
      </form>
    </Dialog>
  );
}
