"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowRight, Check, Copy, Download, Plus } from "lucide-react";
import { Avatar, Button, ConfirmDialog, Dialog, Skeleton, copyText } from "@/components/ui";
import { formatCount, formatNumber } from "@/lib/format";
import type { Link } from "@/lib/supabase";
import {
  MAX_CREATORS_PER_LINK,
  addCreatorHandles,
  buildCreatorUrl,
  creatorLinksFileName,
  creatorLinksToCsv,
  creatorLinksToTsv,
  creatorListStore,
  describeAddResult,
  isValidCreatorHandle,
  parseCreatorHandles,
  type InvalidCreatorEntry,
} from "@/lib/creator-handles";
import { AddCreatorsField, NotAddedList, type AddCreatorsFieldHandle } from "./AddCreatorsField";
import { CreatorList, type CreatorSort } from "./CreatorList";
import { SubmissionPicker } from "./SubmissionPicker";
import { TrackingUrl } from "./TrackingUrl";

export type CreatorLinksDialogProps = {
  open: boolean;
  onClose: () => void;
  link: Pick<Link, "id" | "link_title" | "short_code" | "include_submission_in_url" | "platform">;
  projectSlug: string;
  brandSlug?: string | null;
  /** Defaults to window.location.origin. */
  baseUrl?: string;
  /** Handles already seen in click data; offered as one-click additions. */
  knownCreators?: string[];
};

const MAX_SUGGESTIONS = 12;
/** One collator for the whole sort: localeCompare with options builds one per comparison. */
const byHandle = new Intl.Collator("en", { sensitivity: "base", numeric: true });
const FOCUS_FIELD = "field";
const EXAMPLE_PASTE = ["@asha.cooks", "vish_fit, rohan", "instagram.com/meera.bakes"];
const EXAMPLE_HANDLES = ["asha.cooks", "vish_fit", "rohan", "meera.bakes"];

const rowButton = (handle: string, action: string) =>
  `[data-creator="${CSS.escape(handle)}"] [data-action="${action}"]`;

/**
 * Builds every creator's own URL for one link: paste or type handles, then
 * copy them one by one, all at once (tab-separated, for a sheet or a chat) or
 * as a CSV, with a QR code per creator. The list is remembered per link on
 * this device.
 */
export function CreatorLinksDialog(props: CreatorLinksDialogProps) {
  // A different link is a different list: start from a clean state.
  return <CreatorLinksForLink key={props.link.id} {...props} />;
}

function CreatorLinksForLink({
  open,
  onClose,
  link,
  projectSlug,
  brandSlug,
  baseUrl,
  knownCreators,
}: CreatorLinksDialogProps) {
  // null until the saved list has been read (after mount, so server and client agree).
  const [creators, setCreators] = useState<string[] | null>(null);
  const [stored, setStored] = useState(true);
  const [origin, setOrigin] = useState("");
  const [submission, setSubmission] = useState("sub1");
  const [sort, setSort] = useState<CreatorSort>("recent");
  const [notAdded, setNotAdded] = useState<InvalidCreatorEntry[]>([]);
  const [addResult, setAddResult] = useState("");
  const [announcement, setAnnouncement] = useState("");
  const [copiedAll, setCopiedAll] = useState<number | null>(null);
  const [copyFailed, setCopyFailed] = useState(false);
  const [confirmingClear, setConfirmingClear] = useState(false);

  const creatorsRef = useRef<string[]>([]);
  const fieldRef = useRef<AddCreatorsFieldHandle>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const pendingFocus = useRef<string | null>(null);

  const linkId = link.id;
  const hasSubmission = link.include_submission_in_url ?? false;
  const shortCode = link.short_code;
  const base = baseUrl ?? origin;

  const commit = useCallback(
    (next: string[]) => {
      creatorsRef.current = next;
      setCreators(next);
      setStored(creatorListStore.set(linkId, next));
    },
    [linkId]
  );

  /** Speaks to screen readers; a repeated message is still announced. */
  const announce = useCallback((text: string) => {
    setAnnouncement((previous) => (previous === text ? `${text} ` : text));
  }, []);

  useEffect(() => {
    if (!open) return;
    const saved = creatorListStore.get(linkId);
    creatorsRef.current = saved;
    setCreators(saved);
    // Writing the list back tells us whether this browser can store it at all.
    setStored(creatorListStore.set(linkId, saved));
    setOrigin(window.location.origin);
    setSubmission("sub1");
    setSort("recent");
    setNotAdded([]);
    setAddResult("");
    setAnnouncement("");
    setCopiedAll(null);
    setCopyFailed(false);
    setConfirmingClear(false);
    // Adding is the first thing to do on an empty list. With a list already
    // there, a phone keeps its keyboard down so the links are in view.
    if (saved.length === 0 || window.matchMedia("(pointer: fine)").matches) {
      fieldRef.current?.focus();
    }
  }, [open, linkId]);

  // Move focus once the list has re-rendered (after an add, a removal, a dismissal).
  useEffect(() => {
    const target = pendingFocus.current;
    if (!target) return;
    pendingFocus.current = null;
    const element = target === FOCUS_FIELD ? null : bodyRef.current?.querySelector<HTMLElement>(target);
    if (element) element.focus();
    else fieldRef.current?.focus();
  });

  // The confirmation is a second modal; when it closes, the page behind this one must stay locked.
  useEffect(() => {
    if (open && !confirmingClear) document.body.style.overflow = "hidden";
  }, [open, confirmingClear]);

  useEffect(() => {
    if (copiedAll === null) return;
    const timer = setTimeout(() => setCopiedAll(null), 2400);
    return () => clearTimeout(timer);
  }, [copiedAll]);

  const addFromText = useCallback(
    (text: string) => {
      const parsed = parseCreatorHandles(text);
      const merged = addCreatorHandles(creatorsRef.current, parsed.valid);
      if (merged.added.length > 0) commit(merged.list);

      const rejected: InvalidCreatorEntry[] = [
        ...parsed.invalid,
        ...merged.overLimit.map((input) => ({
          input,
          reason: `the list is full (${formatNumber(MAX_CREATORS_PER_LINK)} creators)`,
        })),
      ];
      if (rejected.length > 0) {
        setNotAdded((previous) => {
          const fresh = new Set(rejected.map((entry) => entry.input));
          return [...rejected, ...previous.filter((entry) => !fresh.has(entry.input))];
        });
      }

      const repeats = merged.alreadyListed.length + parsed.duplicates.length;
      const onlyRepeat = merged.added.length === 0 && rejected.length === 0 && repeats === 1;
      const summary = onlyRepeat
        ? `${merged.alreadyListed[0] ?? parsed.duplicates[0]} is already in the list`
        : describeAddResult({ added: merged.added.length, alreadyListed: repeats, notAdded: rejected.length });
      setAddResult(summary);
      if (summary) announce(summary);
    },
    [commit, announce]
  );

  const removeCreator = useCallback(
    (handle: string, focusNext: string | null) => {
      commit(creatorsRef.current.filter((creator) => creator !== handle));
      pendingFocus.current = focusNext ? rowButton(focusNext, "remove") : FOCUS_FIELD;
      setAddResult("");
      announce(`${handle} removed`);
    },
    [commit, announce]
  );

  const urlFor = useCallback(
    (creator: string) =>
      buildCreatorUrl({
        baseUrl: base,
        brandSlug,
        projectSlug,
        shortCode,
        includeSubmissionInUrl: hasSubmission,
        creator,
        submission,
      }),
    [base, brandSlug, projectSlug, shortCode, hasSubmission, submission]
  );

  const fileSuffix = hasSubmission && submission !== "sub1" ? `${submission}-` : "";
  const linkTitle = link.link_title;
  const qrFileNameFor = useCallback(
    (creator: string) => creatorLinksFileName(linkTitle, "png", `${creator}-${fileSuffix}qr`),
    [linkTitle, fileSuffix]
  );

  const onRowCopied = useCallback(
    (handle: string, ok: boolean) => {
      announce(ok ? `Copied the URL for ${handle}` : "Couldn't copy. Select the URL and copy it by hand.");
    },
    [announce]
  );

  const ordered = useMemo(() => {
    if (!creators) return [];
    return sort === "az"
      ? [...creators].sort(byHandle.compare)
      : creators;
  }, [creators, sort]);

  const suggestions = useMemo(() => {
    if (!creators || !knownCreators?.length) return [];
    const taken = new Set(creators.map((creator) => creator.toLowerCase()));
    const fresh: string[] = [];
    for (const handle of knownCreators) {
      const key = handle.toLowerCase();
      if (taken.has(key) || !isValidCreatorHandle(handle)) continue;
      taken.add(key);
      fresh.push(handle);
    }
    return fresh;
  }, [creators, knownCreators]);

  const count = creators?.length ?? 0;
  const exportRows = () => ordered.map((creator) => ({ creator, url: urlFor(creator) }));

  const copyAll = async () => {
    const rows = exportRows();
    const ok = await copyText(creatorLinksToTsv(rows));
    setCopyFailed(!ok);
    if (ok) {
      setCopiedAll(rows.length);
      announce(`Copied ${formatCount(rows.length, "links")}`);
    } else {
      announce("Couldn't copy. Download the CSV instead.");
    }
  };

  const downloadCsv = () => {
    const rows = exportRows();
    const blob = new Blob([creatorLinksToCsv(rows)], { type: "text/csv;charset=utf-8" });
    const href = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = href;
    anchor.download = creatorLinksFileName(linkTitle, "csv", `${fileSuffix}creator-links`);
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
    announce(`Downloaded ${formatCount(rows.length, "links")} as a CSV file`);
  };

  const dropNotAdded = (entry: InvalidCreatorEntry, index: number) => {
    setNotAdded((previous) => previous.filter((other) => other.input !== entry.input));
    // The entry that takes this one's place, else the one before it, else the field.
    pendingFocus.current =
      index < notAdded.length - 1
        ? `[data-not-added="${index}"] [data-action="dismiss"]`
        : index > 0
          ? `[data-not-added="${index - 1}"] [data-action="dismiss"]`
          : FOCUS_FIELD;
  };

  return (
    <>
      <Dialog
        open={open}
        onClose={onClose}
        size="xl"
        flush
        title="Creator links"
        description={
          <span className="line-clamp-2">
            One URL per creator for <span className="font-medium text-slate-700">{link.link_title}</span>
            {link.platform ? ` · ${link.platform}` : ""}
          </span>
        }
        footer={
          count > 0 ? (
            <div className="grid w-full grid-cols-2 items-center gap-x-2 gap-y-2.5 sm:flex">
              {/* Two lines on phones (count, then where it is kept), one on wider screens. */}
              <p className="flex min-w-0 flex-col text-13 leading-5 text-slate-600 sm:mr-auto sm:flex-row sm:gap-1.5">
                <span className="font-medium whitespace-nowrap text-slate-900 tabular-nums">
                  {formatCount(count, "creators")}
                  {hasSubmission && submission !== "sub1" && <span className="font-normal"> · {submission}</span>}
                </span>
                <span className="hidden sm:inline" aria-hidden>
                  ·
                </span>
                {copyFailed ? (
                  <span className="text-xs leading-5 text-rose-700 sm:text-13">Couldn&apos;t copy. Download the CSV instead.</span>
                ) : (
                  <span className="text-xs leading-5 whitespace-nowrap sm:text-13">
                    {stored ? "Saved on this device" : "Not saved: storage is off"}
                  </span>
                )}
              </p>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setConfirmingClear(true)}
                className="justify-self-end sm:h-9 sm:px-3.5 sm:text-sm"
              >
                Clear list
              </Button>
              <Button variant="secondary" icon={Download} onClick={downloadCsv}>
                Download CSV
              </Button>
              <Button icon={copiedAll !== null ? Check : Copy} onClick={copyAll} className="sm:min-w-[7.25rem]">
                {copiedAll !== null ? `Copied ${formatCount(copiedAll, "links")}` : "Copy all"}
              </Button>
            </div>
          ) : undefined
        }
      >
        <div ref={bodyRef}>
          <p role="status" aria-live="polite" className="sr-only">
            {announcement}
          </p>

          <div className="space-y-3 px-4 pt-1 pb-4 sm:px-6">
            <AddCreatorsField ref={fieldRef} onAdd={addFromText} primary={count === 0} result={addResult} />

            <NotAddedList
              entries={notAdded}
              onUseSuggestion={(entry, index) => {
                dropNotAdded(entry, index);
                if (entry.suggestion) addFromText(entry.suggestion);
              }}
              onEdit={(entry) => {
                setNotAdded((previous) => previous.filter((other) => other.input !== entry.input));
                fieldRef.current?.edit(entry.input);
              }}
              onDismiss={dropNotAdded}
              onDismissAll={() => {
                setNotAdded([]);
                pendingFocus.current = FOCUS_FIELD;
              }}
            />

            {suggestions.length > 0 && (
              <div role="group" aria-label="Creators seen in clicks" className="flex flex-wrap items-center gap-1.5">
                <p className="mr-1 text-xs text-slate-500">Seen in clicks</p>
                {suggestions.slice(0, MAX_SUGGESTIONS).map((handle, index) => (
                  <button
                    key={handle}
                    type="button"
                    data-suggestion={index}
                    aria-label={`Add ${handle}`}
                    onClick={() => {
                      addFromText(handle);
                      pendingFocus.current =
                        suggestions.length > 1
                          ? `[data-suggestion="${Math.min(index, suggestions.length - 2, MAX_SUGGESTIONS - 1)}"]`
                          : FOCUS_FIELD;
                    }}
                    className="inline-flex h-7 max-w-full items-center gap-1 rounded-md border border-slate-200 bg-white pr-2 pl-1.5 text-13 text-slate-700 shadow-xs transition-colors hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 pointer-coarse:h-9"
                  >
                    <Plus className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden />
                    <span className="truncate" translate="no">
                      {handle}
                    </span>
                  </button>
                ))}
                {suggestions.length > MAX_SUGGESTIONS && (
                  <span className="px-1 text-xs text-slate-500 tabular-nums">
                    +{formatNumber(suggestions.length - MAX_SUGGESTIONS)} more
                  </span>
                )}
                {suggestions.length > 1 && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      addFromText(suggestions.join("\n"));
                      pendingFocus.current = FOCUS_FIELD;
                    }}
                    className="h-7 text-primary-700 hover:text-primary-800"
                  >
                    Add all {formatNumber(suggestions.length)}
                  </Button>
                )}
              </div>
            )}

            {hasSubmission && <SubmissionPicker value={submission} onChange={setSubmission} />}
          </div>

          {creators === null ? (
            <div className="space-y-3 border-t border-slate-100 px-4 py-4 sm:px-6" aria-hidden>
              <Skeleton className="h-6 w-2/3" />
              <Skeleton className="h-6 w-1/2" />
            </div>
          ) : count === 0 ? (
            <CreatorLinksEmptyState urlFor={urlFor} />
          ) : (
            <CreatorList
              creators={ordered}
              sort={sort}
              onSortChange={setSort}
              urlFor={urlFor}
              qrFileNameFor={qrFileNameFor}
              onCopied={onRowCopied}
              onRemove={removeCreator}
              onAdd={addFromText}
            />
          )}
        </div>
      </Dialog>

      {/* A sibling, not a child: Escape in the confirmation must not also close this dialog. */}
      <ConfirmDialog
        open={confirmingClear}
        onClose={() => {
          setConfirmingClear(false);
          // "Clear list" leaves with the list, so focus cannot go back to it: continue in the field.
          if (creatorsRef.current.length === 0) pendingFocus.current = FOCUS_FIELD;
        }}
        onConfirm={() => {
          commit([]);
          setNotAdded([]);
          setAddResult("");
          announce("List cleared");
        }}
        title="Clear this list?"
        description={
          <>
            This removes {count === 1 ? "the creator" : `all ${formatNumber(count)} creators`} from the list saved on
            this device. URLs you have already shared keep working and their clicks are still counted.
          </>
        }
        confirmLabel="Clear list"
      />
    </>
  );
}

/** Teaches the one thing to do: what to paste, and what comes out. */
function CreatorLinksEmptyState({ urlFor }: { urlFor: (creator: string) => string }) {
  return (
    <div className="border-t border-slate-100 px-4 pt-5 pb-6 sm:px-6">
      <h3 className="text-sm font-semibold text-slate-900">Every creator gets their own URL</h3>
      <p className="mt-1 max-w-prose text-13 leading-5 text-slate-600">
        Add the creators you are working with. Their handle goes into the URL, so each click is counted under the right
        name with nothing to edit by hand. The list is saved on this device.
      </p>
      <div className="mt-4 grid items-center gap-2 sm:grid-cols-[minmax(0,15rem)_auto_minmax(0,1fr)] sm:gap-4">
        <div>
          <p className="mb-1.5 text-11 font-medium tracking-wider text-slate-500 uppercase">Paste something like</p>
          <pre className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-2.5 font-mono text-xs leading-6 whitespace-pre-wrap text-slate-700">
            {EXAMPLE_PASTE.join("\n")}
          </pre>
        </div>
        <ArrowRight className="mt-6 hidden h-4 w-4 text-slate-400 sm:block" aria-hidden />
        <ArrowDown className="mx-auto h-4 w-4 text-slate-400 sm:hidden" aria-hidden />
        <div className="min-w-0">
          <p className="mb-1.5 text-11 font-medium tracking-wider text-slate-500 uppercase">And get</p>
          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
            {EXAMPLE_HANDLES.map((handle) => (
              <li key={handle} className="flex items-center gap-2 px-3 py-1.5">
                <Avatar name={handle} size="xs" />
                <TrackingUrl url={urlFor(handle)} creator={handle} size="sm" />
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
