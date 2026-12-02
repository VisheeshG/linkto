// Pure helpers for the analytics filter row: which dimensions exist, how a
// value is worded for a reader, how picking one changes the others, and which
// values a report offers to pick from.

import { REPORT_FILTER_KEYS, type ClickReport, type ReportFilters } from "@/lib/click-report";

export type FilterKey = (typeof REPORT_FILTER_KEYS)[number];

export type FilterDimension = {
  key: FilterKey;
  /** Singular name on the button and the chip: "Country". */
  label: string;
  /** Explains a word a reader may not know. */
  hint?: string;
};

/** In the order the filter panel lists them. */
export const FILTER_DIMENSIONS: FilterDimension[] = [
  { key: "country", label: "Country" },
  { key: "state", label: "State" },
  { key: "city", label: "City" },
  { key: "device", label: "Device" },
  { key: "browser", label: "Browser" },
  { key: "creator", label: "Creator" },
  { key: "submission", label: "Post", hint: "A creator's 1st, 2nd, 3rd post for this link" },
];

export const NO_CREATOR_LABEL = "No creator in URL";

/** The filters that are set, in panel order. "" is a value (it means "missing"). */
export function activeFilterEntries(filters: ReportFilters | undefined): [FilterKey, string][] {
  const entries: [FilterKey, string][] = [];
  for (const { key } of FILTER_DIMENSIONS) {
    const value = filters?.[key];
    if (typeof value === "string") entries.push([key, value]);
  }
  return entries;
}

export function hasActiveFilters(filters: ReportFilters | undefined): boolean {
  return activeFilterEntries(filters).length > 0;
}

/** Order-independent text for cache keys: the same filters always give the same key. */
export function filtersKey(filters: ReportFilters | undefined): string {
  return JSON.stringify(
    REPORT_FILTER_KEYS.filter((key) => typeof filters?.[key] === "string").map((key) => [key, filters?.[key]])
  );
}

function ordinal(n: number): string {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  const suffix = ["th", "st", "nd", "rd"][n % 10] ?? "th";
  return `${n}${suffix}`;
}

/** "sub2" → "2nd post"; anything else is shown as it is. */
export function postLabel(submission: string | null | undefined): string {
  const value = (submission ?? "").trim();
  if (!value) return "No post number";
  const match = /^(?:sub)?(\d{1,4})$/i.exec(value);
  if (!match) return value;
  const n = Number(match[1]);
  return n > 0 ? `${ordinal(n)} post` : value;
}

/** "mobile" → "Mobile". */
export function capitalize(value: string): string {
  return value ? value.charAt(0).toUpperCase() + value.slice(1) : value;
}

/** A filter value in the reader's words. */
export function filterValueLabel(key: FilterKey, value: string): string {
  if (key === "creator") return value === "" ? NO_CREATOR_LABEL : value;
  if (key === "submission") return postLabel(value);
  if (value === "") return "Unknown";
  if (key === "device") return capitalize(value);
  return value;
}

/**
 * Sets (or with `undefined` removes) one filter. A place is only meaningful
 * inside its parent, so changing the country drops the state and the city,
 * and changing the state drops the city.
 */
export function withFilter(
  filters: ReportFilters,
  key: FilterKey,
  value: string | undefined
): ReportFilters {
  const next: ReportFilters = { ...filters };
  if (value === undefined) delete next[key];
  else next[key] = value;
  if (key === "country" && filters.country !== value) {
    delete next.state;
    delete next.city;
  }
  if (key === "state" && filters.state !== value) delete next.city;
  return next;
}

/** Picks a value, or clears it when it is the one already picked. */
export function toggleFilter(filters: ReportFilters, key: FilterKey, value: string): ReportFilters {
  return withFilter(filters, key, filters[key] === value ? undefined : value);
}

/** Replaces the three place filters at once (what the map and the place lists hand back). */
export function withPlace(
  filters: ReportFilters,
  place: { country?: string; state?: string; city?: string }
): ReportFilters {
  const next: ReportFilters = { ...filters };
  delete next.country;
  delete next.state;
  delete next.city;
  if (place.country) next.country = place.country;
  if (place.state) next.state = place.state;
  if (place.city) next.city = place.city;
  return next;
}

export type FilterOption = {
  value: string;
  label: string;
  /** Where a place is: the state and country of a city. */
  sublabel?: string;
  clicks: number;
};

type OptionSource = Pick<
  ClickReport,
  "countries" | "states" | "cities" | "devices" | "browsers" | "creators" | "submissions"
>;

function merge(rows: { value: string; sublabel?: string; clicks: number }[], key: FilterKey): FilterOption[] {
  const byValue = new Map<string, FilterOption>();
  for (const row of rows) {
    const existing = byValue.get(row.value);
    if (existing) {
      existing.clicks += row.clicks;
      // The same name in two places: the parent no longer tells them apart.
      if (existing.sublabel !== row.sublabel) existing.sublabel = undefined;
    } else {
      byValue.set(row.value, {
        value: row.value,
        label: filterValueLabel(key, row.value),
        sublabel: row.sublabel,
        clicks: row.clicks,
      });
    }
  }
  return [...byValue.values()].sort((a, b) => b.clicks - a.clicks || a.label.localeCompare(b.label));
}

/**
 * The values one dimension can be filtered by, most clicks first, taken from
 * a report that has no filters applied. States and cities are narrowed to the
 * country / state already picked, so a combination that matches nothing
 * cannot be chosen. Values without a name are left out, except "no creator".
 */
export function filterOptions(
  report: OptionSource | null | undefined,
  key: FilterKey,
  filters: ReportFilters = {}
): FilterOption[] {
  if (!report) return [];
  const named = (value: string) => value.trim() !== "";
  switch (key) {
    case "country":
      return merge(
        report.countries.filter((row) => named(row.label)).map((row) => ({ value: row.label, clicks: row.clicks })),
        key
      );
    case "state":
      return merge(
        report.states
          .filter((row) => named(row.state) && (filters.country === undefined || row.country === filters.country))
          .map((row) => ({ value: row.state, sublabel: row.country || undefined, clicks: row.clicks })),
        key
      );
    case "city":
      return merge(
        report.cities
          .filter(
            (row) =>
              named(row.city) &&
              (filters.country === undefined || row.country === filters.country) &&
              (filters.state === undefined || row.state === filters.state)
          )
          .map((row) => ({
            value: row.city,
            sublabel: [row.state, row.country].filter(Boolean).join(", ") || undefined,
            clicks: row.clicks,
          })),
        key
      );
    case "device":
      return merge(
        report.devices.filter((row) => named(row.label)).map((row) => ({ value: row.label, clicks: row.clicks })),
        key
      );
    case "browser":
      return merge(
        report.browsers.filter((row) => named(row.label)).map((row) => ({ value: row.label, clicks: row.clicks })),
        key
      );
    case "creator":
      return merge(
        report.creators.map((row) => ({ value: row.creator, clicks: row.clicks })),
        key
      );
    case "submission":
      return merge(
        report.submissions.filter((row) => named(row.label)).map((row) => ({ value: row.label, clicks: row.clicks })),
        key
      ).sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
  }
}

export type FilterChip = { key: string; label: string; value: string; full: string; remove: (filters: ReportFilters) => ReportFilters };

/**
 * One chip per filter, except places: a city or state is only exact together
 * with its parents, so the three place filters show as one chip for the most
 * specific level, and removing it removes the place.
 */
export function filterChips(filters: ReportFilters): FilterChip[] {
  const chips: FilterChip[] = [];
  const placeLevel = filters.city !== undefined ? "city" : filters.state !== undefined ? "state" : filters.country !== undefined ? "country" : null;
  for (const [key, value] of activeFilterEntries(filters)) {
    if (key === "country" || key === "state" || key === "city") {
      if (key !== placeLevel) continue;
      const parents = [key === "city" ? filters.state : undefined, key !== "country" ? filters.country : undefined].filter(
        (part): part is string => !!part
      );
      chips.push({
        key: "place",
        label: FILTER_DIMENSIONS.find((d) => d.key === key)?.label ?? key,
        value: filterValueLabel(key, value),
        full: [filterValueLabel(key, value), ...parents].join(", "),
        remove: (current) => withPlace(current, {}),
      });
      continue;
    }
    const label = FILTER_DIMENSIONS.find((d) => d.key === key)?.label ?? key;
    chips.push({
      key,
      label,
      value: filterValueLabel(key, value),
      full: filterValueLabel(key, value),
      remove: (current) => withFilter(current, key, undefined),
    });
  }
  return chips;
}
