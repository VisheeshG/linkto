"use client";

// The signed-in account's brands, projects, links and click totals, cached
// with SWR so the dashboard and brand pages share one copy: going dashboard →
// brand → dashboard renders from memory, and creating, renaming, moving or
// deleting something updates that copy instead of loading everything again.

import { useCallback, useMemo } from "react";
import useSWR, { useSWRConfig, type SWRConfiguration } from "swr";
import { useAuth } from "@/contexts/AuthContext";
import { supabase, type Brand, type Project } from "@/lib/supabase";
import { loadLinkStats, type LinkStatsResult } from "@/lib/click-report";
import { fetchAllPages } from "@/lib/supabase-pagination";
import {
  generateUniqueBrandSlug,
  isBrandSlugUniqueForUser,
  isProjectSlugUnique,
} from "@/lib/generators";
import { isValidSlug } from "@/lib/slug-utils";
import {
  WORKSPACE_LINK_COLUMNS,
  WORKSPACE_TREND_DAYS,
  escapeLike,
  nameTaken,
  summarizeWorkspace,
  type WorkspaceLink,
  type WorkspaceSummary,
} from "@/components/dashboard/workspace-data";

export * from "@/components/dashboard/workspace-data";

/** SWR keys, for screens that change this data without using the hook's helpers. */
export const workspaceKeys = {
  brands: (userId: string) => ["workspace", userId, "brands"] as const,
  projects: (userId: string) => ["workspace", userId, "projects"] as const,
  links: (userId: string) => ["workspace", userId, "links"] as const,
  stats: (userId: string, linksKey: string) => ["workspace", userId, "link-stats", linksKey] as const,
};

/** What a create or edit helper answers: the saved row, or which field is wrong and why. */
export type MutationResult<T = undefined> =
  | { ok: true; value: T }
  | { ok: false; field?: "name" | "slug"; message: string };

export type BrandInput = { name: string; slug: string; description?: string | null };
export type ProjectInput = {
  name: string;
  slug: string;
  description?: string | null;
  brandId?: string | null;
};

type StatsData = LinkStatsResult & { loadedAt: number };

const SLUG_RULE = "Use 2–48 lowercase letters, numbers and single hyphens.";

const SHARED: SWRConfiguration = {
  keepPreviousData: true,
  revalidateOnFocus: true,
  focusThrottleInterval: 60_000,
};

function message(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message) return error.message;
  if (error && typeof error === "object" && "message" in error) {
    const text = (error as { message?: unknown }).message;
    if (typeof text === "string" && text) return text;
  }
  return fallback;
}

const isUniqueViolation = (error: unknown): error is { code: string; message: string; details?: string } =>
  Boolean(error && typeof error === "object" && (error as { code?: unknown }).code === "23505");

/** A short, stable stand-in for a long list of ids in a cache key. */
function fingerprint(ids: readonly string[]): string {
  let hash = 0x811c9dc5;
  for (const id of ids) {
    for (let i = 0; i < id.length; i += 1) {
      hash ^= id.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193);
    }
    hash ^= 0x2c;
    hash = Math.imul(hash, 0x01000193);
  }
  return `${ids.length}:${(hash >>> 0).toString(36)}`;
}

async function fetchBrands(userId: string): Promise<Brand[]> {
  const { data, error } = await supabase
    .from("brands")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

async function fetchProjects(userId: string): Promise<Project[]> {
  const { data, error } = await supabase
    .from("projects")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map((project) => ({ ...project, brand_id: project.brand_id ?? null }));
}

/** Row level security limits this to the account's own links. */
async function fetchLinks(): Promise<WorkspaceLink[]> {
  return fetchAllPages<WorkspaceLink>(async (from, to) =>
    supabase
      .from("links")
      .select(WORKSPACE_LINK_COLUMNS)
      .order("created_at", { ascending: false })
      .order("id", { ascending: true })
      .range(from, to)
  );
}

/** Just the columns the workspace keeps, so a full link row does not bloat the cache. */
type LinkLike = Omit<WorkspaceLink, "expires_at"> & { expires_at?: string | null };

function pickWorkspaceLink(link: LinkLike): WorkspaceLink {
  const { id, project_id, link_title, platform, short_code, created_at, updated_at, expires_at } = link;
  return { id, project_id, link_title, platform, short_code, created_at, updated_at, expires_at: expires_at ?? null };
}

async function accessToken(): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

/**
 * Cache helpers without loading anything: for a screen that creates or
 * deletes links (or edits a project) and wants the dashboard to be right the
 * next time it is opened.
 */
export function useWorkspaceCache() {
  const { user } = useAuth();
  const { mutate } = useSWRConfig();
  const userId = user?.id ?? null;

  /** Reload links (and so their click totals) the next time they are shown. */
  const invalidateLinks = useCallback(async () => {
    if (userId) await mutate(workspaceKeys.links(userId));
  }, [mutate, userId]);

  /**
   * Put a created or edited link into the account's cached links, without
   * reloading them. A cache that was never loaded is left alone (it loads in
   * full when the dashboard first needs it).
   */
  const upsertLink = useCallback(
    async (link: LinkLike) => {
      if (!userId) return;
      const row = pickWorkspaceLink(link);
      await mutate<WorkspaceLink[]>(
        workspaceKeys.links(userId),
        (current) => {
          if (!current) return current;
          const at = current.findIndex((item) => item.id === row.id);
          if (at === -1) return [row, ...current];
          const next = current.slice();
          next[at] = row;
          return next;
        },
        { revalidate: false }
      );
    },
    [mutate, userId]
  );

  /** Take a deleted link out of the account's cached links. */
  const removeLink = useCallback(
    async (id: string) => {
      if (!userId) return;
      await mutate<WorkspaceLink[]>(
        workspaceKeys.links(userId),
        (current) => current?.filter((item) => item.id !== id),
        { revalidate: false }
      );
    },
    [mutate, userId]
  );

  /** Reload brands and projects. */
  const invalidateStructure = useCallback(async () => {
    if (!userId) return;
    await Promise.all([mutate(workspaceKeys.brands(userId)), mutate(workspaceKeys.projects(userId))]);
  }, [mutate, userId]);

  /** Put an edited project into the cache (after saving it elsewhere). */
  const putProject = useCallback(
    async (project: Project) => {
      if (!userId) return;
      await mutate<Project[]>(
        workspaceKeys.projects(userId),
        (current) => current?.map((item) => (item.id === project.id ? { ...item, ...project } : item)),
        { revalidate: false }
      );
    },
    [mutate, userId]
  );

  return { invalidateLinks, upsertLink, removeLink, invalidateStructure, putProject };
}

export function useWorkspace() {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const { mutate } = useSWRConfig();

  const brandsQuery = useSWR(userId ? workspaceKeys.brands(userId) : null, () => fetchBrands(userId!), SHARED);
  const projectsQuery = useSWR(
    userId ? workspaceKeys.projects(userId) : null,
    () => fetchProjects(userId!),
    SHARED
  );
  const linksQuery = useSWR(userId ? workspaceKeys.links(userId) : null, fetchLinks, SHARED);

  const brands = brandsQuery.data;
  const projects = projectsQuery.data;

  // Only links of projects we know: a link that outlived its project (or one
  // another policy lets us read) must not reach the totals.
  const links = useMemo(() => {
    if (!linksQuery.data || !projects) return undefined;
    const known = new Set(projects.map((project) => project.id));
    return linksQuery.data.filter((link) => known.has(link.project_id));
  }, [linksQuery.data, projects]);

  const linkIds = useMemo(() => (links ? links.map((link) => link.id).sort() : null), [links]);
  const linksKey = useMemo(() => (linkIds ? fingerprint(linkIds) : null), [linkIds]);

  const statsQuery = useSWR<StatsData>(
    userId && linkIds && linksKey ? workspaceKeys.stats(userId, linksKey) : null,
    async () => ({
      ...(await loadLinkStats(supabase, linkIds!, { trendDays: WORKSPACE_TREND_DAYS })),
      loadedAt: Date.now(),
    }),
    // Totals include today: refresh on focus and while open, at most once a minute.
    { ...SHARED, dedupingInterval: 60_000, refreshInterval: 60_000 }
  );

  const summary: WorkspaceSummary = useMemo(
    () =>
      summarizeWorkspace({
        brands: brands ?? [],
        projects: projects ?? [],
        links: links ?? [],
        stats: statsQuery.data ?? null,
      }),
    [brands, projects, links, statsQuery.data]
  );

  const refresh = useCallback(async () => {
    await Promise.all([
      brandsQuery.mutate(),
      projectsQuery.mutate(),
      linksQuery.mutate(),
      statsQuery.mutate(),
    ]);
  }, [brandsQuery, projectsQuery, linksQuery, statsQuery]);

  /* ---------------- brands ---------------- */

  const createBrand = useCallback(
    async (input: BrandInput & { autoSlug?: boolean }): Promise<MutationResult<Brand>> => {
      if (!userId) return { ok: false, message: "Sign in again to create a brand." };
      const name = input.name.trim();
      if (!name) return { ok: false, field: "name", message: "Enter the brand's name." };
      if (nameTaken(brands ?? [], name)) {
        return { ok: false, field: "name", message: `You already have a brand called “${name}”.` };
      }
      let slug = input.slug.trim().toLowerCase();
      if (!isValidSlug(slug)) return { ok: false, field: "slug", message: SLUG_RULE };
      try {
        if (!(await isBrandSlugUniqueForUser(slug, userId, supabase))) {
          if (!input.autoSlug) {
            return {
              ok: false,
              field: "slug",
              message: `Another of your brands already uses “${slug}”. Choose a different one.`,
            };
          }
          slug = await generateUniqueBrandSlug(name, userId, supabase);
        }
        const { data, error } = await supabase
          .from("brands")
          .insert({ user_id: userId, name, slug, description: input.description?.trim() || null })
          .select()
          .single();
        if (error) {
          if (isUniqueViolation(error)) {
            const onSlug = /slug/i.test(`${error.message} ${error.details ?? ""}`);
            return onSlug
              ? { ok: false, field: "slug", message: `Another of your brands already uses “${slug}”.` }
              : { ok: false, field: "name", message: `You already have a brand called “${name}”.` };
          }
          throw error;
        }
        await mutate<Brand[]>(workspaceKeys.brands(userId), (current) => [data, ...(current ?? [])], {
          revalidate: false,
        });
        return { ok: true, value: data };
      } catch (error) {
        return { ok: false, message: message(error, "The brand could not be created. Try again.") };
      }
    },
    [brands, mutate, userId]
  );

  const updateBrand = useCallback(
    async (brandId: string, input: BrandInput): Promise<MutationResult<Brand>> => {
      if (!userId) return { ok: false, message: "Sign in again to edit this brand." };
      const current = brands?.find((brand) => brand.id === brandId);
      const name = input.name.trim();
      if (!name) return { ok: false, field: "name", message: "Enter the brand's name." };
      if (nameTaken(brands ?? [], name, brandId)) {
        return { ok: false, field: "name", message: `You already have a brand called “${name}”.` };
      }
      const slug = input.slug.trim().toLowerCase();
      if (!isValidSlug(slug)) return { ok: false, field: "slug", message: SLUG_RULE };
      try {
        if (slug !== current?.slug && !(await isBrandSlugUniqueForUser(slug, userId, supabase, brandId))) {
          return {
            ok: false,
            field: "slug",
            message: `Another of your brands already uses “${slug}”. Choose a different one.`,
          };
        }
        const { data, error } = await supabase
          .from("brands")
          .update({ name, slug, description: input.description?.trim() || null })
          .eq("id", brandId)
          .select()
          .single();
        if (error) {
          if (isUniqueViolation(error)) {
            const onSlug = /slug/i.test(`${error.message} ${error.details ?? ""}`);
            return onSlug
              ? { ok: false, field: "slug", message: `Another of your brands already uses “${slug}”.` }
              : { ok: false, field: "name", message: `You already have a brand called “${name}”.` };
          }
          throw error;
        }
        await mutate<Brand[]>(
          workspaceKeys.brands(userId),
          (list) => list?.map((brand) => (brand.id === brandId ? data : brand)),
          { revalidate: false }
        );
        return { ok: true, value: data };
      } catch (error) {
        return { ok: false, message: message(error, "The brand could not be saved. Try again.") };
      }
    },
    [brands, mutate, userId]
  );

  /** Its projects are kept and lose their brand. Shown at once; put back if the delete fails. */
  const deleteBrand = useCallback(
    async (brandId: string): Promise<MutationResult> => {
      if (!userId) return { ok: false, message: "Sign in again to delete this brand." };
      let previousBrands: Brand[] | undefined;
      let previousProjects: Project[] | undefined;
      await mutate<Brand[]>(
        workspaceKeys.brands(userId),
        (current) => {
          previousBrands = current;
          return current?.filter((brand) => brand.id !== brandId);
        },
        { revalidate: false }
      );
      await mutate<Project[]>(
        workspaceKeys.projects(userId),
        (current) => {
          previousProjects = current;
          return current?.map((project) =>
            project.brand_id === brandId ? { ...project, brand_id: null } : project
          );
        },
        { revalidate: false }
      );
      try {
        const { error } = await supabase.from("brands").delete().eq("id", brandId);
        if (error) throw error;
        return { ok: true, value: undefined };
      } catch (error) {
        await mutate(workspaceKeys.brands(userId), previousBrands, { revalidate: false });
        await mutate(workspaceKeys.projects(userId), previousProjects, { revalidate: false });
        return { ok: false, message: message(error, "The brand could not be deleted. Try again.") };
      }
    },
    [mutate, userId]
  );

  /* ---------------- projects ---------------- */

  const projectNameTaken = useCallback(
    async (name: string, exceptId?: string): Promise<boolean> => {
      if (nameTaken(projects ?? [], name, exceptId)) return true;
      // The cache can be behind another tab: ask the database as well.
      let query = supabase.from("projects").select("id").eq("user_id", userId!).ilike("name", escapeLike(name));
      if (exceptId) query = query.neq("id", exceptId);
      const { data, error } = await query.limit(1);
      if (error) throw error;
      return (data?.length ?? 0) > 0;
    },
    [projects, userId]
  );

  const createProject = useCallback(
    async (input: ProjectInput): Promise<MutationResult<Project>> => {
      if (!userId) return { ok: false, message: "Sign in again to create a project." };
      const name = input.name.trim();
      if (!name) return { ok: false, field: "name", message: "Give the project a name." };
      const slug = input.slug.trim().toLowerCase();
      if (!slug) return { ok: false, field: "slug", message: "Choose a slug." };
      const slugTaken: MutationResult<Project> = {
        ok: false,
        field: "slug",
        message: `“${slug}” is already taken. Project slugs are unique across Linkto; try another.`,
      };
      try {
        if (await projectNameTaken(name)) {
          return { ok: false, field: "name", message: `You already have a project called “${name}”.` };
        }
        if (!(await isProjectSlugUnique(slug, supabase))) return slugTaken;
        const { data, error } = await supabase
          .from("projects")
          .insert({
            user_id: userId,
            name,
            description: input.description?.trim() || null,
            slug,
            brand_id: input.brandId ?? null,
          })
          .select()
          .single();
        if (error) {
          if (isUniqueViolation(error)) return slugTaken;
          throw error;
        }
        const project: Project = { ...data, brand_id: data.brand_id ?? null };
        await mutate<Project[]>(workspaceKeys.projects(userId), (current) => [project, ...(current ?? [])], {
          revalidate: false,
        });
        return { ok: true, value: project };
      } catch (error) {
        return { ok: false, message: message(error, "The project could not be created. Try again.") };
      }
    },
    [mutate, projectNameTaken, userId]
  );

  /** Rename or re-describe a project. */
  const updateProject = useCallback(
    async (
      projectId: string,
      input: { name: string; description?: string | null }
    ): Promise<MutationResult<Project>> => {
      if (!userId) return { ok: false, message: "Sign in again to edit this project." };
      const name = input.name.trim();
      if (!name) return { ok: false, field: "name", message: "Give the project a name." };
      try {
        if (await projectNameTaken(name, projectId)) {
          return { ok: false, field: "name", message: `You already have a project called “${name}”.` };
        }
        const { data, error } = await supabase
          .from("projects")
          .update({ name, description: input.description?.trim() || null })
          .eq("id", projectId)
          .select()
          .single();
        if (error) throw error;
        const project: Project = { ...data, brand_id: data.brand_id ?? null };
        await mutate<Project[]>(
          workspaceKeys.projects(userId),
          (list) => list?.map((item) => (item.id === projectId ? project : item)),
          { revalidate: false }
        );
        return { ok: true, value: project };
      } catch (error) {
        return { ok: false, message: message(error, "The project could not be saved. Try again.") };
      }
    },
    [mutate, projectNameTaken, userId]
  );

  /** Shown at once; put back if the move fails. */
  const moveProject = useCallback(
    async (projectId: string, brandId: string | null): Promise<MutationResult> => {
      if (!userId) return { ok: false, message: "Sign in again to move this project." };
      let previous: Project[] | undefined;
      await mutate<Project[]>(
        workspaceKeys.projects(userId),
        (current) => {
          previous = current;
          return current?.map((project) =>
            project.id === projectId ? { ...project, brand_id: brandId } : project
          );
        },
        { revalidate: false }
      );
      try {
        const { error } = await supabase
          .from("projects")
          .update({ brand_id: brandId })
          .eq("id", projectId)
          .select("id")
          .single();
        if (error) throw error;
        return { ok: true, value: undefined };
      } catch (error) {
        await mutate(workspaceKeys.projects(userId), previous, { revalidate: false });
        return { ok: false, message: message(error, "The project could not be moved. Try again.") };
      }
    },
    [mutate, userId]
  );

  /** Deletes the project, its links and their clicks. Shown at once; put back if it fails. */
  const deleteProject = useCallback(
    async (projectId: string): Promise<MutationResult> => {
      if (!userId) return { ok: false, message: "Sign in again to delete this project." };
      let previousProjects: Project[] | undefined;
      let previousLinks: WorkspaceLink[] | undefined;
      await mutate<Project[]>(
        workspaceKeys.projects(userId),
        (current) => {
          previousProjects = current;
          return current?.filter((project) => project.id !== projectId);
        },
        { revalidate: false }
      );
      await mutate<WorkspaceLink[]>(
        workspaceKeys.links(userId),
        (current) => {
          previousLinks = current;
          return current?.filter((link) => link.project_id !== projectId);
        },
        { revalidate: false }
      );
      try {
        const token = await accessToken();
        if (!token) throw new Error("Sign in again to delete this project.");
        const response = await fetch(`/api/projects/${projectId}`, {
          method: "DELETE",
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!response.ok) {
          const body = (await response.json().catch(() => ({}))) as { error?: unknown };
          throw new Error(typeof body.error === "string" ? body.error : "The project could not be deleted.");
        }
        return { ok: true, value: undefined };
      } catch (error) {
        await mutate(workspaceKeys.projects(userId), previousProjects, { revalidate: false });
        await mutate(workspaceKeys.links(userId), previousLinks, { revalidate: false });
        return { ok: false, message: message(error, "The project could not be deleted. Try again.") };
      }
    },
    [mutate, userId]
  );

  const structureError = (!brands && brandsQuery.error) || (!projects && projectsQuery.error) || null;
  const statsError =
    (!linksQuery.data && linksQuery.error) || (!statsQuery.data && statsQuery.error) || null;

  return {
    userId,
    brands: brands ?? [],
    projects: projects ?? [],
    links: links ?? [],
    summary,
    /** Brands and projects have not arrived yet (first visit only). */
    isLoading: Boolean(userId) && (!brands || !projects) && !structureError,
    /** Link counts and click totals have not arrived yet (first visit only). */
    statsLoading: Boolean(userId) && (!links || !statsQuery.data) && !statsError && !structureError,
    /** Brands or projects could not be loaded and nothing is cached. */
    error: structureError ? message(structureError, "Your brands and projects could not be loaded.") : null,
    /** Links or their click totals could not be loaded and nothing is cached. */
    statsError: statsError ? message(statsError, "Click totals could not be loaded.") : null,
    /** When the click totals on screen were loaded (ms since epoch). */
    updatedAt: statsQuery.data?.loadedAt ?? null,
    isRefreshing:
      brandsQuery.isValidating || projectsQuery.isValidating || linksQuery.isValidating || statsQuery.isValidating,
    refresh,
    createBrand,
    updateBrand,
    deleteBrand,
    createProject,
    updateProject,
    moveProject,
    deleteProject,
  };
}

export type Workspace = ReturnType<typeof useWorkspace>;
