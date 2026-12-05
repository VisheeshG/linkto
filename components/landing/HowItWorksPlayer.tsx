"use client";

import { useEffect, useRef, useState } from "react";
import {
  Check,
  Eye,
  Heart,
  MessageCircle,
  MousePointerClick,
  Pause,
  Play,
  RotateCcw,
  Send,
  ShoppingBag,
  UserPlus,
} from "lucide-react";
import { formatNumber } from "@/lib/format";
import { EXAMPLE_CREATORS } from "./example-creators";

/** How long each scene stays on screen. */
export const SCENE_MS = 5000;

const SCENES = [
  {
    title: "A creator shares their link",
    body: "Every creator gets their own Linkto link for your campaign. They post it like any other link.",
  },
  {
    title: "A follower clicks. Linkto tags the click",
    body: "Linkto records who sent them, then adds a small invisible tag to the page it opens.",
  },
  {
    title: "They land on your website",
    body: "One pasted snippet on your site remembers the tag. The visit is counted.",
  },
  {
    title: "They sign up",
    body: "Your site tells Linkto a signup happened. Linkto knows which creator to credit.",
  },
  {
    title: "They buy",
    body: "The order amount is recorded against the same creator. Each order counts once.",
  },
  {
    title: "You see results per creator",
    body: "Clicks, visits, signups, sales and revenue, without building a referral system.",
  },
] as const;

/** The home page's example campaign, top three creators by revenue. */
const RESULT_ROWS = EXAMPLE_CREATORS.slice(0, 3).map((c) => [
  c.handle,
  formatNumber(c.clicks),
  formatNumber(c.signups),
  formatNumber(c.purchases),
  `₹${formatNumber(c.revenue)}`,
]);

/** Phones keep purchases and revenue, as the app's narrow tables do. */
const PHONE_HIDDEN = (column: number) => (column === 1 || column === 2 ? "max-sm:hidden" : "");

const FUNNEL = [
  { label: "Click", icon: MousePointerClick, from: 1 },
  { label: "Visit", icon: Eye, from: 2 },
  { label: "Signup", icon: UserPlus, from: 3 },
  { label: "Purchase", icon: ShoppingBag, from: 4 },
] as const;

/** What Linkto writes down, in the home page's record style: "visit → emma". */
function Recorded({ event, amount }: { event: string; amount?: string }) {
  return (
    <p className="hiw-pop inline-flex items-center gap-2 rounded-full bg-white px-3.5 py-1.5 font-mono text-xs text-slate-500 shadow-xs ring-1 ring-slate-200">
      <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden />
      <span>
        {event} recorded
        {amount && <span className="text-slate-900"> {amount}</span>}
        <span aria-hidden className="mx-1.5 text-slate-500">
          →
        </span>
        <span className="sr-only"> credited to </span>
        <span className="font-medium text-slate-900">emma</span>
      </span>
    </p>
  );
}

/** A page on the brand's site: its address, then its content. No window chrome. */
function Browser({ url, children }: { url: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="w-full max-w-md overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-900 shadow-raised">
      <p className="truncate border-b border-slate-200 px-4 py-2.5 font-mono text-[11px] text-slate-500">{url}</p>
      <div className="p-4">{children}</div>
    </div>
  );
}

function Scene({ index }: { index: number }) {
  switch (index) {
    case 0:
      return (
        <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-4 text-slate-900 shadow-raised">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-primary-100 text-sm font-semibold text-primary-800">
              A
            </span>
            <div>
              <p className="text-sm font-semibold">emma.cooks</p>
              <p className="text-xs text-slate-600">Sponsored by Acme</p>
            </div>
          </div>
          <div
            className="mt-3 flex h-24 items-end rounded-lg bg-primary-50 p-3 text-sm font-semibold tracking-tight text-primary-900"
            aria-hidden
          >
            Acme · Christmas sale
          </div>
          <p className="mt-3 text-sm">My festive picks are live. Link below.</p>
          <p className="hiw-pop mt-2 truncate rounded-lg bg-primary-50 px-2.5 py-2 font-mono text-xs text-primary-800 ring-1 ring-primary-200">
            linkto.in/acme/christmas/k3j9/<span className="font-semibold text-slate-900">emma</span>
          </p>
          <div className="mt-3 flex gap-4 text-slate-500" aria-hidden>
            <Heart className="h-4 w-4" />
            <MessageCircle className="h-4 w-4" />
            <Send className="h-4 w-4" />
          </div>
        </div>
      );
    case 1:
      return (
        <div className="flex w-full max-w-md flex-col items-center gap-4">
          <p className="w-full truncate rounded-lg border border-slate-200 bg-white px-3 py-3 text-center font-mono text-sm text-slate-700 shadow-xs">
            linkto.in/acme/christmas/k3j9/emma
          </p>
          <div className="hiw-pop flex items-center gap-2 text-xs font-medium text-primary-800">
            <MousePointerClick className="h-4 w-4" aria-hidden />
            Click recorded for emma
          </div>
          <span className="h-6 w-px bg-slate-300" aria-hidden />
          <p className="hiw-pop-late w-full truncate rounded-lg border border-primary-200 bg-white px-3 py-3 text-center font-mono text-sm text-slate-900 shadow-xs">
            acme.com/sale
            <span className="rounded bg-primary-50 px-1 text-primary-800">?lt_id=k3J9xQ2m</span>
          </p>
          <p className="hiw-pop-late text-center text-xs text-slate-500">
            The tag is unique to this one click.
          </p>
        </div>
      );
    case 2:
      return (
        <div className="flex w-full flex-col items-center gap-4">
          <Browser url="acme.com/sale">
            <p className="text-sm font-semibold">Acme · Christmas sale</p>
            <div className="mt-3 grid grid-cols-3 gap-2" aria-hidden>
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-14 rounded-lg bg-slate-100" />
              ))}
            </div>
          </Browser>
          <Recorded event="visit" />
        </div>
      );
    case 3:
      return (
        <div className="flex w-full flex-col items-center gap-4">
          <Browser url="acme.com/welcome">
            <p className="text-sm font-semibold">Create your account</p>
            <div className="mt-3 space-y-2" aria-hidden>
              <div className="h-8 rounded-md bg-slate-100" />
              <div className="h-8 rounded-md bg-slate-100" />
            </div>
            <p className="mt-3 rounded-md bg-slate-900 py-2 text-center text-xs font-medium text-white">
              Account created
            </p>
          </Browser>
          <Recorded event="signup" />
        </div>
      );
    case 4:
      return (
        <div className="flex w-full flex-col items-center gap-4">
          <Browser url="acme.com/order-confirmed">
            <p className="text-sm font-semibold">Order confirmed</p>
            <div className="mt-3 flex items-center justify-between rounded-lg bg-slate-100 px-3 py-2.5 text-sm">
              <span className="text-slate-600">Order #1001</span>
              <span className="font-semibold tabular-nums">₹1,499</span>
            </div>
          </Browser>
          <Recorded event="purchase" amount="₹1,499" />
        </div>
      );
    default:
      return (
        <div className="w-full max-w-md overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-900 shadow-raised">
          <p className="border-b border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-900">
            Christmas sale · results by creator
          </p>
          <table className="w-full text-xs sm:text-sm">
            <thead>
              <tr className="bg-slate-50 text-xs text-slate-500">
                {["Creator", "Clicks", "Signups", "Purchases", "Revenue"].map((h, i) => (
                  <th
                    key={h}
                    scope="col"
                    className={`px-3 py-2 font-medium ${i ? "text-right" : "text-left"} ${PHONE_HIDDEN(i)}`}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {RESULT_ROWS.map((row, r) => (
                <tr
                  key={row[0]}
                  className="hiw-row border-t border-slate-100"
                  style={{ animationDelay: `${0.25 + r * 0.35}s` }}
                >
                  {row.map((cell, i) => (
                    <td
                      key={i}
                      className={`px-3 py-2 ${i ? "text-right text-slate-700" : "font-medium"} ${i === 4 ? "font-medium text-slate-900" : ""} ${PHONE_HIDDEN(i)}`}
                    >
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="border-t border-slate-200 px-4 py-2 text-xs text-slate-500">Example data</p>
        </div>
      );
  }
}

/**
 * Animated explainer: six short scenes that follow one click from a
 * creator's post to a purchase and into the report. Plays while on screen;
 * can be paused, replayed and stepped through.
 */
export function HowItWorksPlayer({ autoPlay = true }: { autoPlay?: boolean }) {
  const [scene, setScene] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [finished, setFinished] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const userPaused = useRef(false);

  // Start when scrolled into view, stop when scrolled away. Visitors who
  // prefer reduced motion get the first scene and the controls only.
  useEffect(() => {
    if (!autoPlay) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const node = rootRef.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          if (!userPaused.current) setPlaying(true);
        } else {
          setPlaying(false);
        }
      },
      { threshold: 0.5 }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [autoPlay]);

  useEffect(() => {
    if (!playing) return;
    const timer = setTimeout(() => {
      if (scene === SCENES.length - 1) {
        setPlaying(false);
        setFinished(true);
        userPaused.current = true;
      } else {
        setScene(scene + 1);
      }
    }, SCENE_MS);
    return () => clearTimeout(timer);
  }, [playing, scene]);

  const toggle = () => {
    if (finished) {
      setFinished(false);
      setScene(0);
      userPaused.current = false;
      setPlaying(true);
      return;
    }
    userPaused.current = playing;
    setPlaying(!playing);
  };

  const jump = (index: number) => {
    setFinished(false);
    setScene(index);
  };

  const current = SCENES[scene];
  const ControlIcon = finished ? RotateCcw : playing ? Pause : Play;
  const controlLabel = finished ? "Replay" : playing ? "Pause" : "Play";

  return (
    <div
      ref={rootRef}
      role="region"
      aria-label="How Linkto tracks a click through to a purchase"
      className="overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900"
    >
      <div className="grid lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        <div key={`text-${scene}`} className="hiw-in p-6 sm:p-8 lg:self-center lg:p-10">
          <p className="font-mono text-13 tabular-nums text-slate-500">
            <span className="text-slate-900">{String(scene + 1).padStart(2, "0")}</span> /{" "}
            {String(SCENES.length).padStart(2, "0")}
          </p>
          <h2 className="mt-3 text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">{current.title}</h2>
          <p className="mt-3 text-base leading-7 text-slate-600">{current.body}</p>
        </div>
        <div className="flex min-h-[320px] items-center justify-center border-t border-slate-200 bg-slate-50 p-5 sm:min-h-[380px] sm:p-8 lg:border-l lg:border-t-0">
          <div key={`stage-${scene}`} className="hiw-in flex w-full justify-center">
            <Scene index={scene} />
          </div>
        </div>
      </div>

      {/* Phones drop the icons and tighten the chips and gaps, so the four steps keep to one line down to 360px. */}
      <ol
        aria-label="What has been tracked so far"
        className="flex flex-wrap items-center justify-center gap-x-2 gap-y-2 border-t border-slate-200 px-4 py-4 max-sm:gap-x-1.5 max-sm:px-3"
      >
        {FUNNEL.map((step, i) => {
          const done = scene >= step.from;
          return (
            <li key={step.label} className="flex items-center gap-2 max-sm:gap-1.5">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ring-1 transition-colors duration-500 max-sm:px-2.5 ${
                  done
                    ? "bg-primary-50 text-primary-800 ring-primary-200"
                    : "bg-white text-slate-500 ring-slate-200"
                }`}
              >
                <step.icon className="h-3.5 w-3.5 max-sm:hidden" aria-hidden />
                {step.label}
                {done && <span className="sr-only"> (tracked)</span>}
              </span>
              {i < FUNNEL.length - 1 && (
                <span className="text-slate-500" aria-hidden>
                  →
                </span>
              )}
            </li>
          );
        })}
      </ol>

      <div className="flex items-center gap-3 border-t border-slate-200 bg-slate-50 px-4 py-3">
        <button
          type="button"
          onClick={toggle}
          aria-label={controlLabel}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-900 text-white hover:bg-slate-800"
        >
          <ControlIcon className="h-4 w-4" aria-hidden />
        </button>
        <div className="flex flex-1 items-center gap-1.5">
          {SCENES.map((s, i) => (
            <button
              key={s.title}
              type="button"
              onClick={() => jump(i)}
              aria-label={`Step ${i + 1}: ${s.title}`}
              aria-current={i === scene ? "step" : undefined}
              className="group flex h-10 flex-1 items-center"
            >
              <span className="relative h-1.5 w-full overflow-hidden rounded-full bg-slate-200 group-hover:bg-slate-300">
                <span
                  key={`${i}-${scene}-${playing}`}
                  className={`absolute inset-y-0 left-0 rounded-full bg-primary-600 ${
                    i < scene || (i === scene && finished)
                      ? "w-full"
                      : i === scene
                        ? playing
                          ? "hiw-progress"
                          : "w-1/12"
                        : "w-0"
                  }`}
                  style={i === scene && playing ? { animationDuration: `${SCENE_MS}ms` } : undefined}
                />
              </span>
            </button>
          ))}
        </div>
        <span className="hidden shrink-0 text-xs tabular-nums text-slate-500 sm:inline">
          {scene + 1} / {SCENES.length}
        </span>
      </div>
    </div>
  );
}
