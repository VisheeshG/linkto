import {
  ArrowDown,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ListFilter,
  Plus,
  RefreshCw,
  Search,
  Share2,
} from "lucide-react";
import { LogoMark } from "@/components/BrandLogo";
import { Avatar } from "@/components/ui/Avatar";
import { Sparkline } from "@/components/ui/Sparkline";
import { cn } from "@/components/ui/cn";
import { formatDay, formatNumber } from "@/lib/format";
import { EXAMPLE_CREATORS, EXAMPLE_DAILY_CLICKS, EXAMPLE_FIRST_DAY, EXAMPLE_TOTALS } from "./landing-data";

const rupees = (value: number) => `₹${formatNumber(value)}`;

/** A control drawn as it looks in the app (not interactive: the whole visual is a picture). */
function Control({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-13 font-medium text-slate-800 shadow-xs",
        className
      )}
    >
      {children}
    </span>
  );
}

function AppBar() {
  return (
    <div className="flex h-12 items-center gap-2 border-b border-slate-200/80 bg-white px-3 @3xl:h-14 @3xl:px-6">
      <LogoMark size={24} />
      <span className="hidden text-[15px] font-semibold tracking-tight text-slate-900 @5xl:inline">Linkto</span>
      <ol className="hidden min-w-0 items-center text-13 @xl:flex">
        {["Dashboard", "Acme"].map((crumb) => (
          <li key={crumb} className="flex items-center text-slate-500">
            <span className="mx-1.5 text-slate-300">/</span>
            {crumb}
          </li>
        ))}
        <li className="flex items-center font-medium text-slate-900">
          <span className="mx-1.5 font-normal text-slate-300">/</span>
          Diwali sale
        </li>
      </ol>
      <span className="flex items-center gap-0.5 text-13 font-medium text-slate-700 @xl:hidden">
        <ChevronLeft className="h-4 w-4" />
        Acme
      </span>
      <div className="ml-auto flex items-center gap-1.5">
        <span className="hidden rounded-md bg-slate-100 px-2.5 py-1.5 text-13 font-medium text-slate-900 @5xl:inline">
          Dashboard
        </span>
        <span className="hidden px-2.5 py-1.5 text-13 font-medium text-slate-600 @5xl:inline">Conversion tracking</span>
        <span className="mx-1 hidden h-8 w-52 items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 text-13 text-slate-500 @3xl:flex">
          <Search className="h-3.5 w-3.5" />
          Search…
          <span className="ml-auto rounded border border-slate-200 px-1 font-sans text-[10px] font-medium leading-4 text-slate-500">
            Ctrl K
          </span>
        </span>
        {/* The brand's own account: not one of the example creators. */}
        <Avatar name="Neha" size="md" />
      </div>
    </div>
  );
}

const KPIS = [
  {
    label: "Genuine clicks",
    value: formatNumber(EXAMPLE_TOTALS.clicks),
    hint: `of ${formatNumber(EXAMPLE_TOTALS.allClicks)} incl. bots`,
    trend: EXAMPLE_DAILY_CLICKS,
  },
  { label: "Unique visitors", value: formatNumber(EXAMPLE_TOTALS.visitors), hint: "1.3 clicks each" },
  {
    label: "Purchases",
    value: formatNumber(EXAMPLE_TOTALS.purchases),
    hint: `${formatNumber(EXAMPLE_TOTALS.signups)} signups`,
  },
  { label: "Revenue", value: rupees(EXAMPLE_TOTALS.revenue), hint: `across ${EXAMPLE_CREATORS.length} creators` },
] as const;

function Kpis() {
  return (
    <div className="mt-4 overflow-hidden rounded-xl border border-slate-200 bg-white">
      {/* Each cell draws its right and bottom hairline; the outer ones are clipped (as StatGroup). */}
      <div className="-mb-px -mr-px grid grid-cols-2 @2xl:grid-cols-4">
        {KPIS.map((kpi) => (
          <div key={kpi.label} className="min-w-0 border-b border-r border-slate-200 px-3.5 py-3 @3xl:px-5 @3xl:py-4">
            <p className="truncate text-13 font-medium text-slate-500">{kpi.label}</p>
            <div className="mt-1 flex items-center justify-between gap-3">
              <p className="truncate text-xl font-semibold leading-8 tracking-tight text-slate-900 @3xl:text-2xl">
                {kpi.value}
              </p>
              {"trend" in kpi && <Sparkline data={kpi.trend} className="hidden h-8 w-20 shrink-0 @5xl:block" />}
            </div>
            <p className="mt-0.5 truncate text-xs text-slate-500">{kpi.hint}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

/** The busiest day, shown as the app shows a column under the pointer. */
const PEAK = EXAMPLE_DAILY_CLICKS.indexOf(Math.max(...EXAMPLE_DAILY_CLICKS));
const dayKey = (offset: number) => {
  const [y, m, d] = EXAMPLE_FIRST_DAY.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + offset)).toISOString().slice(0, 10);
};

/**
 * Genuine clicks per day as columns on a hairline grid, frozen the way the
 * app's chart looks while the pointer rests on the busiest day: that column
 * full strength over a light band, the others lighter, and its tooltip.
 */
function ClicksCard() {
  const days = EXAMPLE_DAILY_CLICKS.length;
  const top = Math.ceil(Math.max(...EXAMPLE_DAILY_CLICKS) / 300) * 300;
  const ticks = [top, top / 2, 0];
  /**
   * Where a value sits, from the top of the plot: the same box for gridlines,
   * bars and labels. Lines hang from that point (no half-pixel shift, so they
   * stay crisp; the baseline runs just under the bars), labels centre on it.
   */
  const y = (value: number) => `${(1 - value / top) * 100}%`;
  return (
    <div className="hidden min-w-0 flex-col rounded-xl border border-slate-200 bg-white p-4 @xl:flex @3xl:p-5">
      <p className="text-sm font-semibold text-slate-900">Clicks over time</p>
      <p className="text-13 text-slate-500">Genuine clicks, bots hidden</p>
      <div className="mt-5 flex flex-1 gap-2 pt-2">
        {/* Each label centred on its gridline. The hidden copy of the widest one sizes the column. */}
        <div className="relative shrink-0 text-right text-11 tabular-nums text-slate-500">
          <span className="invisible block">{formatNumber(top)}</span>
          <div className="absolute inset-x-0 bottom-5 top-0">
            {ticks.map((t) => (
              <span key={t} className="absolute right-0 -translate-y-1/2" style={{ top: y(t) }}>
                {formatNumber(t)}
              </span>
            ))}
          </div>
        </div>
        <div className="relative min-h-36 flex-1">
          <div className="absolute inset-x-0 bottom-5 top-0">
            {ticks.map((t) => (
              <span
                key={t}
                className={cn("absolute inset-x-0 h-px", t === 0 ? "bg-slate-300" : "bg-slate-200/80")}
                style={{ top: y(t) }}
              />
            ))}
          </div>
          <div className="absolute inset-x-0 bottom-5 top-0 flex items-end">
            {EXAMPLE_DAILY_CLICKS.map((v, i) => (
              <span
                key={i}
                className={cn("flex h-full flex-1 items-end justify-center px-px @2xl:px-0.5", i === PEAK && "bg-slate-100")}
              >
                <span
                  className="w-full max-w-[12px] rounded-t-[3px]"
                  style={{
                    height: `${(v / top) * 100}%`,
                    background: "var(--chart-1)",
                    opacity: i === PEAK ? 1 : 0.45,
                  }}
                />
              </span>
            ))}
          </div>
          <div
            className="absolute top-1 rounded-lg bg-white px-2.5 py-2 shadow-pop"
            style={{ left: `calc(${((PEAK + 1) / days) * 100}% + 6px)` }}
          >
            <p className="whitespace-nowrap text-sm font-semibold leading-5 tabular-nums text-slate-900">
              {formatNumber(EXAMPLE_DAILY_CLICKS[PEAK])} <span className="text-xs font-normal text-slate-500">clicks</span>
            </p>
            <p className="whitespace-nowrap text-xs leading-4 text-slate-500">
              {formatDay(dayKey(PEAK), { weekday: true, year: false })}
            </p>
          </div>
          <div className="absolute inset-x-0 bottom-0 flex justify-between text-11 tabular-nums text-slate-500">
            <span>{formatDay(dayKey(0), { year: false })}</span>
            <span>{formatDay(dayKey(Math.floor(days / 2)), { year: false })}</span>
            <span>{formatDay(dayKey(days - 1), { year: false })}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Creators ranked by revenue, as in the app's tables; narrow cards keep purchases and revenue. */
function CreatorsCard() {
  return (
    <div className="@container min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="px-4 pb-3 pt-4 @lg:px-5">
        <p className="text-sm font-semibold text-slate-900">Creators</p>
        <p className="text-13 text-slate-500">Clicks through to revenue, per creator</p>
      </div>
      <table className="w-full table-fixed text-13 tabular-nums">
        <thead>
          <tr className="border-y border-slate-100 bg-slate-50 text-xs text-slate-500">
            <th className="w-[40%] py-2 pl-4 text-left font-medium @lg:w-[30%] @lg:pl-5">Creator</th>
            <th className="hidden px-2 py-2 text-right font-medium @lg:table-cell">Clicks</th>
            <th className="hidden px-2 py-2 text-right font-medium @lg:table-cell">Signups</th>
            <th className="px-2 py-2 text-right font-medium">Purchases</th>
            <th className="py-2 pl-2 pr-4 text-right font-medium text-slate-700 @lg:pr-5">
              <span className="inline-flex items-center gap-0.5">
                <ArrowDown className="h-3 w-3" />
                Revenue
              </span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {EXAMPLE_CREATORS.map((c, i) => (
            // Phones keep the top three, as a ranked list cut to fit. The test is the whole picture's width
            // (`hero`), not this card's: beside the chart on wide screens the card is narrow but needs all five.
            <tr key={c.handle} className={i > 2 ? "hidden @xl/hero:table-row" : undefined}>
              <td className="py-2.5 pl-4 pr-2 @lg:pl-5">
                <span className="flex min-w-0 items-center gap-2 font-medium text-slate-900">
                  <Avatar name={c.handle} size="xs" />
                  <span className="truncate">{c.handle}</span>
                </span>
              </td>
              <td className="hidden px-2 py-2.5 text-right text-slate-700 @lg:table-cell">{formatNumber(c.clicks)}</td>
              <td className="hidden px-2 py-2.5 text-right text-slate-700 @lg:table-cell">{formatNumber(c.signups)}</td>
              <td className="px-2 py-2.5 text-right text-slate-700">{formatNumber(c.purchases)}</td>
              <td className="py-2.5 pl-2 pr-4 text-right font-medium text-slate-900 @lg:pr-5">{rupees(c.revenue)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * The hero's centrepiece: a campaign page as it looks in the app (header,
 * filters, KPI row, clicks over time, creators ranked by revenue). Static and
 * hidden from assistive tech; the caption describes it. It lays itself out by
 * its own width, the way the app does at that size.
 *
 * It sits on the page's cyan field, which starts just under its app bar and
 * runs on under the caption, so only the app bar rests on the canvas and the
 * field shows in the first screen of a laptop or phone. The figure is a grid
 * of three rows (the app bar, the rest of the picture, the caption) and the
 * picture spans the first two as a subgrid, so the field's top edge meets the
 * app bar's bottom hairline at every width, whatever the picture's height.
 */
export function HeroDashboard() {
  return (
    <figure className="m-0 grid grid-cols-1 grid-rows-[auto_auto_auto]">
      {/* The cyan field, out to both page edges: behind the picture below its app bar and under the caption. */}
      <div aria-hidden className="bleed-brand-field relative col-start-1 row-span-2 row-start-2" />
      {/*
        The picture's shadow on the cyan, in the cyan's own dark: a box the size of the picture below its app bar,
        clipped at the field's top edge so it never spills onto the canvas above.
      */}
      <div
        aria-hidden
        className="relative col-start-1 row-start-2 rounded-b-xl shadow-showcase-field [clip-path:inset(0_-6rem_-6rem_-6rem)] sm:rounded-b-2xl"
      />
      {/*
        Each half is its own `hero` container, the picture's full width: containment on the subgrid itself would
        turn it back into an independent grid.
      */}
      <div
        aria-hidden
        className="relative col-start-1 row-span-2 row-start-1 grid select-none grid-rows-subgrid overflow-hidden rounded-xl bg-slate-50 text-left ring-1 ring-slate-900/10 sm:rounded-2xl"
      >
        <div className="@container/hero">
          <AppBar />
        </div>

        <div className="@container/hero">
          <div className="px-3.5 pb-4 pt-4 @3xl:px-8 @3xl:pb-8 @3xl:pt-7">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                {/* Narrow cards already name the brand in the back link above. */}
                <p className="hidden text-13 font-medium text-primary-700 @xl:block">Acme</p>
                <p className="mt-0.5 text-xl font-semibold tracking-tight text-slate-900 @3xl:text-2xl">Diwali sale</p>
                <p className="mt-1 hidden text-sm text-slate-600 @2xl:block">Festive launch with five creators.</p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Control className="hidden h-9 px-3.5 text-sm @2xl:inline-flex">
                  <Share2 className="h-4 w-4 text-slate-500" />
                  Share report
                </Control>
                <span className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-slate-900 px-3 text-13 font-medium text-white @2xl:h-9 @2xl:px-3.5 @2xl:text-sm">
                  <Plus className="h-4 w-4" />
                  New link
                </span>
              </div>
            </div>

            <div className="mt-4 flex items-center gap-2 @3xl:mt-6">
              <Control>
                <CalendarDays className="h-3.5 w-3.5 text-slate-500" />
                Last 30 days
                <ChevronDown className="h-3.5 w-3.5 text-slate-500" />
              </Control>
              <Control className="hidden @lg:inline-flex">
                <ListFilter className="h-3.5 w-3.5 text-slate-500" />
                Filter
              </Control>
              <span className="ml-auto hidden items-center gap-1.5 text-xs text-slate-500 @3xl:inline-flex">
                Updated just now
                <RefreshCw className="h-3 w-3" />
              </span>
              <span className="ml-auto flex items-center gap-2 @3xl:ml-3">
                <span className="relative h-5 w-9 shrink-0 rounded-full bg-slate-900">
                  <span className="absolute right-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow-xs" />
                </span>
                <span className="leading-4">
                  <span className="block text-13 font-medium text-slate-900">Hide bots</span>
                  <span className="block text-11 text-slate-500">{formatNumber(EXAMPLE_TOTALS.hidden)} hidden</span>
                </span>
              </span>
            </div>

            <Kpis />

            <div className="mt-4 grid gap-4 @4xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
              <ClicksCard />
              <CreatorsCard />
            </div>
          </div>
        </div>
      </div>
      {/* `on-brand-field`: laid over the field from outside it, so it takes the field's selection and focus colours. */}
      <figcaption className="on-brand-field relative col-start-1 row-start-3 text-pretty pb-12 pt-5 text-xs text-slate-900 sm:pb-16">
        <span className="sr-only">
          A campaign page in Linkto: genuine clicks, unique visitors, purchases and revenue, clicks per day, and
          five creators ranked by revenue.{" "}
        </span>
        An example campaign. All numbers on this page are illustrative.
      </figcaption>
    </figure>
  );
}
