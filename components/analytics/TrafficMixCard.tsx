import { Card, CardHeader, cn } from "@/components/ui";
import { SegmentedBar } from "@/components/charts";
import type { ClickReport } from "@/lib/click-report";
import { TRAFFIC_TYPE_LABELS, TRAFFIC_TYPES } from "@/lib/bot-detection";
import { formatNumber, formatShare } from "@/lib/format";

/**
 * Traffic quality: every click in the range split into human, bots and link
 * previews, cloud / datacenter and suspicious, then why clicks were flagged.
 * Always counts ALL traffic, whatever the "Hide bots" switch says.
 */
export function TrafficMixCard({
  traffic,
  wide = false,
  className,
}: {
  traffic: ClickReport["traffic"];
  /** Bar and reasons side by side (for a full-width card). */
  wide?: boolean;
  className?: string;
}) {
  const flagged = traffic.total - traffic.human;
  return (
    <Card className={cn("print-avoid-break", className)}>
      <CardHeader
        title="Traffic quality"
        description={
          traffic.total > 0
            ? `${formatShare(traffic.human, traffic.total)} of all clicks came from people. Counts every click, whether or not bots are hidden.`
            : "Counts every click, whether or not bots are hidden."
        }
      />
      <div className={cn(wide && "lg:grid lg:grid-cols-2 lg:gap-8")}>
        <SegmentedBar
          label="Traffic quality"
          segments={TRAFFIC_TYPES.map((type) => ({
            key: type,
            label: TRAFFIC_TYPE_LABELS[type],
            value: traffic[type],
            color: `var(--traffic-${type})`,
          }))}
        />
        <div className={cn("mt-5 border-t border-slate-100 pt-4", wide && "lg:mt-0 lg:border-t-0 lg:pt-0")}>
          <h3 className="mb-2 text-xs font-medium text-slate-500">Why clicks were flagged</h3>
          {traffic.reasons.length === 0 ? (
            <p className="text-13 text-slate-500">
              {flagged > 0 ? "No reason was recorded for the flagged clicks." : "No click was flagged in this range."}
            </p>
          ) : (
            <ul className="space-y-1.5">
              {traffic.reasons.map((reason) => (
                <li key={reason.label} className="flex items-baseline justify-between gap-3 text-13">
                  <span className="min-w-0 truncate text-slate-700" title={reason.label}>
                    {reason.label}
                  </span>
                  <span className="shrink-0 tabular-nums text-slate-900">{formatNumber(reason.clicks)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </Card>
  );
}
