// Turns ClickReport lists into BarList rows, with keys that carry what a
// row filters by (a city keeps its state and country).

import type { ReactNode } from "react";
import type { BarListItem } from "@/components/charts";
import type { ClickReport, CountRow, ReportFilters } from "@/lib/click-report";
import { groupReferrers } from "@/lib/referrer-sources";

const SEPARATOR = "\u001f";

/** Key of a place row: "country␟state␟city" (empty parts for the coarser levels). */
export function placeKey(country: string, state = "", city = ""): string {
  return [country, state, city].join(SEPARATOR);
}

export function parsePlaceKey(key: string): { country?: string; state?: string; city?: string } {
  const [country = "", state = "", city = ""] = key.split(SEPARATOR);
  const place: { country?: string; state?: string; city?: string } = {};
  if (country) place.country = country;
  if (state) place.state = state;
  if (city) place.city = city;
  return place;
}

/** The selected row key for each place list, from the filters in force. */
export function selectedPlaceKeys(filters: ReportFilters): Record<string, string | undefined> {
  return {
    countries: filters.country !== undefined && !filters.state && !filters.city ? placeKey(filters.country) : undefined,
    states:
      filters.state !== undefined && !filters.city ? placeKey(filters.country ?? "", filters.state) : undefined,
    cities: filters.city !== undefined ? placeKey(filters.country ?? "", filters.state ?? "", filters.city) : undefined,
  };
}

const named = (value: string) => value.trim() !== "";

/** "Maharashtra, India", or just the state, or nothing when even that is long. */
function shortPlace(state: string, country: string): string | undefined {
  const full = [state, country].filter(Boolean).join(", ");
  if (full.length <= 24) return full || undefined;
  return state && state.length <= 18 ? state : undefined;
}

export function countryItems(rows: CountRow[]): BarListItem[] {
  return rows.filter((row) => named(row.label)).map((row) => ({ key: placeKey(row.label), label: row.label, value: row.clicks }));
}

export function stateItems(rows: ClickReport["states"]): BarListItem[] {
  return rows
    .filter((row) => named(row.state))
    .map((row) => ({
      key: placeKey(row.country, row.state),
      label: row.state,
      sublabel: row.country || undefined,
      value: row.clicks,
    }));
}

export function cityItems(rows: ClickReport["cities"]): BarListItem[] {
  return rows
    .filter((row) => named(row.city))
    .map((row) => ({
      key: placeKey(row.country, row.state, row.city),
      label: row.city,
      // BarList never shortens the second text, so a long one would squeeze
      // the city itself away: then the place shows only in the row's title.
      sublabel: shortPlace(row.state, row.country),
      value: row.clicks,
    }));
}

/** A plain count list; blank labels become `blankLabel` (BarList shows "Unknown" otherwise). */
export function countItems(
  rows: CountRow[],
  format: (value: string) => string = (value) => value,
  blankLabel?: string,
  leading?: (value: string) => ReactNode
): BarListItem[] {
  return rows.map((row) => ({
    key: row.label,
    label: named(row.label) ? format(row.label) : (blankLabel ?? ""),
    value: row.clicks,
    leading: leading?.(row.label),
  }));
}

/**
 * "Sent from" rows: referrer hosts merged into the source people know
 * (Instagram, YouTube …), with clicks that named no page as "Direct or app".
 */
export function referrerItems(rows: CountRow[]): BarListItem[] {
  return countItems(groupReferrers(rows), (value) => value, "Direct or app");
}
