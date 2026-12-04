import { Check, Minus, X } from "lucide-react";
import { LogoMark } from "@/components/BrandLogo";
import { cn } from "@/components/ui/cn";
import { marketingContainer } from "@/components/marketing/layout";
import { SectionHeader } from "./SectionHeader";
import { COMPARISON_COLUMNS, COMPARISON_ROWS, type ComparisonValue } from "./landing-data";

const LEVEL = {
  yes: { icon: Check, className: "text-slate-900", label: "Yes" },
  partly: { icon: Minus, className: "text-slate-500", label: "Partly" },
  no: { icon: X, className: "text-slate-500", label: "No" },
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

const LAST = COMPARISON_ROWS.length - 1;

/**
 * Linkto against the two usual workarounds. On wide screens a ruled table
 * straight on the page, with Linkto's column lifted onto white; below that,
 * one ruled block per feature.
 */
export function Comparison() {
  return (
    <section id="compare" aria-labelledby="compare-title" className="py-16 sm:py-20">
      <div className={marketingContainer}>
        <SectionHeader id="compare-title" title="Why not a link shortener and a spreadsheet?">
          A basic shortener counts clicks. A spreadsheet holds what you typed into it. Linkto follows the click to
          the sale.
        </SectionHeader>

        {/* Wide screens. Separate borders so Linkto's column can have rounded ends. */}
        <table className="mt-14 hidden w-full table-fixed border-separate border-spacing-0 text-sm lg:table">
          <caption className="sr-only">Linkto compared with a basic link shortener and a UTM spreadsheet</caption>
          <colgroup>
            <col className="w-[30%]" />
            <col className="w-[25%]" />
            <col />
            <col />
          </colgroup>
          <thead>
            <tr>
              <th scope="col" className="py-4 pr-6 text-left font-medium">
                <span className="sr-only">Feature</span>
              </th>
              {COMPARISON_COLUMNS.map((col, i) => (
                <th
                  key={col}
                  scope="col"
                  className={cn(
                    "px-6 py-4 text-left",
                    i === 0
                      ? "rounded-t-2xl border-x border-t border-slate-200 bg-white font-semibold text-slate-900"
                      : "font-medium text-slate-500"
                  )}
                >
                  {/* One fixed line box in every header cell, so the logo cannot lift Linkto's label. */}
                  <span className="flex h-6 items-center gap-2">
                    {i === 0 && <LogoMark size={20} />}
                    {col}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {COMPARISON_ROWS.map((row, r) => (
              <tr key={row.feature}>
                <th
                  scope="row"
                  className="border-t border-slate-200 py-4 pr-6 text-left align-top font-medium text-slate-900"
                >
                  {row.feature}
                </th>
                {row.values.map((v, i) => (
                  <td
                    key={i}
                    className={cn(
                      "border-t border-slate-200 px-6 py-4 align-top",
                      i === 0 && "border-x bg-white",
                      i === 0 && r === LAST && "rounded-b-2xl border-b"
                    )}
                  >
                    <Value value={v} ours={i === 0} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>

        {/* Phones and tablets: one block per feature, on hairlines; two columns on tablets. */}
        <ul className="mt-10 grid border-b border-slate-200 sm:mt-14 md:grid-cols-2 md:gap-x-10 lg:hidden">
          {COMPARISON_ROWS.map((row) => (
            <li key={row.feature} className="border-t border-slate-200 py-5">
              <h3 className="text-[15px] font-semibold text-slate-900">{row.feature}</h3>
              {/* The names take the width of the longest one, so "Basic link shortener" keeps to one line. */}
              <dl className="mt-3 grid grid-cols-[max-content_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-sm">
                {row.values.map((v, i) => (
                  <div key={i} className="col-span-2 grid grid-cols-subgrid">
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
