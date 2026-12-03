"use client";

import { memo, useCallback, useDeferredValue, useEffect, useId, useMemo, useRef, useState } from "react";
import { Check, Copy, Plus, QrCode, Search, X } from "lucide-react";
import { Avatar, Button, Input, SegmentedControl, copyText } from "@/components/ui";
import { formatNumber } from "@/lib/format";
import { isValidCreatorHandle } from "@/lib/creator-handles";
import { QrCodeImage, QrDownloadLink, useQrDataUrl } from "./QrCode";
import { TrackingUrl } from "./TrackingUrl";

export type CreatorSort = "recent" | "az";

/** The list gets a search field and a sort switch once it is longer than this. */
export const SEARCH_THRESHOLD = 12;

/**
 * Rows drawn at a time. Reordering a thousand rows at once froze the dialog
 * for most of a second; search finds anyone further down.
 */
const PAGE = 100;

const SORT_OPTIONS: { id: CreatorSort; label: string }[] = [
  { id: "recent", label: "Newest" },
  { id: "az", label: "A to Z" },
];

function QrPanel({
  id,
  handle,
  url,
  fileName,
}: {
  id: string;
  handle: string;
  url: string;
  fileName: string;
}) {
  const { dataUrl, failed } = useQrDataUrl(url);
  return (
    <div
      id={id}
      role="group"
      aria-label={`QR code for ${handle}`}
      className="mt-2 mb-1 flex animate-fade-in gap-3 rounded-lg border border-slate-200 bg-white p-3 sm:ml-[2.125rem] sm:gap-4"
    >
      <QrCodeImage
        dataUrl={dataUrl}
        failed={failed}
        alt={`QR code for ${handle}'s tracking URL`}
        className="h-24 w-24 sm:h-32 sm:w-32"
      />
      <div className="flex min-w-0 flex-1 flex-col items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-mono text-xs leading-5 break-all text-slate-700" translate="no">
            {url}
          </p>
          <p className="mt-1 text-xs leading-5 text-slate-500">
            For posters, packaging and events. Scans count as clicks from{" "}
            <span className="break-all" translate="no">
              {handle}
            </span>
            .
          </p>
        </div>
        <QrDownloadLink dataUrl={dataUrl} fileName={fileName} />
      </div>
    </div>
  );
}

type RowProps = {
  handle: string;
  url: string;
  expanded: boolean;
  qrFileName: string;
  onCopied: (handle: string, ok: boolean) => void;
  onToggleQr: (handle: string) => void;
  onRemove: (handle: string) => void;
};

/**
 * One creator: handle, their URL, Copy, QR and remove. On phones the URL sits
 * under the handle. Memoised, so a list of hundreds only re-renders the rows
 * that changed.
 */
const CreatorRow = memo(function CreatorRow({
  handle,
  url,
  expanded,
  qrFileName,
  onCopied,
  onToggleQr,
  onRemove,
}: RowProps) {
  const [copied, setCopied] = useState(false);
  const panelId = useId();

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1800);
    return () => clearTimeout(timer);
  }, [copied]);

  return (
    <li
      data-creator={handle}
      className="px-4 py-2 transition-colors hover:bg-slate-50 sm:px-6 [contain-intrinsic-size:auto_4.75rem] [content-visibility:auto] sm:[contain-intrinsic-size:auto_3rem]"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 sm:flex-nowrap">
        <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:w-48 sm:flex-none">
          <Avatar name={handle} />
          <span
            className="min-w-0 text-sm leading-5 font-medium break-all text-slate-900 sm:truncate"
            title={handle}
            translate="no"
          >
            {handle}
          </span>
        </div>
        <div className="order-last w-full min-w-0 pl-[2.125rem] sm:order-none sm:w-auto sm:flex-1 sm:pl-0">
          <TrackingUrl url={url} creator={handle} size="sm" />
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          <Button
            variant="secondary"
            size="sm"
            icon={copied ? Check : Copy}
            iconClassName={copied ? "text-emerald-600" : undefined}
            aria-label={`${copied ? "Copied" : "Copy"} URL for ${handle}`}
            onClick={async () => {
              const ok = await copyText(url);
              setCopied(ok);
              onCopied(handle, ok);
            }}
            className="mr-1 w-[5.25rem]"
          >
            {copied ? "Copied" : "Copy"}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            icon={QrCode}
            label={`QR code for ${handle}`}
            aria-expanded={expanded}
            aria-controls={expanded ? panelId : undefined}
            onClick={() => onToggleQr(handle)}
            className={expanded ? "bg-slate-100 text-slate-900" : undefined}
          />
          <Button
            variant="ghost"
            size="sm"
            icon={X}
            label={`Remove ${handle}`}
            data-action="remove"
            onClick={() => onRemove(handle)}
          />
        </div>
      </div>
      {expanded && <QrPanel id={panelId} handle={handle} url={url} fileName={qrFileName} />}
    </li>
  );
});

/**
 * The creators of one link. `creators` arrives already in the chosen order;
 * search (shown from 13 creators up) only narrows what is displayed.
 */
export const CreatorList = memo(function CreatorList({
  creators,
  sort,
  onSortChange,
  urlFor,
  qrFileNameFor,
  onCopied,
  onRemove,
  onAdd,
}: {
  creators: string[];
  sort: CreatorSort;
  onSortChange: (sort: CreatorSort) => void;
  urlFor: (creator: string) => string;
  qrFileNameFor: (creator: string) => string;
  onCopied: (handle: string, ok: boolean) => void;
  /** `focusNext` is the neighbouring row that should receive focus, if any. */
  onRemove: (handle: string, focusNext: string | null) => void;
  /** Adds the handle typed in the search field when it is not in the list. */
  onAdd: (handle: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const headingId = useId();
  const searchable = creators.length > SEARCH_THRESHOLD;
  const needle = useDeferredValue(searchable ? query.trim().replace(/^@+/, "").toLowerCase() : "");

  const matching = useMemo(
    () => (needle ? creators.filter((creator) => creator.toLowerCase().includes(needle)) : creators),
    [creators, needle]
  );
  const [limit, setLimit] = useState(PAGE);
  // A new order or a new search starts from the top again.
  useEffect(() => setLimit(PAGE), [sort, needle]);
  const visible = useMemo(() => matching.slice(0, limit), [matching, limit]);
  const more = matching.length - visible.length;

  const toggleQr = useCallback((handle: string) => {
    setExpanded((current) => (current === handle ? null : handle));
  }, []);

  // Read through a ref so the row callbacks keep their identity (rows are memoised).
  const visibleRef = useRef(visible);
  useEffect(() => {
    visibleRef.current = visible;
  }, [visible]);

  const remove = useCallback(
    (handle: string) => {
      const shown = visibleRef.current;
      const index = shown.indexOf(handle);
      setExpanded((current) => (current === handle ? null : current));
      onRemove(handle, shown[index + 1] ?? shown[index - 1] ?? null);
    },
    [onRemove]
  );

  const typed = query.trim().replace(/^@+/, "");

  return (
    <section aria-labelledby={headingId}>
      <div className="sticky top-0 z-10 flex flex-wrap items-center gap-x-3 gap-y-2 border-y border-slate-100 bg-white px-4 py-2 sm:px-6">
        <h3 id={headingId} className="mr-auto text-13 leading-8 font-medium text-slate-900">
          Creators{" "}
          <span className="ml-0.5 font-normal text-slate-500 tabular-nums">
            {needle ? `${formatNumber(matching.length)} of ${formatNumber(creators.length)}` : formatNumber(creators.length)}
          </span>
        </h3>
        {searchable ? (
          <>
            <SegmentedControl options={SORT_OPTIONS} value={sort} onChange={onSortChange} label="Order" size="sm" />
            <div className="relative order-last w-full sm:order-none sm:w-56">
              <Search
                className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden
              />
              <Input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search creators"
                aria-label="Search creators"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                className="h-8 pl-8"
              />
            </div>
          </>
        ) : (
          <p className="text-xs text-slate-500">Newest first</p>
        )}
      </div>

      {visible.length === 0 ? (
        <div className="flex flex-col items-center gap-3 px-4 py-10 text-center sm:px-6">
          <p className="text-13 text-slate-600">
            No creator in this list matches{" "}
            <span className="font-medium break-all text-slate-900" translate="no">
              {query.trim()}
            </span>
            .
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            {isValidCreatorHandle(typed) && (
              <Button
                variant="secondary"
                size="sm"
                icon={Plus}
                onClick={() => {
                  onAdd(typed);
                  setQuery("");
                }}
                className="max-w-full"
              >
                <span className="truncate">Add {typed}</span>
              </Button>
            )}
            <Button variant="ghost" size="sm" onClick={() => setQuery("")}>
              Clear search
            </Button>
          </div>
        </div>
      ) : (
        <ul className="divide-y divide-slate-100">
          {visible.map((creator) => (
            <CreatorRow
              key={creator}
              handle={creator}
              url={urlFor(creator)}
              expanded={expanded === creator}
              qrFileName={qrFileNameFor(creator)}
              onCopied={onCopied}
              onToggleQr={toggleQr}
              onRemove={remove}
            />
          ))}
        </ul>
      )}
      {more > 0 && (
        <div className="border-t border-slate-100 px-4 py-3 text-center sm:px-6">
          <Button variant="ghost" size="sm" onClick={() => setLimit((n) => n + PAGE)}>
            Show {formatNumber(Math.min(PAGE, more))} more
            <span className="text-slate-500">of {formatNumber(more)}</span>
          </Button>
        </div>
      )}
    </section>
  );
});
