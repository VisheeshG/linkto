"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { CheckCircle2, ChevronDown, RotateCw } from "lucide-react";
import {
  Button,
  CheckboxField,
  Dialog,
  Field,
  Input,
  SegmentedControl,
  Skeleton,
  cn,
} from "@/components/ui";
import { TrackingUrl } from "@/components/links";
import { useFocusOnOpen } from "@/components/dashboard/useFocusOnOpen";
import { supabase, type Link } from "@/lib/supabase";
import { canOpenInNativeApp } from "@/lib/mobile-app-redirect";
import { isoToLocalInput, localInputToIso } from "@/lib/datetime-input";
import { generateUniqueShortCode } from "@/lib/generators";
import { buildTrackingUrlTemplate } from "@/lib/tracking-url";
import {
  COMMON_PLATFORMS,
  bareHost,
  destinationProblem,
  guessPlatformFromUrl,
  parseDestination,
  platformChoice,
  withScheme,
} from "@/lib/link-platforms";

export type LinkFormValues = {
  link_title: string;
  platform: string;
  destination_url: string;
  open_app_on_mobile: boolean;
  include_submission_in_url: boolean;
  utm_enabled: boolean;
  expires_at: string | null;
  /**
   * Only present when it differs from the saved (or default) value, so
   * saving a link never depends on the conversion-tracking migration.
   */
  click_id_enabled?: boolean;
  /** New links only: the short code the form prepared. */
  short_code?: string;
};

/**
 * What saving answered: `true` closes the dialog; otherwise the message is
 * shown under the named field (or above the form). `existing` names the link
 * that already uses this destination, offered as a way out.
 */
export type LinkFormResult =
  | true
  | {
      ok: false;
      field?: "link_title" | "destination_url";
      message: string;
      existing?: { id: string; title: string };
    };

type Choice = (typeof COMMON_PLATFORMS)[number] | "Other";
type ExpiryMode = "never" | "7" | "30" | "date";
type FieldName = "link_title" | "platform" | "destination_url" | "open_app_on_mobile" | "expires_at";
type Errors = Partial<Record<FieldName | "form", ReactNode>>;

const CHOICES: Choice[] = [...COMMON_PLATFORMS, "Other"];
const OTHER_SUGGESTIONS = ["Podcast", "TikTok", "LinkedIn", "Threads", "Snapchat", "Spotify", "Pinterest", "WhatsApp", "Telegram"];
const EXPIRY_OPTIONS: { id: ExpiryMode; label: string }[] = [
  { id: "never", label: "Never" },
  { id: "7", label: "In 7 days" },
  { id: "30", label: "In 30 days" },
  { id: "date", label: "Pick a date" },
];
const DAY_MS = 24 * 60 * 60 * 1000;

/** The end (23:59) of the day `days` from today, in the viewer's time zone. */
function endOfDayIn(days: number, now = new Date()): Date {
  const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, 23, 59, 0, 0);
  return date;
}

function describeExpiry(iso: string | null, now = Date.now()): string | null {
  if (!iso) return null;
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return null;
  const when = at.toLocaleString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
  const left = at.getTime() - now;
  if (left <= 0) return `Expired on ${when}. Visitors see “Link expired” instead of the destination.`;
  const days = Math.round(left / DAY_MS);
  const inWords = days < 1 ? "later today" : days === 1 ? "in 1 day" : `in ${days} days`;
  return `Stops working on ${when} (${inWords}). After that, visitors see “Link expired” instead of the destination.`;
}

/** Platform as a row of radio chips (wraps on phones); arrow keys move the choice. */
function PlatformPicker({
  value,
  onChange,
  labelId,
  describedBy,
  invalid,
}: {
  value: Choice | null;
  onChange: (choice: Choice) => void;
  labelId: string;
  describedBy?: string;
  invalid?: boolean;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const focusable = value ? CHOICES.indexOf(value) : 0;
  const move = (from: number, delta: number) => {
    const next = (from + delta + CHOICES.length) % CHOICES.length;
    refs.current[next]?.focus();
    onChange(CHOICES[next]);
  };
  return (
    <div
      role="radiogroup"
      aria-labelledby={labelId}
      aria-describedby={describedBy}
      aria-invalid={invalid || undefined}
      className="flex flex-wrap gap-1.5"
    >
      {CHOICES.map((choice, i) => {
        const selected = choice === value;
        return (
          <button
            key={choice}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={i === focusable ? 0 : -1}
            onClick={() => onChange(choice)}
            onKeyDown={(e) => {
              if (e.key === "ArrowRight" || e.key === "ArrowDown") {
                e.preventDefault();
                move(i, 1);
              } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
                e.preventDefault();
                move(i, -1);
              }
            }}
            className={cn(
              "inline-flex h-8 items-center rounded-md border px-2.5 text-13 font-medium transition-colors pointer-coarse:h-9",
              selected
                ? "border-slate-900 bg-slate-900 text-white"
                : cn(
                    "bg-white text-slate-700 hover:border-slate-400 hover:text-slate-900",
                    invalid ? "border-rose-300" : "border-slate-300"
                  )
            )}
          >
            {choice === "Other" ? "Other…" : choice}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Create or edit a link: title, destination (validated as you type after the
 * first blur, "https://" added when missing, the host confirmed), platform
 * (guessed from the destination when it is recognisable), then the less
 * common options under "More options", and a live preview of the creator URL.
 * Problems, including a destination already used in this project, appear
 * under the field. When creating, the short code is prepared in the
 * background; only the submit button waits for it.
 */
export function LinkFormDialog({
  open,
  onClose,
  link,
  projectSlug,
  brandSlug = null,
  onSubmit,
  onOpenExisting,
}: {
  open: boolean;
  onClose: () => void;
  /** Present when editing. */
  link?: Link | null;
  projectSlug: string;
  brandSlug?: string | null;
  onSubmit: (values: LinkFormValues) => Promise<LinkFormResult>;
  /** Opens a link that already uses the destination. */
  onOpenExisting?: (linkId: string) => void;
}) {
  const isEdit = Boolean(link);
  const formId = useId();
  const platformLabelId = useId();
  const reasonId = useId();
  const titleRef = useRef<HTMLInputElement>(null);
  const urlRef = useRef<HTMLInputElement>(null);
  const otherRef = useRef<HTMLInputElement>(null);
  useFocusOnOpen(open, titleRef);

  const [title, setTitle] = useState("");
  const [destination, setDestination] = useState("");
  const [destinationTouched, setDestinationTouched] = useState(false);
  const [choice, setChoice] = useState<Choice | null>(null);
  const [otherPlatform, setOtherPlatform] = useState("");
  const [platformGuessed, setPlatformGuessed] = useState(false);
  const [platformTouched, setPlatformTouched] = useState(false);
  const [submission, setSubmission] = useState(false);
  const [openApp, setOpenApp] = useState(false);
  const [utm, setUtm] = useState(false);
  const [clickId, setClickId] = useState(true);
  const [expiryMode, setExpiryMode] = useState<ExpiryMode>("never");
  const [expiryInput, setExpiryInput] = useState("");
  const [showMore, setShowMore] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [shortCode, setShortCode] = useState<string | null>(null);
  const [shortCodeFailed, setShortCodeFailed] = useState(false);
  const [origin, setOrigin] = useState("");
  const savedClickId = link?.click_id_enabled ?? true;

  useEffect(() => setOrigin(window.location.origin), []);

  const prepareShortCode = useCallback(() => {
    let cancelled = false;
    setShortCode(null);
    setShortCodeFailed(false);
    generateUniqueShortCode(supabase)
      .then((code) => {
        if (!cancelled) setShortCode(code);
      })
      .catch(() => {
        if (!cancelled) setShortCodeFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Reset when the dialog opens; prepare a short code for a new link.
  useEffect(() => {
    if (!open) return;
    setTitle(link?.link_title ?? "");
    setDestination(link?.destination_url ?? "");
    setDestinationTouched(Boolean(link));
    const saved = link?.platform?.trim() ?? "";
    const savedChoice = saved ? platformChoice(saved) : null;
    setChoice(savedChoice);
    setOtherPlatform(savedChoice === "Other" ? saved : "");
    setPlatformGuessed(false);
    setPlatformTouched(Boolean(saved));
    setSubmission(link?.include_submission_in_url ?? false);
    setOpenApp(link?.open_app_on_mobile ?? false);
    setUtm(link?.utm_enabled ?? false);
    setClickId(link?.click_id_enabled ?? true);
    setExpiryMode(link?.expires_at ? "date" : "never");
    setExpiryInput(isoToLocalInput(link?.expires_at));
    setShowMore(
      Boolean(
        link &&
          (link.include_submission_in_url ||
            link.open_app_on_mobile ||
            link.utm_enabled ||
            link.expires_at ||
            link.click_id_enabled === false)
      )
    );
    setErrors({});
    setSubmitted(false);
    if (link) return;
    return prepareShortCode();
  }, [open, link, prepareShortCode]);

  const parsed = useMemo(() => parseDestination(destination), [destination]);
  const host = parsed.ok ? bareHost(parsed.host) : null;
  const platform = choice === "Other" ? otherPlatform.trim() : (choice ?? "");
  const appSupported = parsed.ok && canOpenInNativeApp(parsed.url);

  const expiresAt = useMemo(() => {
    if (expiryMode === "never") return null;
    if (expiryMode === "date") return localInputToIso(expiryInput);
    return endOfDayIn(Number(expiryMode)).toISOString();
  }, [expiryMode, expiryInput]);

  // Live checks once the user has left the field (or tried to submit).
  const liveErrors = useMemo(() => {
    const next: Errors = {};
    if (!title.trim()) next.link_title = "Give the link a title, e.g. “Diwali reel – Instagram”.";
    if (!parsed.ok) next.destination_url = destinationProblem(parsed.reason);
    if (!platform) {
      next.platform = choice === "Other" ? "Name the platform." : "Choose where creators will post this link.";
    }
    if (openApp && parsed.ok && !appSupported) {
      next.open_app_on_mobile = `${host} has no app to open. This works only for YouTube, Instagram, TikTok, X, Facebook and Spotify addresses.`;
    }
    if (expiryMode === "date") {
      if (!expiryInput || !expiresAt) next.expires_at = "Pick a date and time.";
      else if (!isEdit && new Date(expiresAt).getTime() <= Date.now()) next.expires_at = "Choose a time in the future.";
    }
    return next;
  }, [title, parsed, platform, choice, openApp, appSupported, host, expiryMode, expiryInput, expiresAt, isEdit]);

  const shown = (name: FieldName): ReactNode => {
    if (errors[name]) return errors[name];
    if (name === "destination_url") return submitted || destinationTouched ? liveErrors.destination_url : undefined;
    if (name === "open_app_on_mobile") return liveErrors.open_app_on_mobile;
    return submitted ? liveErrors[name] : undefined;
  };

  const clearError = (name: FieldName | "form") => {
    if (errors[name]) setErrors((current) => ({ ...current, [name]: undefined }));
  };

  const changeDestination = (value: string) => {
    setDestination(value);
    clearError("destination_url");
    clearError("form");
    // Follow the destination until the user picks a platform themselves.
    if (!platformTouched) {
      const guess = guessPlatformFromUrl(value);
      if (guess) {
        const guessedChoice = platformChoice(guess);
        setChoice(guessedChoice);
        setOtherPlatform(guessedChoice === "Other" ? guess : "");
        setPlatformGuessed(true);
      } else if (platformGuessed) {
        setChoice(null);
        setOtherPlatform("");
        setPlatformGuessed(false);
      }
    }
  };

  const pickPlatform = (next: Choice) => {
    setChoice(next);
    setPlatformTouched(true);
    setPlatformGuessed(false);
    clearError("platform");
    if (next === "Other") window.requestAnimationFrame(() => otherRef.current?.focus());
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    setDestinationTouched(true);
    const problems = { ...liveErrors };
    const order: FieldName[] = ["link_title", "destination_url", "platform", "open_app_on_mobile", "expires_at"];
    const first = order.find((name) => problems[name]);
    if (first) {
      if (first === "open_app_on_mobile" || first === "expires_at") setShowMore(true);
      window.requestAnimationFrame(() => {
        if (first === "link_title") titleRef.current?.focus();
        else if (first === "destination_url") urlRef.current?.focus();
        else if (first === "platform") {
          if (choice === "Other") otherRef.current?.focus();
          else document.querySelector<HTMLElement>(`[aria-labelledby="${platformLabelId}"] [tabindex="0"]`)?.focus();
        } else document.getElementById(`${formId}-${first}`)?.focus();
      });
      return;
    }
    if (!parsed.ok) return;
    if (!isEdit && !shortCode) return;

    setSubmitting(true);
    try {
      const result = await onSubmit({
        link_title: title.trim(),
        platform,
        destination_url: parsed.url,
        open_app_on_mobile: openApp,
        include_submission_in_url: submission,
        utm_enabled: utm,
        expires_at: expiresAt,
        ...(clickId !== savedClickId ? { click_id_enabled: clickId } : {}),
        ...(isEdit ? {} : { short_code: shortCode ?? undefined }),
      });
      if (result === true) {
        onClose();
        return;
      }
      const message: ReactNode = result.existing ? (
        <>
          {result.message}{" "}
          {onOpenExisting && (
            <button
              type="button"
              className="font-medium text-primary-700 underline underline-offset-2 hover:text-primary-800"
              onClick={() => {
                onClose();
                onOpenExisting(result.existing!.id);
              }}
            >
              Open “{result.existing.title}”
            </button>
          )}
        </>
      ) : (
        result.message
      );
      setErrors({ [result.field ?? "form"]: message });
      window.requestAnimationFrame(() => {
        if (result.field === "destination_url") urlRef.current?.focus();
        else if (result.field === "link_title") titleRef.current?.focus();
      });
    } finally {
      setSubmitting(false);
    }
  };

  const previewUrl =
    origin && (isEdit ? link?.short_code : shortCode)
      ? buildTrackingUrlTemplate({
          baseUrl: origin,
          brandSlug,
          projectSlug,
          shortCode: (isEdit ? link!.short_code : shortCode)!,
          includeSubmissionInUrl: submission,
        })
      : null;
  const secondPostUrl = previewUrl && submission ? previewUrl.replace(/\/sub1$/, "/sub2") : null;
  const notReady = !isEdit && !shortCode;
  const expiryWords = describeExpiry(expiresAt);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      dismissible={!submitting}
      title={isEdit ? "Edit link" : "New link"}
      description={
        isEdit
          ? "Creator URLs already shared keep working after you save."
          : "One link per destination. Every creator then gets their own URL for it."
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button
            type="submit"
            form={formId}
            loading={submitting}
            disabled={notReady}
            aria-describedby={notReady ? reasonId : undefined}
          >
            {isEdit ? "Save changes" : "Create link"}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} noValidate className="space-y-5">
        {errors.form && (
          <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-13 text-rose-800">
            {errors.form}
          </p>
        )}

        <Field label="Title" error={shown("link_title")} hint="Only you and the people you share the report with see this.">
          <Input
            ref={titleRef}
            value={title}
            maxLength={200}
            onChange={(e) => {
              setTitle(e.target.value);
              clearError("link_title");
            }}
            placeholder="e.g. Diwali reel – Instagram"
          />
        </Field>

        <Field
          label="Destination"
          error={shown("destination_url")}
          hint={
            host ? (
              <span className="flex min-w-0 items-center gap-1 text-slate-600">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden />
                <span className="min-w-0 truncate">
                  Visitors go to <span className="font-medium text-slate-800">{host}</span>
                </span>
              </span>
            ) : (
              "The page a visitor lands on: a product, video or post."
            )
          }
        >
          <Input
            ref={urlRef}
            type="url"
            inputMode="url"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            value={destination}
            onChange={(e) => changeDestination(e.target.value)}
            onBlur={() => {
              setDestinationTouched(Boolean(destination.trim()) || destinationTouched);
              if (parsed.ok && parsed.url !== destination) setDestination(parsed.url);
            }}
            onPaste={(e) => {
              const text = e.clipboardData.getData("text").trim();
              const input = e.currentTarget;
              const replacesAll = input.selectionStart === 0 && input.selectionEnd === input.value.length;
              if (!text || !(replacesAll || !input.value)) return;
              e.preventDefault();
              changeDestination(withScheme(text));
              setDestinationTouched(true);
            }}
            placeholder="acme.in/products/serum"
          />
        </Field>

        <div className="min-w-0">
          <p id={platformLabelId} className="mb-1.5 block text-13 font-medium text-slate-700">
            Where will creators post it?
          </p>
          <PlatformPicker
            value={choice}
            onChange={pickPlatform}
            labelId={platformLabelId}
            describedBy={`${formId}-platform-note`}
            invalid={Boolean(shown("platform")) && choice !== "Other"}
          />
          {choice === "Other" && (
            <div className="mt-2">
              <label htmlFor={`${formId}-other`} className="sr-only">
                Platform name
              </label>
              <Input
                ref={otherRef}
                id={`${formId}-other`}
                value={otherPlatform}
                maxLength={40}
                list={`${formId}-other-list`}
                onChange={(e) => {
                  setOtherPlatform(e.target.value);
                  setPlatformTouched(true);
                  clearError("platform");
                }}
                invalid={Boolean(shown("platform"))}
                aria-describedby={`${formId}-platform-note`}
                placeholder="e.g. Podcast"
                className="sm:max-w-xs"
              />
              <datalist id={`${formId}-other-list`}>
                {OTHER_SUGGESTIONS.map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
            </div>
          )}
          <p
            id={`${formId}-platform-note`}
            role={shown("platform") ? "alert" : undefined}
            className={cn("mt-1.5 text-xs leading-5", shown("platform") ? "text-13 text-rose-700" : "text-slate-500")}
          >
            {shown("platform") ??
              (platformGuessed
                ? "Picked from the destination. Change it if creators will post it somewhere else."
                : "Shown on the link and in reports.")}
          </p>
        </div>

        <div className="rounded-lg border border-slate-200">
          <button
            type="button"
            onClick={() => setShowMore((v) => !v)}
            aria-expanded={showMore}
            aria-controls={`${formId}-more`}
            className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-left text-sm font-medium text-slate-800 hover:bg-slate-50"
          >
            <span>
              More options
              {!showMore && (
                <span className="ml-1.5 font-normal text-slate-500">Several posts, open in app, UTM, tracking, expiry</span>
              )}
            </span>
            <ChevronDown className={cn("h-4 w-4 shrink-0 transition-transform", showMore && "rotate-180")} aria-hidden />
          </button>
          {showMore && (
            <div id={`${formId}-more`} className="space-y-5 border-t border-slate-200 px-3 pb-4 pt-3">
              <div className="space-y-2">
                <CheckboxField
                  checked={submission}
                  onChange={setSubmission}
                  title="Creators post it more than once"
                  description="Each creator's URL ends in /sub1, /sub2, /sub3… for their 1st, 2nd and 3rd post, so you can compare posts."
                />
                {secondPostUrl && (
                  <div className="ml-7 rounded-md bg-slate-50 px-2.5 py-1.5">
                    <p className="text-xs text-slate-500">A creator&apos;s 2nd post</p>
                    <TrackingUrl url={secondPostUrl} size="sm" />
                  </div>
                )}
              </div>

              <div>
                <CheckboxField
                  checked={openApp}
                  onChange={(value) => {
                    setOpenApp(value);
                    clearError("open_app_on_mobile");
                  }}
                  title="Open in the app on phones"
                  description={
                    appSupported
                      ? `On phones, ${host} opens in its app instead of the browser.`
                      : "Opens the YouTube, Instagram, TikTok, X, Facebook or Spotify app instead of the browser. Only for addresses on those sites."
                  }
                />
                {shown("open_app_on_mobile") && (
                  <p role="alert" className="mt-1.5 pl-7 text-13 text-rose-700">
                    {shown("open_app_on_mobile")}
                  </p>
                )}
              </div>

              <CheckboxField
                checked={utm}
                onChange={setUtm}
                title="Add UTM tags"
                description="Lets the destination's own analytics (e.g. Google Analytics) see the platform, project and creator. UTM tags already in the address are kept."
              />

              <CheckboxField
                checked={clickId}
                onChange={setClickId}
                title="Track signups and purchases"
                description="Adds a click ID (lt_id) to the address so the brand's site can report what each visitor did. Turn off if the destination rejects extra parameters."
              />

              <div className="space-y-2">
                <p id={`${formId}-expiry-label`} className="text-13 font-medium text-slate-700">
                  Link expires
                </p>
                <SegmentedControl<ExpiryMode>
                  options={EXPIRY_OPTIONS}
                  value={expiryMode}
                  onChange={(mode) => {
                    setExpiryMode(mode);
                    clearError("expires_at");
                    if (mode === "date" && !expiryInput) {
                      setExpiryInput(isoToLocalInput(endOfDayIn(14).toISOString()));
                    }
                  }}
                  label="Link expires"
                  className="w-full sm:w-auto [&>button]:flex-1 sm:[&>button]:flex-none"
                />
                {expiryMode === "date" && (
                  <Field label="Expires at" error={shown("expires_at")} className="sm:max-w-xs">
                    <Input
                      id={`${formId}-expires_at`}
                      type="datetime-local"
                      value={expiryInput}
                      onChange={(e) => {
                        setExpiryInput(e.target.value);
                        clearError("expires_at");
                      }}
                    />
                  </Field>
                )}
                <p className="text-xs leading-5 text-slate-500" aria-live="polite">
                  {expiryWords ?? "The link keeps working until you delete it."}
                </p>
              </div>
            </div>
          )}
        </div>

        <div className="rounded-lg bg-slate-50 px-3 py-2.5 ring-1 ring-inset ring-slate-200">
          <p className="text-xs font-medium text-slate-600">Creator URL</p>
          <div className="mt-0.5 min-h-5">
            {previewUrl ? (
              <TrackingUrl url={previewUrl} />
            ) : shortCodeFailed ? null : (
              <Skeleton className="mt-0.5 h-4 w-64 max-w-full" />
            )}
          </div>
          <p id={reasonId} className="mt-1 text-xs leading-5 text-slate-500" aria-live="polite">
            {shortCodeFailed ? (
              <span className="text-rose-700">
                The link&apos;s address could not be prepared.{" "}
                <button
                  type="button"
                  onClick={prepareShortCode}
                  className="inline-flex items-center gap-1 font-medium text-primary-700 underline underline-offset-2"
                >
                  <RotateCw className="h-3 w-3" aria-hidden />
                  Try again
                </button>
              </span>
            ) : notReady ? (
              "Preparing the link's address… You can fill in the form meanwhile."
            ) : (
              "Each creator gets this URL with their own handle in place of “creator”."
            )}
          </p>
        </div>
      </form>
    </Dialog>
  );
}
