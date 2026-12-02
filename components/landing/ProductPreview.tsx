import { Avatar } from "@/components/ui/Avatar";
import { Stat, StatGroup } from "@/components/ui/Stat";
import { cn } from "@/components/ui/cn";
import { formatNumber } from "@/lib/format";
import { EXAMPLE_CREATORS, EXAMPLE_DAILY_CLICKS, EXAMPLE_TOTALS } from "./landing-data";

const rupees = (value: number) => `₹${formatNumber(value)}`;

/** Browser window frame around a static picture of the app. */
export function BrowserFrame({
  url,
  children,
  className,
}: {
  url: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "overflow-hidden rounded-xl border border-slate-200 bg-white shadow-dialog ring-1 ring-black/5",
        className
      )}
    >
      <div className="flex items-center gap-3 border-b border-slate-200 bg-slate-50 px-3 py-2">
        <span className="flex gap-1.5" aria-hidden>
          <i className="h-2.5 w-2.5 rounded-full bg-slate-300" />
          <i className="h-2.5 w-2.5 rounded-full bg-slate-300" />
          <i className="h-2.5 w-2.5 rounded-full bg-slate-300" />
        </span>
        <span className="mx-auto w-full max-w-sm truncate rounded-md bg-white px-3 py-1 text-center font-mono text-xs text-slate-500 ring-1 ring-slate-200">
          {url}
        </span>
        <span className="w-[42px]" aria-hidden />
      </div>
      {children}
    </div>
  );
}

/** "Example data" chip: every illustrative number on the page wears one. */
export function ExampleLabel({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-md bg-amber-50 px-1.5 py-0.5 text-xs font-medium text-amber-800 ring-1 ring-inset ring-amber-200",
        className
      )}
    >
      Example data
    </span>
  );
}

/** Clicks per day as thin bars on a hairline grid (no client JavaScript). */
function ClicksChart() {
  const max = Math.max(...EXAMPLE_DAILY_CLICKS);
  const top = Math.ceil(max / 100) * 100;
  const ticks = [top, top / 2, 0];
  return (
    <div className="flex gap-2" aria-hidden>
      <div className="flex h-36 flex-col justify-between pb-5 text-right text-11 tabular-nums text-slate-500 sm:h-44">
        {ticks.map((t) => (
          <span key={t} className="-translate-y-1/2 first:translate-y-0 last:translate-y-1/2">
            {formatNumber(t)}
          </span>
        ))}
      </div>
      <div className="relative flex-1">
        <div className="absolute inset-x-0 bottom-5 top-0 flex flex-col justify-between">
          {ticks.map((t) => (
            <span key={t} className="h-px bg-slate-200" />
          ))}
        </div>
        <div className="relative flex h-36 items-end gap-[3px] pb-5 sm:h-44 sm:gap-1">
          {EXAMPLE_DAILY_CLICKS.map((v, i) => (
            <span
              key={i}
              className="relative flex h-full flex-1 items-end justify-center"
            >
              <span
                className="w-full max-w-[14px] rounded-t-[3px]"
                style={{ height: `${(v / top) * 100}%`, background: "var(--chart-1)" }}
              />
            </span>
          ))}
        </div>
        <div className="absolute inset-x-0 bottom-0 flex justify-between text-11 text-slate-500">
          <span>3 Nov</span>
          <span>17 Nov</span>
          <span>2 Dec</span>
        </div>
      </div>
    </div>
  );
}

/**
 * A static, light rendering of a campaign page in the app: KPI row, clicks
 * over time and the creator leaderboard. Illustrative numbers, labelled.
 */
export function ProductPreview() {
  const best = Math.max(...EXAMPLE_DAILY_CLICKS);
  return (
    <figure className="m-0">
      <BrowserFrame url="linkto.in/dashboard">
        <div className="bg-slate-50 p-3 text-left sm:p-6">
          <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
            <div className="min-w-0">
              <p className="text-13 text-slate-500">Acme</p>
              <p className="text-lg font-semibold tracking-tight text-slate-900 sm:text-xl">Diwali sale</p>
            </div>
            <div className="flex items-center gap-2">
              <ExampleLabel />
              <span className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-13 font-medium text-slate-700 shadow-xs">
                Last 30 days
              </span>
            </div>
          </div>

          <StatGroup columns={4} className="mt-4">
            <Stat
              label="Genuine clicks"
              value={EXAMPLE_TOTALS.clicks}
              hint={`of ${formatNumber(EXAMPLE_TOTALS.allClicks)} incl. bots`}
            />
            <Stat label="Unique visitors" value={EXAMPLE_TOTALS.visitors} />
            <Stat label="Signups" value={EXAMPLE_TOTALS.signups} hint={`${EXAMPLE_TOTALS.purchases} purchases`} />
            <Stat label="Revenue" value={rupees(EXAMPLE_TOTALS.revenue)} hint="across 3 creators" />
          </StatGroup>

          <div className="mt-3 grid gap-3 sm:mt-4 sm:gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-card sm:p-5">
              <p className="text-sm font-semibold text-slate-900">Genuine clicks per day</p>
              <p className="mb-4 text-xs text-slate-500">Busiest day: {formatNumber(best)} clicks</p>
              <ClicksChart />
            </div>
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-card">
              <p className="px-4 pb-3 pt-4 text-sm font-semibold text-slate-900 sm:px-5">Creators</p>
              <table className="w-full text-13">
                <caption className="sr-only">Example data: results per creator in the Diwali sale campaign</caption>
                <thead>
                  <tr className="bg-slate-50 text-xs font-medium text-slate-500">
                    <th scope="col" className="px-4 py-2 text-left font-medium sm:pl-5">
                      Creator
                    </th>
                    <th scope="col" className="px-2 py-2 text-right font-medium">
                      Clicks
                    </th>
                    <th scope="col" className="px-2 py-2 text-right font-medium">
                      Signups
                    </th>
                    <th scope="col" className="hidden px-2 py-2 text-right font-medium sm:table-cell">
                      Purchases
                    </th>
                    <th scope="col" className="px-4 py-2 text-right font-medium sm:pr-5">
                      Revenue
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  {EXAMPLE_CREATORS.map((c) => (
                    <tr key={c.handle}>
                      <th scope="row" className="px-4 py-2.5 text-left font-medium text-slate-900 sm:pl-5">
                        <span className="flex items-center gap-2">
                          <Avatar name={c.handle} size="xs" />
                          {c.handle}
                        </span>
                      </th>
                      <td className="px-2 py-2.5 text-right text-slate-700">{formatNumber(c.clicks)}</td>
                      <td className="px-2 py-2.5 text-right text-slate-700">{formatNumber(c.signups)}</td>
                      <td className="hidden px-2 py-2.5 text-right text-slate-700 sm:table-cell">
                        {formatNumber(c.purchases)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-medium text-slate-900 sm:pr-5">
                        {rupees(c.revenue)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </BrowserFrame>
      <figcaption className="sr-only">
        Example data: a campaign page in Linkto with genuine clicks, unique visitors, signups and
        revenue, clicks per day, and results per creator.
      </figcaption>
    </figure>
  );
}
