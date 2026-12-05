"use client";

import { useEffect, useId, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import toast from "react-hot-toast";
import { Button, Dialog, Field, Input, SegmentedControl, Select, Textarea, cn } from "@/components/ui";
import type { Project } from "@/lib/supabase";
import { supabase } from "@/lib/supabase";
import { generateUniqueProjectSlug } from "@/lib/generators";
import { RESERVED_SLUGS } from "@/lib/slug-utils";
import { slugProblem, useWorkspace } from "@/hooks/useWorkspace";
import { FormError } from "./FormError";
import { UrlPreview } from "./UrlPreview";

type Errors = { name?: string; slug?: string; form?: string };
type SlugMode = "auto" | "custom";

const SLUG_MODES: { id: SlugMode; label: string }[] = [
  { id: "auto", label: "Short & random" },
  { id: "custom", label: "Choose my own" },
];

/**
 * Create a project (a campaign): name, brand, its short name in URLs and a
 * description. Problems, including a name or URL name already in use, appear
 * under the field with the dialog still open.
 */
export function NewProjectDialog({
  open,
  onClose,
  defaultBrandId = null,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  defaultBrandId?: string | null;
  onCreated?: (project: Project) => void;
}) {
  const { brands, createProject } = useWorkspace();
  const formId = useId();
  const slugHelpId = useId();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [brandId, setBrandId] = useState("");
  const [slugMode, setSlugMode] = useState<SlugMode>("auto");
  const [autoSlug, setAutoSlug] = useState("");
  const [customSlug, setCustomSlug] = useState("");
  const [generating, setGenerating] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [submitting, setSubmitting] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const slugRef = useRef<HTMLInputElement>(null);

  const slug = slugMode === "auto" ? autoSlug : customSlug;
  const brandSlug = brands.find((brand) => brand.id === brandId)?.slug ?? null;

  const generate = async () => {
    setGenerating(true);
    try {
      setAutoSlug(await generateUniqueProjectSlug(supabase));
      setErrors((current) => ({ ...current, slug: undefined }));
    } catch {
      setErrors((current) => ({
        ...current,
        slug: "A name could not be generated. Try again, or choose your own.",
      }));
    } finally {
      setGenerating(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    setName("");
    setDescription("");
    setBrandId(defaultBrandId ?? "");
    setSlugMode("auto");
    setAutoSlug("");
    setCustomSlug("");
    setErrors({});
    void generate();
    // Reset only when the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const fail = (next: Errors) => {
    setErrors(next);
    if (next.name) nameRef.current?.focus();
    else if (next.slug) slugRef.current?.focus();
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanSlug = slug.trim().toLowerCase();
    const next: Errors = {};
    if (!name.trim()) next.name = "Give the project a name.";
    if (slugMode === "auto") {
      if (!cleanSlug) next.slug = "The name is still being generated. Try again in a moment.";
    } else {
      const slugError = slugProblem(cleanSlug, { allowSingle: true, reserved: RESERVED_SLUGS });
      if (slugError) next.slug = slugError;
    }
    if (Object.keys(next).length) return fail(next);

    setErrors({});
    setSubmitting(true);
    try {
      const result = await createProject({ name, description, slug: cleanSlug, brandId: brandId || null });
      if (!result.ok) {
        fail(result.field ? { [result.field]: result.message } : { form: result.message });
        // A random slug that was taken in the meantime: have another ready.
        if (result.field === "slug" && slugMode === "auto") void generate();
        return;
      }
      toast.success("Project created");
      onCreated?.(result.value);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      initialFocus={nameRef}
      open={open}
      onClose={onClose}
      dismissible={!submitting}
      title="New project"
      description="A project is one campaign. Its links and their analytics live together."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={submitting}>
            Create project
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} noValidate className="space-y-4">
        <FormError message={errors.form} />
        <Field label="Project name" error={errors.name}>
          <Input
            ref={nameRef}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (errors.name) setErrors((current) => ({ ...current, name: undefined }));
            }}
            placeholder="e.g. Christmas launch 2026"
            maxLength={120}
          />
        </Field>
        <Field label="Brand" hint={brands.length === 0 ? "You have no brands yet. You can add this project to one later." : undefined}>
          <Select value={brandId} onChange={(e) => setBrandId(e.target.value)}>
            <option value="">No brand</option>
            {brands.map((brand) => (
              <option key={brand.id} value={brand.id}>
                {brand.name}
              </option>
            ))}
          </Select>
        </Field>

        <fieldset className="min-w-0">
          <legend className="mb-1.5 block text-13 font-medium text-slate-700">Name in URLs</legend>
          <SegmentedControl
            options={SLUG_MODES}
            value={slugMode}
            onChange={(mode) => {
              setSlugMode(mode);
              setErrors((current) => ({ ...current, slug: undefined }));
              if (mode === "auto" && !autoSlug) void generate();
            }}
            label="How the name in URLs is chosen"
          />
          <div className="mt-2 flex gap-2">
            <Input
              ref={slugRef}
              aria-label="Project name in URLs"
              aria-describedby={slugHelpId}
              invalid={Boolean(errors.slug)}
              value={slug}
              readOnly={slugMode === "auto"}
              onChange={(e) => {
                setCustomSlug(e.target.value.toLowerCase().replace(/\s+/g, "-"));
                if (errors.slug) setErrors((current) => ({ ...current, slug: undefined }));
              }}
              placeholder={slugMode === "auto" ? "Generating…" : "e.g. christmas-launch"}
              className="min-w-0 flex-1 font-mono"
              maxLength={48}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
            />
            {slugMode === "auto" && (
              <Button
                variant="secondary"
                icon={RefreshCw}
                label="Generate another"
                onClick={() => void generate()}
                loading={generating}
              />
            )}
          </div>
          <p
            id={slugHelpId}
            role={errors.slug ? "alert" : undefined}
            className={cn("mt-1.5", errors.slug ? "text-13 text-rose-700" : "text-xs leading-5 text-slate-500")}
          >
            {errors.slug ??
              (slugMode === "auto"
                ? "Short is the default: creators paste these links into bios and captions, where every character counts."
                : "Lowercase letters, numbers and hyphens. It must be unique across Linkto and cannot be changed later.")}
          </p>
        </fieldset>

        <UrlPreview brandSlug={brandSlug} projectSlug={slug.trim().toLowerCase() || "…"} />

        <Field label="Description" optional hint="A note for you and your team. Clients don't see it on the shared report.">
          <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} maxLength={300} />
        </Field>
      </form>
    </Dialog>
  );
}
