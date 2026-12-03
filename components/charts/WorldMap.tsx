"use client";

import {
  memo,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type FocusEvent as ReactFocusEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { Globe, ZoomIn } from "lucide-react";
import { Button, ErrorState, LoadingBlock, Skeleton, cn } from "@/components/ui";
import { sanitizeValue } from "@/lib/chart-scale";
import { formatCompact, formatCount, formatNumber, formatShare, nounFor } from "@/lib/format";
import {
  WORLD_VIEW,
  binIndex,
  computeBins,
  decodeWorld,
  fitView,
  outlineCountry,
  projectPoint,
  rampSteps,
  type Rect,
} from "@/lib/geo-map";
import { resolveCountry } from "@/lib/geo-names";
import { useElementWidth } from "./useElementWidth";

export type WorldMapDatum = {
  /** Country name as stored with the clicks ("India", "Türkiye", "Hong Kong SAR China"). */
  country: string;
  value: number;
};

export type WorldMapProps = {
  data: WorldMapDatum[];
  /** Plural noun for the values, lower case. Default "clicks". */
  valueLabel?: string;
  /** Country (any spelling `data` uses) the page is filtered by: outlined in ink. */
  selected?: string | null;
  /**
   * Makes countries with a value buttons. Called with the country's name as it
   * is spelled in `data`, also when the selected country is chosen again, so
   * the caller can clear the filter.
   */
  onSelect?: (country: string) => void;
  /** What the shares are a share of. Defaults to the sum of `data`. */
  total?: number;
  /** First load: a skeleton instead of the map. */
  loading?: boolean;
  className?: string;
};

// ---------------------------------------------------------------------------
// Country shapes: one static file, fetched the first time a map is shown.
// ---------------------------------------------------------------------------

const WORLD_URL = "/geo/world-110m.json";

type Country = { code: string; name: string; path: string; main: string; box: Rect };
type WorldState =
  | { status: "idle" | "loading" | "error"; countries: null }
  | { status: "ready"; countries: Country[] };

const IDLE: WorldState = { status: "idle", countries: null };
let worldState: WorldState = IDLE;
const worldListeners = new Set<() => void>();

function setWorldState(next: WorldState) {
  worldState = next;
  worldListeners.forEach((listener) => listener());
}

function loadWorld() {
  if (worldState.status === "loading" || worldState.status === "ready") return;
  setWorldState({ status: "loading", countries: null });
  fetch(WORLD_URL)
    .then((response) => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.json();
    })
    .then((file: unknown) => {
      const countries = decodeWorld(file).map(({ code, name, rings }) => ({ code, name, ...outlineCountry(rings) }));
      setWorldState({ status: "ready", countries });
    })
    .catch(() => setWorldState({ status: "error", countries: null }));
}

function subscribeWorld(listener: () => void) {
  worldListeners.add(listener);
  return () => {
    worldListeners.delete(listener);
  };
}

// ---------------------------------------------------------------------------
// Encoding
// ---------------------------------------------------------------------------

/** One hue, light to dark: five steps of the primary scale (app/globals.css). */
const RAMP_FILL = ["fill-primary-200", "fill-primary-400", "fill-primary-500", "fill-primary-600", "fill-primary-800"];
const RAMP_BG = ["bg-primary-200", "bg-primary-400", "bg-primary-500", "bg-primary-600", "bg-primary-800"];
const NO_DATA_FILL = "fill-slate-100";
const NO_DATA_BG = "bg-slate-100";

/** Radius of a small-country dot and of its hit area (26px across), in CSS pixels. */
const DOT_RADIUS = 4;
const DOT_HIT_RADIUS = 13;
/** Width assumed until the container has been measured. */
const FALLBACK_WIDTH = 640;
const ZOOM_MS = 280;
const NO_RING = { outline: "none" } as const;

type Mark = {
  /** ISO alpha-2 code. */
  key: string;
  /** Name as the data spells it (what `onSelect` gets). */
  label: string;
  value: number;
  /** Ramp step 0…4. */
  step: number;
  /** Shape outline, or null for a dot. */
  path: string | null;
  /** The shape's large pieces only (see `outlineCountry`), or null for a dot. */
  main: string | null;
  box: Rect;
};

type Model = {
  /** Countries with a value, largest first. */
  marks: Mark[];
  byKey: Map<string, Mark>;
  /** Shapes without a value. */
  rest: Country[];
  bounds: number[];
  steps: number[];
  total: number;
  /** Names in `data` that are not a country the map knows. */
  unmatched: { label: string; value: number }[];
  /** Value of the rows without a country name. */
  unnamed: number;
};

function buildModel(data: readonly WorldMapDatum[], countries: readonly Country[], totalProp?: number): Model {
  const byCode = new Map<string, { label: string; top: number; value: number }>();
  const unmatched: { label: string; value: number }[] = [];
  let unnamed = 0;
  let sum = 0;
  for (const row of data) {
    const value = sanitizeValue(row.value);
    if (value <= 0) continue;
    sum += value;
    const name = (row.country ?? "").trim();
    const place = resolveCountry(name);
    if (!place) {
      if (!name || /^unknown$/i.test(name)) unnamed += value;
      else unmatched.push({ label: name, value });
      continue;
    }
    const entry = byCode.get(place.code);
    if (!entry) byCode.set(place.code, { label: name, top: value, value });
    else {
      // Two spellings of one country ("USA", "United States"): one mark, named
      // after the larger row.
      entry.value += value;
      if (value > entry.top) {
        entry.top = value;
        entry.label = name;
      }
    }
  }

  const shapes = new Map(countries.map((country) => [country.code, country]));
  const found: Omit<Mark, "step">[] = [];
  for (const [code, entry] of byCode) {
    const shape = shapes.get(code);
    const point = resolveCountry(code)?.point;
    const base = { key: code, label: entry.label, value: entry.value };
    if (shape) found.push({ ...base, path: shape.path, main: shape.main, box: shape.box });
    else if (point) {
      const [x, y] = projectPoint(point[0], point[1]);
      found.push({ ...base, path: null, main: null, box: { x, y, width: 0, height: 0 } });
    } else unmatched.push({ label: entry.label, value: entry.value });
  }
  found.sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));

  const bounds = computeBins(found.map((mark) => mark.value));
  const steps = rampSteps(bounds.length);
  const marks = found.map((mark) => ({ ...mark, step: steps[Math.max(0, binIndex(mark.value, bounds))] ?? 0 }));
  const byKey = new Map(marks.map((mark) => [mark.key, mark]));
  const total = totalProp !== undefined && Number.isFinite(totalProp) && totalProp > 0 ? totalProp : sum;
  unmatched.sort((a, b) => b.value - a.value);
  return {
    marks,
    byKey,
    rest: countries.filter((country) => !byKey.has(country.code)),
    bounds,
    steps,
    total,
    unmatched,
    unnamed,
  };
}

function describe(mark: Mark, total: number, valueLabel: string): string {
  const share = formatShare(mark.value, total);
  return `${mark.label}, ${formatCount(mark.value, valueLabel)}${share === "—" ? "" : `, ${share}`}`;
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function countCountries(count: number): string {
  return `${formatNumber(count)} ${count === 1 ? "country" : "countries"}`;
}

function formatBound(value: number): string {
  return value >= 100_000 ? formatCompact(value) : formatNumber(value);
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

/**
 * World map of a value per country ("where clicks came from"): one cyan ramp
 * in at most five classes, a dot for places too small to have a shape, a
 * tooltip on hover, focus and tap, and a zoom onto where most of the data is.
 *
 * It is a picture of the ranked list shown next to it (see `GeoBreakdown`);
 * that list is its table view.
 */
export function WorldMap({
  data,
  valueLabel = "clicks",
  selected = null,
  onSelect,
  total,
  loading = false,
  className,
}: WorldMapProps) {
  const world = useSyncExternalStore(
    subscribeWorld,
    () => worldState,
    () => IDLE
  );
  useEffect(() => {
    if (worldState.status === "idle") loadWorld();
  }, []);

  if (world.status === "error") {
    return (
      <ErrorState
        className={cn("self-start", className)}
        title="The map did not load"
        message="Check your connection and try again. The numbers are not affected."
        onRetry={loadWorld}
      />
    );
  }
  if (loading || world.status !== "ready") {
    return (
      <div className={cn("min-w-0", className)}>
        <LoadingBlock label="Loading map">
          <div style={{ aspectRatio: `${WORLD_VIEW.width} / ${WORLD_VIEW.height}` }}>
            <Skeleton className="h-full w-full rounded-lg" />
          </div>
          <div className="mt-3 flex items-end justify-between gap-4">
            <Skeleton className="h-8 w-56 max-w-[60%]" />
            <Skeleton className="h-8 w-24" />
          </div>
        </LoadingBlock>
      </div>
    );
  }
  return (
    <MapView
      countries={world.countries}
      data={data}
      valueLabel={valueLabel}
      selected={selected}
      onSelect={onSelect}
      total={total}
      className={className}
    />
  );
}

type Active = { key: string; via: "pointer" | "focus" | "touch" };

function MapView({
  countries,
  data,
  valueLabel,
  selected,
  onSelect,
  total: totalProp,
  className,
}: Omit<WorldMapProps, "loading" | "valueLabel"> & { countries: Country[]; valueLabel: string }) {
  const model = useMemo(() => buildModel(data, countries, totalProp), [data, countries, totalProp]);
  const { marks, byKey, rest, bounds, steps, total, unmatched, unnamed } = model;
  const names = useMemo(() => new Map(countries.map((country) => [country.code, country])), [countries]);
  const selectedKey = useMemo(() => resolveCountry(selected)?.code ?? null, [selected]);

  const frameRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const measured = useElementWidth(frameRef);
  const hintId = useId();

  // --- Zoom -----------------------------------------------------------------
  const fit = useMemo(() => fitView(marks, WORLD_VIEW), [marks]);
  const [wantsFit, setWantsFit] = useState(false);
  const zoomed = wantsFit && fit !== null;
  const target = zoomed ? fit.view : WORLD_VIEW;
  const [view, setView] = useState<Rect>(WORLD_VIEW);
  const viewRef = useRef(view);
  useEffect(() => {
    const from = viewRef.current;
    const same = (["x", "y", "width", "height"] as const).every((k) => Math.abs(from[k] - target[k]) < 0.01);
    if (same) return;
    const apply = (next: Rect) => {
      viewRef.current = next;
      setView(next);
    };
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      apply(target);
      return;
    }
    const start = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const t = Math.min(1, (now - start) / ZOOM_MS);
      const eased = 1 - Math.pow(1 - t, 5);
      const mix = (a: number, b: number) => a + (b - a) * eased;
      apply(
        t === 1
          ? target
          : {
              x: mix(from.x, target.x),
              y: mix(from.y, target.y),
              width: mix(from.width, target.width),
              height: mix(from.height, target.height),
            }
      );
      if (t < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [target]);

  /** Map units per CSS pixel, so dots and rings keep their size at any zoom. */
  const unit = view.width / (measured && measured > 0 ? measured : FALLBACK_WIDTH);

  // --- Tooltip, hover, focus -------------------------------------------------
  const [active, setActive] = useState<Active | null>(null);
  const [rovingKey, setRovingKey] = useState<string | null>(null);
  const pointer = useRef({ x: 0, y: 0 });
  const lastPointerType = useRef("mouse");
  const activeBeforeTap = useRef<string | null>(null);
  const tabStop = rovingKey && byKey.has(rovingKey) ? rovingKey : (marks[0]?.key ?? null);

  /**
   * Puts the tooltip above the span `top`…`bottom` (the pointer, or the
   * country's box), centred on `x`; below it when there is no room above.
   * Sideways it always stays inside the map.
   */
  const placeTip = useCallback((x: number, top: number, bottom: number, gap: number) => {
    const tip = tipRef.current;
    const frame = frameRef.current;
    if (!tip || !frame) return;
    const left = Math.min(Math.max(x - tip.offsetWidth / 2, 4), Math.max(4, frame.clientWidth - tip.offsetWidth - 4));
    const above = top - tip.offsetHeight - gap;
    const below = bottom + gap + 4;
    const y = above >= 4 || below + tip.offsetHeight > frame.clientHeight - 4 ? Math.max(above, 4) : below;
    tip.style.transform = `translate(${Math.round(left)}px, ${Math.round(y)}px)`;
    tip.style.visibility = "visible";
  }, []);

  const activeBox = active ? (byKey.get(active.key)?.box ?? names.get(active.key)?.box ?? null) : null;
  useLayoutEffect(() => {
    if (!active || !activeBox) return;
    if (active.via === "pointer") {
      placeTip(pointer.current.x, pointer.current.y, pointer.current.y, 12);
      return;
    }
    // Keyboard and touch: sit above the country itself, or below it.
    const frame = frameRef.current;
    if (!frame) return;
    const toY = (value: number) => ((value - view.y) / view.height) * frame.clientHeight;
    const x = ((activeBox.x + activeBox.width / 2 - view.x) / view.width) * frame.clientWidth;
    // A dot has no box: leave room for its ring.
    const pad = activeBox.width === 0 ? DOT_RADIUS + 4 : 0;
    placeTip(
      x,
      Math.max(0, toY(activeBox.y) - pad),
      Math.min(frame.clientHeight, toY(activeBox.y + activeBox.height) + pad),
      8
    );
  }, [active, activeBox, view, placeTip]);

  // A tooltip opened by a tap closes on a tap anywhere else.
  useEffect(() => {
    if (active?.via !== "touch") return;
    const close = (event: PointerEvent) => {
      if (!frameRef.current?.contains(event.target as Node)) setActive(null);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [active]);

  const keyOf = (target: EventTarget | null): string | null =>
    target instanceof Element ? (target.closest("[data-key]")?.getAttribute("data-key") ?? null) : null;

  const onPointerMove = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (event.pointerType === "touch") return;
    const frame = frameRef.current;
    if (!frame) return;
    const rect = frame.getBoundingClientRect();
    pointer.current = { x: event.clientX - rect.left, y: event.clientY - rect.top };
    const key = keyOf(event.target);
    if (!key) {
      if (active?.via === "pointer") setActive(null);
    } else if (active?.key !== key || active.via !== "pointer") {
      setActive({ key, via: "pointer" });
    } else {
      placeTip(pointer.current.x, pointer.current.y, pointer.current.y, 12);
    }
  };

  const onPointerDown = (event: ReactPointerEvent<SVGSVGElement>) => {
    lastPointerType.current = event.pointerType;
    activeBeforeTap.current = active?.key ?? null;
  };

  const onClick = (event: ReactMouseEvent<SVGSVGElement>) => {
    const key = keyOf(event.target);
    const mark = key ? byKey.get(key) : undefined;
    if (lastPointerType.current === "touch") {
      // First tap names the country, a second tap on it selects it.
      if (!key) setActive(null);
      else if (mark && onSelect && activeBeforeTap.current === key) onSelect(mark.label);
      else setActive({ key, via: "touch" });
      return;
    }
    if (mark && onSelect) onSelect(mark.label);
  };

  const onFocus = (event: ReactFocusEvent<SVGSVGElement>) => {
    const key = keyOf(event.target);
    if (!key || !byKey.has(key)) return;
    setRovingKey(key);
    // A click focuses too; only keyboard focus opens the tooltip.
    if (!event.target.matches(":focus-visible")) return;
    setActive({ key, via: "focus" });
    // Keyboard focus must be in sight: a country outside the zoomed view
    // brings the whole world back.
    const box = byKey.get(key)?.box;
    if (zoomed && box) {
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 2;
      const inside = x >= target.x && x <= target.x + target.width && y >= target.y && y <= target.y + target.height;
      if (!inside) setWantsFit(false);
    }
  };

  const onBlur = () => {
    if (active?.via === "focus") setActive(null);
  };

  const onKeyDown = (event: ReactKeyboardEvent<SVGSVGElement>) => {
    const key = keyOf(event.target);
    const index = marks.findIndex((mark) => mark.key === key);
    if (index < 0) return;
    let next = -1;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") next = Math.min(marks.length - 1, index + 1);
    else if (event.key === "ArrowLeft" || event.key === "ArrowUp") next = Math.max(0, index - 1);
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = marks.length - 1;
    else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onSelect?.(marks[index].label);
      return;
    } else if (event.key === "Escape") {
      if (active) {
        event.stopPropagation();
        setActive(null);
      }
      return;
    } else return;
    event.preventDefault();
    svgRef.current?.querySelector<SVGElement>(`[data-mark="${marks[next].key}"]`)?.focus();
  };

  // --- Text -------------------------------------------------------------------
  const noun = capitalize(valueLabel);
  const summary =
    marks.length === 0
      ? `World map: no ${valueLabel} to show.`
      : `World map of ${valueLabel} by country. Most ${valueLabel}: ${marks
          .slice(0, 3)
          .map((mark) => describe(mark, total, valueLabel))
          .join("; ")}. ${countCountries(marks.length)} in total.`;

  const activeMark = active ? byKey.get(active.key) : undefined;
  const activeName = active ? (activeMark?.label ?? names.get(active.key)?.name ?? null) : null;
  const focusedKey = active?.via === "focus" ? active.key : null;
  const hoveredKey = active && active.via !== "focus" ? active.key : null;
  const outline = (key: string | null) => (key ? (byKey.get(key) ?? names.get(key) ?? null) : null);

  const unmatchedValue = unmatched.reduce((sum, row) => sum + row.value, 0);
  const notes: string[] = [];
  if (zoomed) {
    notes.push(
      fit.outside === 0
        ? marks.length === 1
          ? "Zoomed to the one country."
          : `Zoomed to all ${countCountries(marks.length)}.`
        : `Zoomed to ${formatShare(fit.inView, total)} of ${valueLabel}. ${countCountries(fit.outside)} ${
            fit.outside === 1 ? "is" : "are"
          } outside this view.`
    );
  }
  if (unmatched.length > 0) {
    const [first, second] = unmatched;
    const listed =
      unmatched.length === 1
        ? first.label
        : unmatched.length === 2
          ? `${first.label} and ${second.label}`
          : `${first.label}, ${second.label} and ${formatNumber(unmatched.length - 2)} more`;
    notes.push(
      `${formatCount(unmatchedValue, valueLabel)} from ${listed} ${unmatchedValue === 1 ? "is" : "are"} not on the map.`
    );
  }
  if (unnamed > 0) {
    notes.push(`${formatCount(unnamed, valueLabel)} with no known country ${unnamed === 1 ? "is" : "are"} not on the map.`);
  }

  return (
    <div className={cn("min-w-0", className)}>
      <div ref={frameRef} className="relative">
        <div role="group" aria-label={summary} aria-describedby={marks.length > 0 ? hintId : undefined}>
          <svg
            ref={svgRef}
            viewBox={`${view.x} ${view.y} ${view.width} ${view.height}`}
            className="block h-auto w-full select-none rounded-lg"
            style={{ aspectRatio: `${WORLD_VIEW.width} / ${WORLD_VIEW.height}` }}
            focusable="false"
            onPointerMove={onPointerMove}
            onPointerLeave={() => {
              if (active?.via === "pointer") setActive(null);
            }}
            onPointerDown={onPointerDown}
            onClick={onClick}
            onFocus={onFocus}
            onBlur={onBlur}
            onKeyDown={onKeyDown}
          >
            <Land countries={rest} />
            <g strokeLinejoin="round">
              {marks.map((mark) => {
                const shared = {
                  "data-key": mark.key,
                  "data-mark": mark.key,
                  role: onSelect ? "button" : "img",
                  "aria-label": describe(mark, total, valueLabel),
                  "aria-pressed": onSelect ? mark.key === selectedKey : undefined,
                  tabIndex: mark.key === tabStop ? 0 : -1,
                  // Focus is drawn by <Outline> along the border; the default
                  // ring would be a box around Alaska, Hawaii and all.
                  style: NO_RING,
                  className: onSelect ? "cursor-pointer" : undefined,
                };
                if (mark.path) {
                  return (
                    <path
                      key={mark.key}
                      {...shared}
                      d={mark.path}
                      fillRule="evenodd"
                      className={cn(shared.className, RAMP_FILL[mark.step], "stroke-white")}
                      strokeWidth={0.75}
                      vectorEffect="non-scaling-stroke"
                    />
                  );
                }
                return null;
              })}
              {/* Dots go above every shape, or a neighbour would cover them. */}
              {marks.map((mark) =>
                mark.path ? null : (
                  <g
                    key={mark.key}
                    data-key={mark.key}
                    data-mark={mark.key}
                    role={onSelect ? "button" : "img"}
                    aria-label={describe(mark, total, valueLabel)}
                    aria-pressed={onSelect ? mark.key === selectedKey : undefined}
                    tabIndex={mark.key === tabStop ? 0 : -1}
                    style={NO_RING}
                    className={onSelect ? "cursor-pointer" : undefined}
                  >
                    <circle cx={mark.box.x} cy={mark.box.y} r={DOT_HIT_RADIUS * unit} fill="transparent" />
                    <circle
                      cx={mark.box.x}
                      cy={mark.box.y}
                      r={DOT_RADIUS * unit}
                      className={cn(RAMP_FILL[mark.step], "stroke-slate-700")}
                      strokeWidth={1}
                      vectorEffect="non-scaling-stroke"
                    />
                  </g>
                )
              )}
            </g>
            <g aria-hidden pointerEvents="none" fill="none" strokeLinejoin="round">
              <Outline target={outline(selectedKey)} tone="selected" unit={unit} />
              <Outline target={outline(hoveredKey)} tone="hover" unit={unit} />
              <Outline target={outline(focusedKey)} tone="focus" unit={unit} />
            </g>
          </svg>
          {marks.length > 0 && (
            <p id={hintId} className="sr-only">
              Use the arrow keys to move between countries, from the most {valueLabel} to the fewest.
              {onSelect ? " Press Enter to filter by a country." : ""}
            </p>
          )}
        </div>
        <div
          ref={tipRef}
          aria-hidden
          className={cn(
            "pointer-events-none absolute left-0 top-0 z-10 max-w-[calc(100%-8px)] rounded-lg bg-white px-2.5 py-1.5 text-13 shadow-pop",
            !activeName && "hidden"
          )}
          style={{ visibility: "hidden" }}
        >
          {activeName && (
            <span className="flex flex-wrap items-baseline gap-x-1.5">
              <span className="font-medium text-slate-900">{activeName}</span>
              <span className="tabular-nums text-slate-600">
                {activeMark
                  ? `· ${formatCount(activeMark.value, valueLabel)}${
                      formatShare(activeMark.value, total) === "—" ? "" : ` · ${formatShare(activeMark.value, total)}`
                    }`
                  : `· No ${valueLabel}`}
              </span>
            </span>
          )}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        {bounds.length > 0 ? (
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-700">{noun}</p>
            <ul className="mt-1 flex gap-0.5" aria-label={`${noun} per country, color scale`}>
              <LegendItem swatch={NO_DATA_BG} label="0" full={`No ${valueLabel}`} className="mr-1.5" />
              {bounds.map((bound, i) => {
                const last = i === bounds.length - 1;
                const upper = last ? null : bounds[i + 1] - 1;
                return (
                  <LegendItem
                    key={bound}
                    swatch={RAMP_BG[steps[i]]}
                    label={`${formatBound(bound)}${last ? "+" : ""}`}
                    full={
                      upper === null
                        ? `${formatNumber(bound)} or more ${valueLabel}`
                        : upper === bound
                          ? formatCount(bound, valueLabel)
                          : `${formatNumber(bound)} to ${formatNumber(upper)} ${nounFor(upper, valueLabel)}`
                    }
                  />
                );
              })}
            </ul>
          </div>
        ) : (
          <p className="text-13 text-slate-500">No {valueLabel} to map in this range</p>
        )}
        {fit && (
          <Button
            variant={zoomed ? "subtle" : "secondary"}
            size="sm"
            className="print-hidden"
            icon={zoomed ? Globe : ZoomIn}
            aria-pressed={zoomed}
            onClick={() => {
              setActive(null);
              setWantsFit(!zoomed);
            }}
          >
            Fit to data
          </Button>
        )}
      </div>
      <p className={cn("mt-2 text-xs text-slate-500", notes.length === 0 && "sr-only")} role="status">
        {notes.join(" ")}
      </p>
    </div>
  );
}

/** Countries without a value. Memoized: 170 paths that never change on hover. */
const Land = memo(function Land({ countries }: { countries: Country[] }) {
  return (
    <g aria-hidden strokeLinejoin="round">
      {countries.map((country) => (
        <path
          key={country.code}
          data-key={country.code}
          d={country.path}
          fillRule="evenodd"
          className={cn(NO_DATA_FILL, "stroke-white")}
          strokeWidth={0.75}
          vectorEffect="non-scaling-stroke"
        />
      ))}
    </g>
  );
});

const OUTLINE = {
  // [halo width, line width, line class] in CSS pixels.
  hover: [0, 1.5, "stroke-slate-900"],
  selected: [4.5, 2, "stroke-slate-900"],
  focus: [6, 2.5, "stroke-primary-600"],
} as const;

/** The outline of the hovered, selected or focused country, drawn above every fill. */
function Outline({
  target,
  tone,
  unit,
}: {
  target: { path: string | null; main: string | null; box: Rect } | null;
  tone: keyof typeof OUTLINE;
  unit: number;
}) {
  if (!target) return null;
  const [halo, line, color] = OUTLINE[tone];
  // Hover traces every island; the heavier outlines keep to the large pieces.
  const d = tone === "hover" ? target.path : (target.main ?? target.path);
  if (d) {
    return (
      <>
        {halo > 0 && <path d={d} className="stroke-white" strokeWidth={halo} vectorEffect="non-scaling-stroke" />}
        <path d={d} className={color} strokeWidth={line} vectorEffect="non-scaling-stroke" />
      </>
    );
  }
  const r = (DOT_RADIUS + (tone === "hover" ? 2 : 3.5)) * unit;
  return (
    <>
      {halo > 0 && (
        <circle cx={target.box.x} cy={target.box.y} r={r} className="stroke-white" strokeWidth={halo} vectorEffect="non-scaling-stroke" />
      )}
      <circle cx={target.box.x} cy={target.box.y} r={r} className={color} strokeWidth={line} vectorEffect="non-scaling-stroke" />
    </>
  );
}

function LegendItem({
  swatch,
  label,
  full,
  className,
}: {
  swatch: string;
  label: string;
  full: string;
  className?: string;
}) {
  return (
    <li className={cn("w-11", className)} title={full}>
      <span aria-hidden className={cn("block h-2 rounded-[2px] ring-1 ring-inset ring-slate-900/10", swatch)} />
      <span aria-hidden className="mt-1 block text-11 tabular-nums text-slate-600">
        {label}
      </span>
      <span className="sr-only">{full}</span>
    </li>
  );
}
