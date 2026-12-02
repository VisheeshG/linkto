"use client";

import { useEffect, useId, useRef, useState } from "react";
import toast from "react-hot-toast";
import { Button, Dialog, Field, Input, Textarea } from "@/components/ui";
import type { Brand } from "@/lib/supabase";
import { RESERVED_SLUGS, slugifyName } from "@/lib/slug-utils";
import { slugProblem, useWorkspace } from "@/hooks/useWorkspace";
import { FormError } from "./FormError";
import { UrlPreview } from "./UrlPreview";
import { useFocusOnOpen } from "./useFocusOnOpen";

type Errors = { name?: string; slug?: string; form?: string };

/**
 * Create a brand: name, the short name used in URLs (filled in from the name
 * until edited) and a description. Problems, including a name or URL name that
 * is already in use, appear under the field with the dialog still open.
 */
export function NewBrandDialog({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated?: (brand: Brand) => void;
}) {
  const { createBrand } = useWorkspace();
  const formId = useId();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [submitting, setSubmitting] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  useFocusOnOpen(open, nameRef);
  const slugRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setName("");
    setDescription("");
    setSlug("");
    setSlugTouched(false);
    setErrors({});
  }, [open]);

  const shownSlug = slugTouched ? slug : name.trim() ? slugifyName(name) : "";

  const fail = (next: Errors) => {
    setErrors(next);
    if (next.name) nameRef.current?.focus();
    else if (next.slug) slugRef.current?.focus();
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanSlug = shownSlug.trim().toLowerCase();
    const next: Errors = {};
    if (!name.trim()) next.name = "Enter the brand's name.";
    const slugError = slugProblem(cleanSlug, { reserved: RESERVED_SLUGS });
    if (slugError) next.slug = slugError;
    if (Object.keys(next).length) return fail(next);

    setErrors({});
    setSubmitting(true);
    try {
      const result = await createBrand({
        name,
        slug: cleanSlug,
        description,
        autoSlug: !slugTouched,
      });
      if (!result.ok) {
        fail(result.field ? { [result.field]: result.message } : { form: result.message });
        return;
      }
      toast.success("Brand created");
      onCreated?.(result.value);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      dismissible={!submitting}
      title="New brand"
      description="A brand groups a client's projects and puts its name in their tracking URLs."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={submitting}>
            Create brand
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} noValidate className="space-y-4">
        <FormError message={errors.form} />
        <Field label="Brand name" error={errors.name}>
          <Input
            ref={nameRef}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (errors.name) setErrors((current) => ({ ...current, name: undefined }));
            }}
            placeholder="e.g. Acme Fitness"
            maxLength={80}
          />
        </Field>
        <Field
          label="Name in URLs"
          error={errors.slug}
          hint="Lowercase letters, numbers and hyphens. Keep it short: creators share these links."
        >
          <Input
            ref={slugRef}
            value={shownSlug}
            onChange={(e) => {
              setSlugTouched(true);
              setSlug(e.target.value.toLowerCase().replace(/\s+/g, "-"));
              if (errors.slug) setErrors((current) => ({ ...current, slug: undefined }));
            }}
            placeholder="acme"
            className="font-mono"
            maxLength={48}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
          />
        </Field>
        <UrlPreview brandSlug={shownSlug || "brand"} />
        <Field label="Description" optional>
          <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} maxLength={300} />
        </Field>
      </form>
    </Dialog>
  );
}
