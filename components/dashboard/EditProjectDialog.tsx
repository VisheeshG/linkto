"use client";

import toast from "react-hot-toast";
import type { Project } from "@/lib/supabase";
import { EditDetailsDialog } from "@/components/project/EditDetailsDialog";
import { useWorkspace } from "@/hooks/useWorkspace";

/** Rename or re-describe a project from a list, without opening it. */
export function EditProjectDialog({
  project,
  open,
  onClose,
}: {
  project: Project | null;
  open: boolean;
  onClose: () => void;
}) {
  const { updateProject } = useWorkspace();
  return (
    <EditDetailsDialog
      open={open && project !== null}
      onClose={onClose}
      title="Edit project"
      nameLabel="Project name"
      initial={{ name: project?.name ?? "", description: project?.description ?? "" }}
      onSave={async (values) => {
        if (!project) return false;
        const result = await updateProject(project.id, values);
        if (!result.ok) return result;
        toast.success("Project saved");
        return true;
      }}
    />
  );
}
