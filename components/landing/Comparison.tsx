import { Check, Minus, X } from "lucide-react";
import { LogoMark } from "@/components/BrandLogo";
import { cn } from "@/components/ui/cn";
import { marketingContainer } from "@/components/marketing/layout";
import { SectionHeader } from "./SectionHeader";
import { COMPARISON_COLUMNS, COMPARISON_ROWS, type ComparisonValue } from "./landing-data";

const LEVEL = {
  yes: { icon: Check, className: "text-slate-900", label: "Yes" },
  partly: { icon: Minus, className: "text-slate-400", label: "Partly" },
  no: { icon: X, className: "text-slate-400", label: "No" },
} as const;

function Value({ value, ours = false }: { value: ComparisonValue; ours?: boolean }) {
  const level = LEVEL[value.level];
  const Icon = level.icon;
  return (
    <span className="flex items-start gap-2.5">
      <Icon className={cn("mt-0.5 h-4 w-4 shrink-0", level.className)} strokeWidth={ours ? 2.25 : 2} aria-hidden />
      <span className={ours ? "font-medium text-slate-900" : "text-slate-600"}>
        <span className="sr-only">{level.label}: </span>
        {value.text}
      </span>
    </span>
  );
}

function ColumnName({ index }: { index: number }) {
  if (index > 0) return <>{COMPARISON_COLUMNS[index]}</>;
  return (
    <span className="inline-flex items-center gap-2">
      <LogoMark size={20} />
      {COMPARISON_COLUMNS[0]}
    </span>
  );
}

export function Comparison() {
  return (
    <section id="compare" aria-labelledby="compare-title" className="scroll-mt-16 py-14 sm:py-20">
      <div className={marketingContainer}>
        <SectionHeader id="compare-title" title="Why not a link shortener and a spreadsheet?">
          A shortener counts clicks. A spreadsheet holds what you typed into it. Linkto follows the click to the
          sale.
        </SectionHeader>

        {/* Tablets and up: a table. */}
        <div className="mt-10 hidden overflow-hidden rounded-2xl border border-slate-200 bg-white sm:mt-14 md:block">
          <table className="w-full table-fixed text-sm">
            <caption className="sr-only">Linkto compared with a link shortener and a UTM spreadsheet</caption>
            <colgroup>
              <col className="w-[31%]" />
              <col className="w-[23%] bg-slate-50/80" />
              <col />
              <col />
            </colgroup>
            <thead>
              <tr className="border-b border-slate-200 text-left">
                <th scope="col" className="px-6 py-4 font-medium">
                  <span className="sr-only">Feature</span>
                </th>
                {COMPARISON_COLUMNS.map((col, i) => (
                  <th
                    key={col}
                    scope="col"
                    className={cn("px-6 py-4", i === 0 ? "font-semibold text-slate-900" : "font-medium text-slate-500")}
                  >
                    <ColumnName index={i} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {COMPARISON_ROWS.map((row) => (
                <tr key={row.feature}>
                  <th scope="row" className="px-6 py-4 text-left align-top font-medium text-slate-900">
                    {row.feature}
                  </th>
                  {row.values.map((v, i) => (
                    <td key={i} className="px-6 py-4 align-top">
                      <Value value={v} ours={i === 0} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Phones: one row per feature, on one surface. */}
        <ul className="mt-10 divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200 bg-white md:hidden">
          {COMPARISON_ROWS.map((row) => (
            <li key={row.feature} className="p-5">
              <h3 className="text-[15px] font-semibold text-slate-900">{row.feature}</h3>
              <dl className="mt-3 space-y-2 text-sm">
                {row.values.map((v, i) => (
                  <div key={i} className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-3">
                    <dt className={i === 0 ? "font-medium text-slate-900" : "text-slate-500"}>{COMPARISON_COLUMNS[i]}</dt>
                    <dd>
                      <Value value={v} ours={i === 0} />
                    </dd>
                  </div>
                ))}
              </dl>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
