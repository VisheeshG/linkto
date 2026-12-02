"use client";

import { useState } from "react";
import toast from "react-hot-toast";
import { Download, FileSpreadsheet, FileText, Loader2 } from "lucide-react";
import { DropdownMenu, buttonClasses, cn } from "@/components/ui";
import type { ClickSource } from "@/lib/click-source";
import type { ReportQuery } from "@/lib/click-report";
import {
  EXCEL_CLICK_ROW_CAP,
  PDF_CLICK_ROW_CAP,
  exportFileName,
  loadNewestClicks,
  saveExcelWorkbook,
  savePdfReport,
  type ExportInput,
} from "@/lib/analytics-export";
import { describeLoadError } from "@/hooks/useClickReport";
import { formatNumber } from "@/lib/format";

export type ExportMenuProps = {
  source: ClickSource;
  /** The query behind the report on screen. */
  query: ReportQuery | null;
  /** Everything except the time the file is made; null while there is no report. */
  input: Omit<ExportInput, "generatedAt"> | null;
  /** File name prefix ("summer-shred-youtube"). */
  exportName: string;
  className?: string;
};

type Kind = "pdf" | "excel";

/**
 * "Export" menu: a PDF report or an Excel workbook built from the report on
 * screen plus the newest click rows. The file libraries are loaded only when
 * a file is made; the button says "Preparing…" until the file is saved.
 */
export function ExportMenu({ source, query, input, exportName, className }: ExportMenuProps) {
  const [busy, setBusy] = useState<{ kind: Kind; rows: number } | null>(null);
  const disabled = !input || !query || busy !== null;

  const run = async (kind: Kind) => {
    if (!input || !query || busy) return;
    setBusy({ kind, rows: 0 });
    try {
      const cap = kind === "excel" ? EXCEL_CLICK_ROW_CAP : PDF_CLICK_ROW_CAP;
      // Only links with clicks in the range need to be read.
      const withClicks = input.report.links.filter((row) => row.clicks > 0).map((row) => row.linkId);
      const clicks = await loadNewestClicks(source, {
        linkIds: withClicks.length > 0 ? withClicks : query.linkIds,
        startDate: query.startDate,
        endDate: query.endDate,
        timeZone: query.timeZone,
        humanOnly: query.humanOnly,
        filters: query.filters,
        cap,
        onProgress: (rows) => setBusy({ kind, rows }),
      });
      const generatedAt = new Date();
      const fileName = exportFileName(exportName, generatedAt, input.report.range.timeZone);
      const full: ExportInput = { ...input, generatedAt };
      if (kind === "excel") await saveExcelWorkbook(full, clicks, fileName);
      else await savePdfReport(full, clicks, fileName);
      toast.success(kind === "excel" ? `Saved ${fileName}.xlsx` : `Saved ${fileName}.pdf`);
    } catch (error) {
      console.error("Export failed:", error);
      toast.error(`Couldn't make the file: ${describeLoadError(error)}`);
    } finally {
      setBusy(null);
    }
  };

  return (
    <DropdownMenu
      label="Export report"
      items={[
        {
          label: "PDF report",
          description: "Summary, every breakdown and the newest 300 clicks",
          icon: FileText,
          onSelect: () => void run("pdf"),
          disabled,
        },
        {
          label: "Excel workbook",
          description: "A sheet per breakdown and up to 50,000 clicks",
          icon: FileSpreadsheet,
          onSelect: () => void run("excel"),
          disabled,
        },
      ]}
      trigger={(props) => (
        <button
          {...props}
          type="button"
          disabled={!input || !query}
          aria-busy={busy !== null || undefined}
          className={buttonClasses({ variant: "secondary", className: cn("min-w-28", className) })}
        >
          {busy ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          ) : (
            <Download className="h-4 w-4" aria-hidden />
          )}
          <span aria-live="polite">
            {busy ? (busy.rows > 0 ? `Preparing… ${formatNumber(busy.rows)}` : "Preparing…") : "Export"}
          </span>
        </button>
      )}
    />
  );
}
