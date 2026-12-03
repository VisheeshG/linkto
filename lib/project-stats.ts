import { supabase } from "@/lib/supabase";
import {
  countClicksPerLink,
  fetchAllClicksForLinkIds,
  fetchLinkRefsForProjectIds,
} from "@/lib/supabase-pagination";

export type ProjectStats = {
  linkCount: number;
  clickCount: number;
};

const emptyStats = (): ProjectStats => ({ linkCount: 0, clickCount: 0 });

export { fetchAllClicksForLinkIds };

type StatsOptions = {
  /** Count only clicks classified as human ("Hide bot clicks"). */
  humanOnly?: boolean;
};

export async function fetchStatsForProjectIds(
  projectIds: string[],
  options?: StatsOptions
): Promise<ProjectStats> {
  const byProject = await fetchStatsMapForProjectIds(projectIds, options);
  const total = emptyStats();
  for (const stats of Object.values(byProject)) {
    total.linkCount += stats.linkCount;
    total.clickCount += stats.clickCount;
  }
  return total;
}

/**
 * Link and click counts per project. Only link ids are loaded, and clicks are
 * counted by the database: one grouped call per 500 links (countClicksPerLink,
 * which falls back to one count per link on a database without the function).
 */
export async function fetchStatsMapForProjectIds(
  projectIds: string[],
  options?: StatsOptions
): Promise<Record<string, ProjectStats>> {
  const result: Record<string, ProjectStats> = {};
  for (const id of projectIds) {
    result[id] = emptyStats();
  }
  if (projectIds.length === 0) return result;

  const links = await fetchLinkRefsForProjectIds(supabase, Object.keys(result));
  if (!links.length) return result;

  const clicksByLink = await countClicksPerLink(
    supabase,
    links.map((link) => link.id),
    options
  );
  for (const link of links) {
    const stats = result[link.project_id];
    if (!stats) continue;
    stats.linkCount += 1;
    stats.clickCount += clicksByLink[link.id] ?? 0;
  }

  return result;
}
