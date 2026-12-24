import { cn } from "@/components/ui/cn";
import { sanitizeValue } from "@/lib/chart-scale";
import { formatNumber, formatShare } from "@/lib/format";

export type FunnelStep = {
  key: string;
  /** Plural noun, capitalised: "Clicks", "Visits", "Signups", "Purchases". */
  label: string;
  value: number;
  /** Quiet note after the label, e.g. "tracked by the pixel". */
  hint?: string;
};

export type FunnelChartProps = {
  /** In funnel order, first step first. Built for four; more reuse the darkest tone. */
  steps: FunnelStep[];
  formatValue?: (value: number) => string;
  /** Names the funnel for assistive tech. Default "Conversion funnel". */
  label?: string;
  className?: string;
};

const TONES = ["var(--funnel-1)", "var(--funnel-2)", "var(--funnel-3)", "var(--funnel-4)"];

/**
 * Steps of a funnel as horizontal bars on one baseline, lighter to darker as
 * visitors get closer to buying. Each step shows its value and how much of
 * the first and of the previous step reached it; when there is nothing to
 * divide by it shows "—" rather than 0%.
 *
 * Everything is text in an ordered list, so it needs no separate table view.
 * A server component: no state, no measuring.
 */
export function FunnelChart({
  steps,
  formatValue = formatNumber,
  label = "Conversion funnel",
  className,
}: FunnelChartProps) {
  const rows = steps.map((step) => ({ ...step, value: sanitizeValue(step.value) }));
  const max = rows.reduce((m, row) => Math.max(m, row.value), 0);
  const first = rows[0];

  return (
    <ol aria-label={label} className={cn("min-w-0 space-y-4", className)}>
      {rows.map((row, i) => {
        const previous = i > 0 ? rows[i - 1] : null;
        const rates: string[] = [];
        if (previous && first) {
          rates.push(`${formatShare(row.value, first.value, { precise: true })} of ${first.label.toLowerCase()}`);
          if (previous !== first) {
            rates.push(
              `${formatShare(row.value, previous.value, { precise: true })} of ${previous.label.toLowerCase()}`
            );
          }
        }
        return (
          <li key={row.key} className="min-w-0">
            <div className="flex items-baseline justify-between gap-3">
              <p className="min-w-0 text-13 text-slate-500">
                <span className="font-medium text-slate-900">{row.label}</span>
                {row.hint && <span> · {row.hint}</span>}
              </p>
              <p className="shrink-0 text-sm font-semibold tabular-nums text-slate-900">{formatValue(row.value)}</p>
            </div>
            <div aria-hidden className="mt-1.5 h-3">
              {row.value > 0 && max > 0 && (
                <div
                  className="print-exact h-full min-w-[3px] rounded-r-[4px]"
                  style={{ width: `${(row.value / max) * 100}%`, background: TONES[Math.min(i, TONES.length - 1)] }}
                />
              )}
            </div>
            {rates.length > 0 && <p className="mt-1.5 text-xs leading-4 text-slate-500">{rates.join(" · ")}</p>}
          </li>
        );
      })}
    </ol>
  );
}
