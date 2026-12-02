"use client";

import toast from "react-hot-toast";
import type { Brand } from "@/lib/supabase";
import { RESERVED_SLUGS } from "@/lib/slug-utils";
import { siteConfig } from "@/lib/site-config";
import { EditDetailsDialog } from "@/components/project/EditDetailsDialog";
import { slugProblem, useWorkspace } from "@/hooks/useWorkspace";
import { UrlPreview } from "./UrlPreview";

const host = siteConfig.url.replace(/^https?:\/\//, "");

/**
 * Edit a brand's name, its name in URLs and its description. Changing the
 * name in URLs breaks links that were already shared, so the dialog says so
 * and asks for a tick before saving.
 */
export function EditBrandDialog({
  brand,
  open,
  onClose,
}: {
  /** The brand being edited; may stay set while the dialog closes. */
  brand: Brand | null;
  open: boolean;
  onClose: () => void;
}) {
  const { updateBrand, summary } = useWorkspace();
  const links = brand ? summary.byBrand[brand.id]?.links ?? 0 : 0;

  return (
    <EditDetailsDialog
      open={open && brand !== null}
      onClose={onClose}
      title="Edit brand"
      nameLabel="Brand name"
      initial={{ name: brand?.name ?? "", description: brand?.description ?? "", slug: brand?.slug ?? "" }}
      slug={{
        label: "Name in URLs",
        prefix: `${host}/`,
        validate: (value) => slugProblem(value, { reserved: RESERVED_SLUGS }),
        preview: (value) => <UrlPreview brandSlug={value || "brand"} />,
        confirmChange: {
          warning: (
            <>
              <p className="font-medium">Links already shared will stop working.</p>
              <p className="mt-0.5">
                Every tracking URL that starts with{" "}
                <span className="font-mono">
                  {host}/{brand?.slug}/
                </span>{" "}
                {links > 0 ? "(creators may have posted them) " : ""}
                will lead nowhere after this change. Clicks already counted are kept.
              </p>
            </>
          ),
          checkbox: "I understand, change the name in URLs",
        },
      }}
      onSave={async (values) => {
        if (!brand) return false;
        const result = await updateBrand(brand.id, {
          name: values.name,
          slug: values.slug ?? brand.slug,
          description: values.description,
        });
        if (!result.ok) return result;
        toast.success("Brand saved");
        return true;
      }}
    />
  );
}
