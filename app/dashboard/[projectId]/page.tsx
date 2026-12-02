"use client";

import { useCallback, useEffect } from "react";
import { useRouter, useParams } from "next/navigation";
import useSWR, { unstable_serialize, useSWRConfig } from "swr";
import { useAuth } from "@/contexts/AuthContext";
import { supabase, type Project } from "@/lib/supabase";
import { ProjectDetails } from "@/components/ProjectDetails";
import { AppPage, PageNotFound, PageSkeleton } from "@/components/app/AppPage";
import { ErrorState } from "@/components/ui";
import { workspaceKeys } from "@/hooks/useWorkspace";
import { projectKeys } from "@/components/project/project-data";

class ProjectNotFound extends Error {}

async function fetchProject(userId: string, projectId: string): Promise<Project> {
  const { data, error } = await supabase
    .from("projects")
    .select("*")
    .eq("id", projectId)
    .eq("user_id", userId)
    .maybeSingle();
  // An id that is not a uuid is "not found", not a failure.
  if (error && error.code !== "22P02") throw error;
  if (!data) throw new ProjectNotFound("Project not found");
  return { ...data, brand_id: data.brand_id ?? null };
}

export default function ProjectPage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const params = useParams();
  const projectId = params.projectId as string;
  const { cache } = useSWRConfig();
  const userId = user?.id ?? null;

  useEffect(() => {
    if (!loading && !user && projectId) {
      // Projects are private to their owner; anonymous visitors log in first.
      router.replace("/login");
    }
  }, [loading, user, router, projectId]);

  // Coming from the dashboard, the project is already in the workspace cache: show it at once.
  const cached = userId
    ? (cache.get(unstable_serialize(workspaceKeys.projects(userId)))?.data as Project[] | undefined)?.find(
        (item) => item.id === projectId
      )
    : undefined;

  const query = useSWR(
    userId && projectId ? projectKeys.project(userId, projectId) : null,
    () => fetchProject(userId!, projectId),
    {
      fallbackData: cached,
      revalidateOnFocus: true,
      focusThrottleInterval: 60_000,
      shouldRetryOnError: (error) => !(error instanceof ProjectNotFound),
    }
  );

  const onProjectUpdated = useCallback(
    (project: Project) => void query.mutate(project, { revalidate: false }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [query.mutate]
  );

  if (loading || (userId && !query.data && !query.error)) {
    return <PageSkeleton label="Loading project" />;
  }
  if (!user) return null;

  if (!query.data) {
    if (query.error instanceof ProjectNotFound) {
      return (
        <PageNotFound
          title="Project not found"
          description="It may have been deleted, or it belongs to a different account."
          crumbs={[{ label: "Dashboard", href: "/dashboard" }]}
        />
      );
    }
    return (
      <AppPage crumbs={[{ label: "Dashboard", href: "/dashboard" }]}>
        <ErrorState
          title="Couldn't load this project"
          message={
            (query.error as { message?: string } | undefined)?.message || "Check your connection and try again."
          }
          onRetry={() => void query.mutate()}
        />
      </AppPage>
    );
  }

  return <ProjectDetails project={query.data} onProjectUpdated={onProjectUpdated} />;
}
