"use client";

import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Card, CardHeader, LoadingBlock, SegmentedControl, Skeleton, cn } from "@/components/ui";
import {
  MAX_COLUMN_BUCKETS,
  bandLayout,
  bucketSeries,
  estimateTextWidth,
  formatTicks,
  niceTicks,
  scaleLinear,
  summarizeBuckets,
  thinLabels,
  type Bucket,
  type BucketUnit,
  type DailyPoint,
} from "@/lib/chart-scale";
import { formatCount, formatDay, formatDayRange, formatMonth, formatNumber, nounFor } from "@/lib/format";
import { useElementWidth } from "./useElementWidth";

export { fillDailySeries } from "@/lib/chart-scale";

export type TimeSeriesPoint = DailyPoint;
export type ChartView = "chart" | "table";

export type TimeSeriesChartProps = {
  /**
   * One entry per day, oldest first, with no gaps (use `fillDailySeries` to
   * turn a sparse report series into this). Long ranges are grouped into
   * weeks or months automatically.
   */
  data: TimeSeriesPoint[];
  /** Plural noun for the values, lower case. Default "clicks". */
  valueLabel?: string;
  /** Height of the plot including its x axis, in px. Default 240. */
  height?: number;
  /** First load: shows a skeleton instead of the chart. */
  loading?: boolean;
  /** New data is on its way: the previous render stays on screen, dimmed. */
  refreshing?: boolean;
  /** Formats a value in the tooltip and the table. Default en-IN grouping. */
  formatValue?: (value: number) => string;
  /** Shown when every value is zero. Default "No clicks in this range". */
  emptyText?: string;
  /** Names the chart for assistive tech. Default "Clicks over time". */
  label?: string;
  /** Controlled view. Leave out to let the chart keep its own state. */
  view?: ChartView;
  onViewChange?: (view: ChartView) => void;
  /** Hide the built-in Chart | Table switch (when a parent renders it). */
  hideViewToggle?: boolean;
  className?: string;
};

const FONT_SIZE = 11;
const PAD_TOP = 8;
const PAD_RIGHT = 2;
const X_AXIS_BAND = 24;
const Y_LABEL_GAP = 8;

const VIEW_OPTIONS: { id: ChartView; label: string }[] = [
  { id: "chart", label: "Chart" },
  { id: "table", label: "Table" },
];

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** The Chart | Table switch, for parents that place it themselves. */
export function ChartViewToggle({
  value,
  onChange,
  label = "View",
}: {
  value: ChartView;
  onChange: (view: ChartView) => void;
  label?: string;
}) {
  return (
    <SegmentedControl
      options={VIEW_OPTIONS}
      value={value}
      onChange={onChange}
      label={label}
      size="sm"
      className="print-hidden"
    />
  );
}

function bucketName(bucket: Bucket, unit: BucketUnit): string {
  if (unit === "day") return formatDay(bucket.start, { weekday: true });
  if (unit === "month" && !bucket.partial) return formatMonth(bucket.start);
  return formatDayRange(bucket.start, bucket.end);
}

function bucketNote(bucket: Bucket, unit: BucketUnit): string | null {
  if (unit === "day") return null;
  if (unit === "week") return bucket.partial ? formatCount(bucket.days, "days") : "7 days";
  return bucket.partial ? `Part of ${formatMonth(bucket.start)}` : null;
}

function axisLabel(bucket: Bucket, unit: BucketUnit, index: number, count: number): string {
  if (unit !== "month") return formatDay(bucket.start, { year: false });
  const withYear = index === 0 || index === count - 1 || bucket.start.slice(5, 7) === "01";
  return formatMonth(bucket.start, { year: withYear });
}

function groupingCaption(buckets: Bucket[], unit: BucketUnit, valueLabel: string): string {
  if (unit === "day") return `Daily ${valueLabel}`;
  if (unit === "week") {
    const first = buckets[0];
    const base = `Weekly ${valueLabel}, in 7-day groups ending ${formatDay(buckets[buckets.length - 1].end)}`;
    return first.partial ? `${base}. The first group covers ${formatCount(first.days, "days")}.` : base;
  }
  const partial = buckets.filter((b) => b.partial).map((b) => formatMonth(b.start));
  const base = `Monthly ${valueLabel}`;
  if (partial.length === 0) return base;
  return `${base}. ${partial.join(" and ")} ${partial.length === 1 ? "is a partial month" : "are partial months"}.`;
}

/** Column with a 4px rounded top and a square foot on the baseline. */
function columnPath(x: number, baseline: number, width: number, height: number): string {
  const r = Math.min(4, width / 2, height);
  const top = baseline - height;
  return (
    `M${x} ${baseline}V${top + r}Q${x} ${top} ${x + r} ${top}` +
    `H${x + width - r}Q${x + width} ${top} ${x + width} ${top + r}V${baseline}Z`
  );
}

const round = (n: number) => Math.round(n * 100) / 100;

/**
 * One series over time: thin columns for up to 45 buckets, a line with a
 * light area beyond that. Hover, touch or the arrow keys read a bucket; the
 * Chart | Table switch gives the same numbers as a table.
 *
 * Sizes itself to its container (no fixed widths), and renders a placeholder
 * of the same height until it has been measured.
 */
export function TimeSeriesChart({
  data,
  valueLabel = "clicks",
  height = 240,
  loading = false,
  refreshing = false,
  formatValue = formatNumber,
  emptyText,
  label,
  view: controlledView,
  onViewChange,
  hideViewToggle = false,
  className,
}: TimeSeriesChartProps) {
  const [ownView, setOwnView] = useState<ChartView>("chart");
  const view = controlledView ?? ownView;
  const setView = (next: ChartView) => {
    setOwnView(next);
    onViewChange?.(next);
  };

  const name = label ?? `${capitalize(valueLabel)} over time`;
  const model = useMemo(() => {
    const { unit, buckets } = bucketSeries(data);
    const summary = summarizeBuckets(buckets);
    const max = buckets.reduce((m, b) => Math.max(m, b.value), 0);
    const ticks = niceTicks(max);
    return { unit, buckets, summary, ticks, tickLabels: formatTicks(ticks) };
  }, [data]);
  const { unit, buckets, summary } = model;
  const empty = summary.total === 0;

  let body: ReactNode;
  if (loading) {
    body = <ChartSkeleton height={height} label={`Loading ${name.toLowerCase()}`} />;
  } else if (empty) {
    body = (
      <div
        className="flex flex-col items-center justify-center rounded-lg bg-slate-50 px-4 text-center"
        style={{ height }}
      >
        <p className="text-sm font-medium text-slate-700">{emptyText ?? `No ${valueLabel} in this range`}</p>
        {summary.start && summary.end && (
          <p className="mt-1 text-13 text-slate-500">{formatDayRange(summary.start, summary.end)}</p>
        )}
      </div>
    );
  } else if (view === "table") {
    body = (
      <BucketTable
        buckets={buckets}
        unit={unit}
        total={summary.total}
        valueLabel={valueLabel}
        formatValue={formatValue}
        height={height}
        name={name}
      />
    );
  } else {
    body = (
      <Plot
        model={model}
        height={height}
        valueLabel={valueLabel}
        formatValue={formatValue}
        name={name}
      />
    );
  }

  return (
    <div className={cn("min-w-0", className)}>
      {!hideViewToggle && (
        <div className="mb-3 flex justify-end">
          <ChartViewToggle value={view} onChange={setView} label={`${name}: view`} />
        </div>
      )}
      <div className={cn(refreshing && !loading && "ui-refreshing")} aria-busy={refreshing || loading || undefined}>
        {body}
      </div>
      {!loading && !empty && (
        <p className="mt-2 text-xs leading-4 text-slate-500">{groupingCaption(buckets, unit, valueLabel)}</p>
      )}
    </div>
  );
}

type Model = {
  unit: BucketUnit;
  buckets: Bucket[];
  summary: ReturnType<typeof summarizeBuckets>;
  ticks: number[];
  tickLabels: string[];
};

function Plot({
  model,
  height,
  valueLabel,
  formatValue,
  name,
}: {
  model: Model;
  height: number;
  valueLabel: string;
  formatValue: (value: number) => string;
  name: string;
}) {
  const { unit, buckets, summary, ticks, tickLabels } = model;
  const wrapRef = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const width = useElementWidth(wrapRef);
  const [active, setActive] = useState<number | null>(null);
  const [readout, setReadout] = useState("");
  const count = buckets.length;
  const activeIndex = active !== null && active < count ? active : null;
  const columns = count <= MAX_COLUMN_BUCKETS;

  const geometry = useMemo(() => {
    if (width === null || width <= 0) return null;
    const gutter = Math.max(...tickLabels.map((t) => estimateTextWidth(t, FONT_SIZE))) + Y_LABEL_GAP;
    const plotLeft = gutter;
    const plotWidth = Math.max(width - plotLeft - PAD_RIGHT, 24);
    const plotHeight = Math.max(height - PAD_TOP - X_AXIS_BAND, 40);
    const baseline = PAD_TOP + plotHeight;
    const band = bandLayout(count, plotWidth);
    const toHeight = scaleLinear(ticks[ticks.length - 1], plotHeight);
    const centers = buckets.map((_, i) => round(plotLeft + band.center(i)));
    // A non-zero value always leaves a visible mark, however small.
    const tops = buckets.map((b) =>
      b.value > 0 ? round(baseline - Math.max(toHeight(b.value), 1)) : baseline
    );
    const texts = buckets.map((b, i) => axisLabel(b, unit, i, count));
    const xLabels = thinLabels(
      texts.map((text, i) => ({ center: centers[i], width: estimateTextWidth(text, FONT_SIZE) })),
      { min: 0, max: width, gap: 12 }
    ).map(({ index, left }) => ({ index, left: round(left), text: texts[index] }));
    const gridlines = ticks.map((tick, i) => ({
      y: round(baseline - toHeight(tick)),
      text: tickLabels[i],
    }));
    const path = (from: number, to: number) => {
      let d = "";
      for (let i = from; i <= to; i += 1) d += `${i === from ? "M" : "L"}${centers[i]} ${tops[i]}`;
      return d;
    };
    const area = `${path(0, count - 1)}L${centers[count - 1]} ${baseline}L${centers[0]} ${baseline}Z`;
    // The stretch of line that runs into a cut-off first or last bucket is
    // drawn lighter: its dip is the calendar's doing, not the data's.
    const solidFrom = count > 2 && buckets[0].partial ? 1 : 0;
    const solidTo = count - solidFrom > 2 && buckets[count - 1].partial ? count - 2 : count - 1;
    const line = path(solidFrom, solidTo);
    const lightLines = [
      solidFrom > 0 ? path(0, solidFrom) : "",
      solidTo < count - 1 ? path(solidTo, count - 1) : "",
    ].filter(Boolean);
    return {
      plotLeft,
      plotWidth,
      plotHeight,
      baseline,
      band,
      centers,
      tops,
      xLabels,
      gridlines,
      line,
      lightLines,
      area,
    };
  }, [width, height, count, buckets, ticks, tickLabels, unit]);

  // Place the tooltip beside the active mark, flipped and clamped so it
  // never leaves the chart (and so never leaves the card).
  useLayoutEffect(() => {
    const tip = tipRef.current;
    if (!tip || !geometry || width === null || activeIndex === null) return;
    const tipWidth = tip.offsetWidth;
    const tipHeight = tip.offsetHeight;
    const center = geometry.centers[activeIndex];
    const clearance = (columns ? geometry.band.barWidth / 2 : 6) + 10;
    let left = center + clearance;
    if (left + tipWidth > width) left = center - clearance - tipWidth;
    left = Math.max(0, Math.min(left, width - tipWidth));
    const top = Math.max(0, Math.min(geometry.tops[activeIndex] - tipHeight / 2, geometry.baseline - tipHeight));
    tip.style.left = `${Math.round(left)}px`;
    tip.style.top = `${Math.round(top)}px`;
    tip.style.visibility = "visible";
  }, [activeIndex, geometry, width, columns]);

  const describe = (bucket: Bucket) =>
    `${bucketName(bucket, unit)}: ${formatCount(bucket.value, valueLabel, formatValue)}`;

  const moveTo = (index: number) => {
    const next = Math.max(0, Math.min(count - 1, index));
    setActive(next);
    setReadout(describe(buckets[next]));
  };

  const indexFromPointer = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!geometry) return null;
    const x = e.clientX - e.currentTarget.getBoundingClientRect().left - geometry.plotLeft;
    return geometry.band.indexAt(x);
  };

  const summaryLabel = [
    `${name}.`,
    summary.start && summary.end
      ? `${formatCount(summary.total, valueLabel, formatValue)} from ${formatDayRange(summary.start, summary.end)}.`
      : "",
    summary.peak ? `Highest: ${describe(summary.peak)}.` : "",
    count > 1 ? "Use the left and right arrow keys to read each value." : "",
  ]
    .filter(Boolean)
    .join(" ");

  const activeBucket = activeIndex === null ? null : buckets[activeIndex];
  const note = activeBucket ? bucketNote(activeBucket, unit) : null;

  return (
    <div
      ref={wrapRef}
      role="application"
      aria-roledescription="chart"
      aria-label={summaryLabel}
      tabIndex={0}
      className="relative touch-pan-y select-none rounded-md outline-offset-4"
      style={{ height }}
      onPointerMove={(e) => {
        const index = indexFromPointer(e);
        if (index !== null) setActive(index);
      }}
      onPointerDown={(e) => {
        const index = indexFromPointer(e);
        if (index !== null) setActive(index);
      }}
      onPointerLeave={(e) => {
        // A finger lifting should leave the readout up; a mouse leaving clears it.
        if (e.pointerType === "mouse") setActive(null);
      }}
      onFocus={(e) => {
        if (active === null && e.currentTarget.matches(":focus-visible")) setActive(count - 1);
      }}
      onBlur={() => {
        setActive(null);
        setReadout("");
      }}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") moveTo(activeIndex === null ? 0 : activeIndex + 1);
        else if (e.key === "ArrowLeft") moveTo(activeIndex === null ? count - 1 : activeIndex - 1);
        else if (e.key === "Home") moveTo(0);
        else if (e.key === "End") moveTo(count - 1);
        else if (e.key === "Escape" && activeIndex !== null) setActive(null);
        else return;
        e.preventDefault();
      }}
    >
      {geometry && width !== null && (
        <svg
          width={width}
          height={height}
          viewBox={`0 0 ${width} ${height}`}
          aria-hidden
          focusable="false"
          className="block overflow-visible"
        >
          {geometry.gridlines.map((grid, i) => (
            <g key={i}>
              {i > 0 && (
                <line
                  x1={geometry.plotLeft}
                  x2={width}
                  y1={grid.y}
                  y2={grid.y}
                  stroke="var(--chart-grid)"
                  strokeWidth={1}
                  shapeRendering="crispEdges"
                />
              )}
              <text
                x={geometry.plotLeft - Y_LABEL_GAP}
                y={grid.y}
                dy="0.32em"
                textAnchor="end"
                fontSize={FONT_SIZE}
                fill="var(--chart-text)"
                className="tabular-nums"
              >
                {grid.text}
              </text>
            </g>
          ))}

          {columns ? (
            <>
              {activeIndex !== null && (
                <rect
                  x={round(geometry.plotLeft + activeIndex * geometry.band.step)}
                  y={PAD_TOP}
                  width={round(geometry.band.step)}
                  height={geometry.plotHeight}
                  fill="var(--chart-grid)"
                  opacity={0.55}
                />
              )}
              {buckets.map((bucket, i) => {
                const barHeight = geometry.baseline - geometry.tops[i];
                if (barHeight <= 0) return null;
                const barWidth = geometry.band.barWidth;
                return (
                  <path
                    key={bucket.start}
                    d={columnPath(
                      round(geometry.centers[i] - barWidth / 2),
                      geometry.baseline,
                      round(barWidth),
                      round(barHeight)
                    )}
                    fill="var(--chart-1)"
                    // Lighter for a cut-off week or month, and for the columns
                    // around the one being read.
                    opacity={
                      (bucket.partial ? 0.5 : 1) * (activeIndex === null || activeIndex === i ? 1 : 0.45)
                    }
                  />
                );
              })}
            </>
          ) : (
            <>
              <path d={geometry.area} fill="var(--chart-1)" opacity={0.1} />
              {geometry.lightLines.map((d) => (
                <path
                  key={d}
                  d={d}
                  fill="none"
                  stroke="var(--chart-1)"
                  strokeOpacity={0.45}
                  strokeWidth={2}
                  strokeLinecap="round"
                />
              ))}
              <path
                d={geometry.line}
                fill="none"
                stroke="var(--chart-1)"
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              {activeIndex !== null && (
                <>
                  <line
                    x1={geometry.centers[activeIndex]}
                    x2={geometry.centers[activeIndex]}
                    y1={PAD_TOP}
                    y2={geometry.baseline}
                    stroke="var(--chart-axis)"
                    strokeWidth={1}
                    shapeRendering="crispEdges"
                  />
                  <circle
                    cx={geometry.centers[activeIndex]}
                    cy={geometry.tops[activeIndex]}
                    r={5}
                    fill="var(--chart-1)"
                    stroke="#fff"
                    strokeWidth={2}
                  />
                </>
              )}
            </>
          )}

          {/* The baseline is drawn last so it sits on top of the marks' feet. */}
          <line
            x1={geometry.plotLeft}
            x2={width}
            y1={geometry.baseline}
            y2={geometry.baseline}
            stroke="var(--chart-axis)"
            strokeWidth={1}
            shapeRendering="crispEdges"
          />

          {geometry.xLabels.map((tick) => (
            <text
              key={tick.index}
              x={tick.left}
              y={geometry.baseline + 16}
              fontSize={FONT_SIZE}
              fill="var(--chart-text)"
              className="tabular-nums"
            >
              {tick.text}
            </text>
          ))}
        </svg>
      )}

      {activeBucket && geometry && (
        <div
          ref={tipRef}
          aria-hidden
          style={{ visibility: "hidden" }}
          className="pointer-events-none absolute left-0 top-0 z-10 max-w-[min(15rem,100%)] rounded-lg bg-white px-2.5 py-2 shadow-pop"
        >
          <p className="whitespace-nowrap text-sm font-semibold leading-5 text-slate-900 tabular-nums">
            {formatValue(activeBucket.value)}{" "}
            <span className="text-xs font-normal text-slate-500">
              {nounFor(activeBucket.value, valueLabel)}
            </span>
          </p>
          <p className="text-xs leading-4 text-slate-500">
            {bucketName(activeBucket, unit)}
            {note && <span className="whitespace-nowrap"> · {note}</span>}
          </p>
        </div>
      )}

      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {readout}
      </div>
    </div>
  );
}

function BucketTable({
  buckets,
  unit,
  total,
  valueLabel,
  formatValue,
  height,
  name,
}: {
  buckets: Bucket[];
  unit: BucketUnit;
  total: number;
  valueLabel: string;
  formatValue: (value: number) => string;
  height: number;
  name: string;
}) {
  const period = unit === "day" ? "Date" : unit === "week" ? "Week" : "Month";
  return (
    <div style={{ height }}>
      <div
        role="region"
        aria-label={`${name}, as a table`}
        tabIndex={0}
        className="ui-scroll max-h-full overflow-y-auto rounded-lg border border-slate-200"
      >
        <table className="w-full border-separate border-spacing-0 text-13">
          <thead className="sticky top-0 bg-slate-50 text-xs font-medium text-slate-500">
            <tr>
              <th scope="col" className="border-b border-slate-200 px-3 py-2 text-left font-medium">
                {period}
              </th>
              <th scope="col" className="border-b border-slate-200 px-3 py-2 text-right font-medium">
                {capitalize(valueLabel)}
              </th>
            </tr>
          </thead>
          <tbody>
            {buckets.map((bucket) => {
              const note = bucketNote(bucket, unit);
              return (
                <tr key={bucket.start}>
                  <th
                    scope="row"
                    className="border-b border-slate-100 px-3 py-1.5 text-left font-normal text-slate-700"
                  >
                    {bucketName(bucket, unit)}
                    {note && bucket.partial && <span className="text-slate-500"> · {note}</span>}
                  </th>
                  <td className="border-b border-slate-100 px-3 py-1.5 text-right tabular-nums text-slate-900">
                    {formatValue(bucket.value)}
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot className="sticky bottom-0 bg-white">
            <tr>
              <th scope="row" className="border-t border-slate-200 px-3 py-2 text-left font-semibold text-slate-900">
                Total
              </th>
              <td className="border-t border-slate-200 px-3 py-2 text-right font-semibold tabular-nums text-slate-900">
                {formatValue(total)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}

const SKELETON_BARS = [34, 52, 41, 68, 57, 80, 62, 48, 73, 90, 66, 54, 78, 60];

function ChartSkeleton({ height, label }: { height: number; label: string }) {
  return (
    <LoadingBlock label={label}>
      <div className="flex items-end gap-[3%] pb-6 pl-8" style={{ height }} aria-hidden>
        {SKELETON_BARS.map((percent, i) => (
          <div key={i} className="flex h-full max-w-6 flex-1 items-end">
            <div className="ui-skeleton w-full rounded-t" style={{ height: `${percent}%` }} />
          </div>
        ))}
      </div>
    </LoadingBlock>
  );
}

export type ClicksOverTimeCardProps = Omit<
  TimeSeriesChartProps,
  "view" | "onViewChange" | "hideViewToggle" | "label" | "className"
> & {
  /** Card title. Default "Clicks over time". */
  title?: string;
  /** One line under the title, e.g. "Genuine clicks, bots hidden". */
  subtitle?: ReactNode;
  /** Headline number. Defaults to the sum of `data`. */
  total?: number;
  /** Small text beside the headline, e.g. "of 1,872 incl. bots". */
  totalHint?: ReactNode;
  /** Extra controls in the card header, left of the Chart | Table switch. */
  actions?: ReactNode;
  className?: string;
};

/**
 * The standard "clicks over time" card: title, the total as the headline
 * number, and the chart with its Chart | Table switch in the header.
 */
export function ClicksOverTimeCard({
  title = "Clicks over time",
  subtitle,
  total,
  totalHint,
  actions,
  className,
  data,
  valueLabel = "clicks",
  loading = false,
  formatValue = formatNumber,
  ...chart
}: ClicksOverTimeCardProps) {
  const [view, setView] = useState<ChartView>("chart");
  const sum = useMemo(
    () => data.reduce((acc, point) => acc + (Number.isFinite(point.value) && point.value > 0 ? point.value : 0), 0),
    [data]
  );
  const headline = total ?? sum;

  return (
    <Card className={cn("print-avoid-break", className)}>
      <CardHeader
        title={title}
        description={subtitle}
        className="mb-3"
        actions={
          <>
            {actions}
            <ChartViewToggle value={view} onChange={setView} label={`${title}: view`} />
          </>
        }
      />
      <div className="mb-4 flex min-h-8 flex-wrap items-baseline gap-x-2 gap-y-0.5">
        {loading ? (
          <Skeleton className="h-8 w-28" />
        ) : (
          <>
            <p className="text-2xl font-semibold leading-8 tracking-tight text-slate-900">
              {formatValue(headline)}
            </p>
            <p className="text-13 text-slate-500">
              {nounFor(headline, valueLabel)}
              {totalHint && <> · {totalHint}</>}
            </p>
          </>
        )}
      </div>
      <TimeSeriesChart
        {...chart}
        data={data}
        valueLabel={valueLabel}
        loading={loading}
        formatValue={formatValue}
        label={title}
        view={view}
        onViewChange={setView}
        hideViewToggle
      />
    </Card>
  );
}
