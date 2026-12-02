"use client";

import { useEffect, useId, useRef, useState } from "react";
import { AlertTriangle } from "lucide-react";
import toast from "react-hot-toast";
import { Button, Dialog, Field, Select } from "@/components/ui";
import type { Project } from "@/lib/supabase";
import { siteConfig } from "@/lib/site-config";
import { formatCount } from "@/lib/format";
import { useWorkspace } from "@/hooks/useWorkspace";
import { FormError } from "./FormError";
import { UrlPreview } from "./UrlPreview";
import { useFocusOnOpen } from "./useFocusOnOpen";

const host = siteConfig.url.replace(/^https?:\/\//, "");

/**
 * Move a project to another brand, or out of every brand. Leaving a brand
 * breaks the branded URLs creators already have, so the dialog says so before
 * anything is moved.
 */
export function MoveProjectDialog({
  project,
  open,
  onClose,
  onMoved,
}: {
  /** The project being moved; may stay set while the dialog closes. */
  project: Project | null;
  open: boolean;
  onClose: () => void;
  onMoved?: (project: Project, brandId: string | null) => void;
}) {
  const { brands, moveProject, summary } = useWorkspace();
  const formId = useId();
  const [target, setTarget] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const selectRef = useRef<HTMLSelectElement>(null);
  useFocusOnOpen(open, selectRef);

  useEffect(() => {
    if (!open) return;
    setTarget(project?.brand_id ?? "");
    setError(null);
    // Reset only when the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const current = project?.brand_id ?? "";
  const targetBrand = brands.find((brand) => brand.id === target) ?? null;
  const currentBrand = brands.find((brand) => brand.id === current) ?? null;
  const links = project ? summary.byProject[project.id]?.links ?? 0 : 0;
  const breaksUrls = currentBrand !== null && target !== current && links > 0;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!project || target === current) return;
    setBusy(true);
    setError(null);
    try {
      const result = await moveProject(project.id, target || null);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      toast.success(targetBrand ? `Moved to ${targetBrand.name}` : "Removed from its brand");
      onMoved?.(project, target || null);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open && project !== null}
      onClose={onClose}
      dismissible={!busy}
      title="Move project"
      description={project ? `Choose the brand “${project.name}” belongs to.` : undefined}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={busy} disabled={target === current}>
            Move
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} noValidate className="space-y-3">
        <FormError message={error} />
        <Field
          label="Brand"
          hint={
            currentBrand
              ? undefined
              : "Links already shared keep working. New creator links will carry the brand's name."
          }
        >
          <Select ref={selectRef} value={target} onChange={(e) => setTarget(e.target.value)}>
            <option value="">No brand</option>
            {brands.map((brand) => (
              <option key={brand.id} value={brand.id}>
                {brand.name}
              </option>
            ))}
          </Select>
        </Field>
        <UrlPreview
          title={target === current ? "Creator links look like" : "After the move, creator links look like"}
          brandSlug={targetBrand?.slug ?? null}
          projectSlug={project?.slug}
        />
        {breaksUrls && currentBrand && project && (
          <div
            role="status"
            className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-13 text-amber-900"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden />
            <div className="min-w-0">
              <p className="font-medium">Links already shared will stop working.</p>
              <p className="mt-0.5">
                The tracking URLs of this project&apos;s {formatCount(links, "links")} start with{" "}
                <span className="font-mono break-all">
                  {host}/{currentBrand.slug}/{project.slug}/
                </span>
                . They lead nowhere once the project leaves {currentBrand.name}. Clicks already counted are kept.
              </p>
            </div>
          </div>
        )}
      </form>
    </Dialog>
  );
}
