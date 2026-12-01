"use client";

import { useMemo, useState, type ReactNode } from "react";
import { MapPin } from "lucide-react";
import { Card, CardHeader, EmptyState, LoadingBlock, SegmentedControl, Skeleton, cn } from "@/components/ui";
import { sanitizeValue } from "@/lib/chart-scale";
import { formatCount, formatShare } from "@/lib/format";
import { BarList, type BarListItem } from "./BarList";
import { WorldMap } from "./WorldMap";

/** A location the page is, or should be, filtered by. Empty means no filter. */
export type GeoFilter = { country?: string; state?: string; city?: string };

export type GeoLevel = "countries" | "states" | "cities";

export type GeoBreakdownProps = {
  /** `ClickReport.countries`. */
  countries: { label: string; clicks: number }[];
  /** `ClickReport.states`. */
  states: { state: string; country: string; clicks: number }[];
  /** `ClickReport.cities`. */
  cities: { city: string; state: string; country: string; clicks: number }[];
  /**
   * What the shares are a share of: all clicks in the report. Defaults to the
   * clicks with a known country plus `unknown`.
   */
  total?: number;
  /**
   * Clicks whose location is not known (for a `ClickReport`: `totals.clicks`
   * minus the sum of `countries`); mentioned in a note under the card. Rows of
   * `countries` with a blank label are counted here too, not listed.
   */
  unknown?: number;
  /** First load: skeletons. */
  loading?: boolean;
  /** New data is on its way: the content stays, dimmed. */
  refreshing?: boolean;
  /**
   * Makes map countries and list rows buttons. Receives the whole location
   * filter to apply: a state comes with its country, a city with both.
   * Choosing the active country, state or city again steps back one level
   * (city → its state → its country → `{}`).
   */
  onFilter?: (filter: GeoFilter) => void;
  /** The filter currently applied, to mark it on the map and in the list. */
  active?: GeoFilter;
  title?: string;
  description?: ReactNode;
  /** Plural noun for the values, lower case. Default "clicks". */
  valueLabel?: string;
  /** Controlled list level. Leave out to let the card keep its own state. */
  level?: GeoLevel;
  onLevelChange?: (level: GeoLevel) => void;
  className?: string;
};

const LEVELS: { id: GeoLevel; label: string }[] = [
  { id: "countries", label: "Countries" },
  { id: "states", label: "States" },
  { id: "cities", label: "Cities" },
];
const LIMIT = 8;
const SKELETON_WIDTHS = [82, 64, 51, 40, 31, 24, 18, 13];
const SEPARATOR = "\u001f";

/**
 * BarList puts a row's secondary text on the label's line. In a narrow column
 * (a phone, or the 40% column at 1024px) "Maharashtra, India" leaves no room
 * for the city, so there it moves to a line of its own. These selectors reach
 * into BarList's row markup; if that changes they stop matching and the row
 * falls back to BarList's one-line layout. Replace with a BarList option when
 * it has one.
 */
const STACK_SECONDARY = [
  "@max-md:[&_li_span.flex-1]:flex-col",
  "@max-md:[&_li_span.flex-1]:items-start",
  "@max-md:[&_li_span.flex-1]:gap-0",
  "@max-md:[&_li_span.flex-1]:py-1",
  "@max-md:[&_li_span.flex-1>span]:max-w-full",
  "@max-md:[&_li_span.flex-1>span.shrink-0]:shrink",
  "@max-md:[&_li_span.flex-1>span.shrink-0]:truncate",
].join(" ");

function clean(filter: GeoFilter): GeoFilter {
  const next: GeoFilter = {};
  if (filter.country) next.country = filter.country;
  if (filter.state) next.state = filter.state;
  if (filter.city) next.city = filter.city;
  return next;
}

/**
 * "Where clicks came from": a world map beside a ranked list that switches
 * between countries, states and cities. Choosing a country on the map or a
 * row in the list filters the page (`onFilter`). On a phone the list comes
 * first and the map sits below it.
 */
export function GeoBreakdown({
  countries,
  states,
  cities,
  total,
  unknown = 0,
  loading = false,
  refreshing = false,
  onFilter,
  active,
  title = "Where clicks came from",
  description,
  valueLabel = "clicks",
  level,
  onLevelChange,
  className,
}: GeoBreakdownProps) {
  const [ownLevel, setOwnLevel] = useState<GeoLevel>("countries");
  const current = level ?? ownLevel;

  // A country row without a name is "location unknown", not a place.
  const { named, located, unnamed } = useMemo(() => {
    const named = countries.filter((row) => (row.label ?? "").trim() !== "");
    const sum = (rows: typeof countries) => rows.reduce((total, row) => total + sanitizeValue(row.clicks), 0);
    const located = sum(named);
    return { named, located, unnamed: sum(countries) - located };
  }, [countries]);
  const mapData = useMemo(() => named.map((row) => ({ country: row.label, value: row.clicks })), [named]);
  const missing = sanitizeValue(unknown) + unnamed;
  const whole = total !== undefined && Number.isFinite(total) && total > 0 ? total : located + missing;

  const items = useMemo<Record<GeoLevel, BarListItem[]>>(
    () => ({
      countries: named.map((row) => ({ key: row.label, label: row.label, value: row.clicks })),
      states: states.map((row) => ({
        key: [row.state, row.country].join(SEPARATOR),
        label: row.state,
        value: row.clicks,
        sublabel: row.country || undefined,
      })),
      cities: cities.map((row) => ({
        key: [row.city, row.state, row.country].join(SEPARATOR),
        label: row.city,
        value: row.clicks,
        sublabel: [row.state, row.country].filter(Boolean).join(", ") || undefined,
      })),
    }),
    [named, states, cities]
  );

  // The row the active filter points at, per level. A filter may name a state
  // without its country; then the first row with that name is it.
  const selectedKey: Record<GeoLevel, string | undefined> = {
    countries: active?.country || undefined,
    states: active?.state
      ? states
          .filter((row) => row.state === active.state && (!active.country || row.country === active.country))
          .map((row) => [row.state, row.country].join(SEPARATOR))[0]
      : undefined,
    cities: active?.city
      ? cities
          .filter(
            (row) =>
              row.city === active.city &&
              (!active.state || row.state === active.state) &&
              (!active.country || row.country === active.country)
          )
          .map((row) => [row.city, row.state, row.country].join(SEPARATOR))[0]
      : undefined,
  };

  const selectCountry = (country: string) => {
    onFilter?.(active?.country === country && !active.state && !active.city ? {} : { country });
  };
  const selectRow = (item: BarListItem) => {
    if (!onFilter) return;
    const chosen = item.key === selectedKey[current];
    if (current === "countries") {
      selectCountry(item.key);
      return;
    }
    const [name, ...parents] = item.key.split(SEPARATOR);
    if (current === "states") {
      const [country] = parents;
      onFilter(clean(chosen && !active?.city ? { country } : { country, state: name }));
    } else {
      const [state, country] = parents;
      onFilter(clean(chosen ? { country, state } : { country, state, city: name }));
    }
  };

  const empty = !loading && named.length === 0 && states.length === 0 && cities.length === 0;
  const currentLabel = LEVELS.find((option) => option.id === current)?.label ?? "Countries";

  return (
    <Card className={cn("print-avoid-break", className)}>
      <CardHeader
        title={title}
        description={description}
        className="mb-3"
        actions={
          !empty && (
            <SegmentedControl
              options={LEVELS}
              value={current}
              onChange={(id) => {
                setOwnLevel(id);
                onLevelChange?.(id);
              }}
              label={`${title}: list by`}
              size="sm"
            />
          )
        }
      />

      {empty ? (
        <EmptyState
          compact
          icon={MapPin}
          className="border-0 shadow-none"
          title={missing > 0 ? "No known locations yet" : "Locations appear after the first clicks"}
          description={
            missing > 0
              ? `The location of the ${formatCount(missing, valueLabel)} in this range is not known.`
              : `Share a link to see the countries, states and cities its ${valueLabel} come from.`
          }
        />
      ) : (
        <div
          className={cn(
            "grid gap-x-6 gap-y-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]",
            refreshing && !loading && "ui-refreshing"
          )}
          aria-busy={refreshing || loading || undefined}
        >
          {/* The list comes first in the source, so on a phone it is read and
              shown before the map; on wide screens it is the right column. */}
          <div className="@container min-w-0 lg:col-start-2 lg:row-start-1">
            {loading ? (
              <LoadingBlock label="Loading locations">
                <div className="space-y-1">
                  {SKELETON_WIDTHS.map((width) => (
                    <div key={width} className="flex h-8 items-center justify-between gap-3 pointer-coarse:h-10">
                      <div className="h-full" style={{ width: `${width}%` }}>
                        <Skeleton className="h-full" />
                      </div>
                      <Skeleton className="h-4 w-14 shrink-0" />
                    </div>
                  ))}
                </div>
              </LoadingBlock>
            ) : (
              <BarList
                // A fresh list per level, so "View all" never carries over.
                key={current}
                items={items[current]}
                total={whole}
                limit={LIMIT}
                valueLabel={valueLabel}
                title={currentLabel}
                emptyText={`No ${current === "states" ? "state" : "city"} is known for the ${valueLabel} in this range`}
                selectedKey={selectedKey[current]}
                onSelect={onFilter ? selectRow : undefined}
                className={current === "countries" ? undefined : STACK_SECONDARY}
              />
            )}
          </div>
          <WorldMap
            className="lg:col-start-1 lg:row-start-1"
            data={mapData}
            total={whole}
            valueLabel={valueLabel}
            selected={active?.country ?? null}
            onSelect={onFilter ? selectCountry : undefined}
            loading={loading}
          />
        </div>
      )}

      {!loading && !empty && missing > 0 && (
        <p className="mt-4 border-t border-slate-100 pt-3 text-xs text-slate-500">
          {formatCount(missing, valueLabel)}
          {formatShare(missing, whole) === "—" ? "" : ` (${formatShare(missing, whole)})`} with no known location{" "}
          {missing === 1 ? "is" : "are"} not shown here.
        </p>
      )}
    </Card>
  );
}
