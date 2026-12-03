"use client";

import { useId, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button, Input } from "@/components/ui";
import { normalizeSubmission, stepSubmission } from "@/lib/creator-handles";

function ordinal(n: number): string {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  return `${n}${["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
}

/**
 * Which post the URLs are for: sub1, sub2, … Stepping or typing a valid value
 * changes it at once; an invalid entry leaves the last valid value in use and
 * says so.
 */
export function SubmissionPicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (submission: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  const id = useId();
  const invalid = normalizeSubmission(draft) === null;
  const number = Number(value.slice(3));

  const step = (delta: number) => {
    const next = stepSubmission(value, delta);
    setDraft(next);
    onChange(next);
  };

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <label htmlFor={id} className="text-13 font-medium text-slate-700">
        Post
      </label>
      <div className="flex items-center gap-0.5">
        <Button
          variant="ghost"
          size="sm"
          icon={ChevronLeft}
          label="Previous post"
          disabled={number <= 1}
          onClick={() => step(-1)}
        />
        <Input
          id={id}
          value={draft}
          invalid={invalid}
          fullWidth={false}
          inputMode="text"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          aria-describedby={`${id}-hint`}
          onChange={(e) => {
            setDraft(e.target.value);
            const next = normalizeSubmission(e.target.value);
            if (next) onChange(next);
          }}
          onBlur={() => setDraft(value)}
          onKeyDown={(e) => {
            if (e.key === "ArrowUp") {
              e.preventDefault();
              step(1);
            } else if (e.key === "ArrowDown") {
              e.preventDefault();
              step(-1);
            }
          }}
          className="h-8 w-[4.75rem] px-2 text-center font-mono"
        />
        <Button variant="ghost" size="sm" icon={ChevronRight} label="Next post" onClick={() => step(1)} />
      </div>
      {invalid ? (
        <p id={`${id}-hint`} role="alert" className="basis-full text-xs leading-5 text-rose-700 sm:basis-auto">
          Use sub1, sub2, sub3… The URLs still end in /{value}.
        </p>
      ) : (
        <p id={`${id}-hint`} className="basis-full text-xs leading-5 text-slate-500 sm:basis-auto">
          {value === "sub1"
            ? "For each creator's 1st post. Use sub2 for their 2nd."
            : `For each creator's ${ordinal(number)} post: the URLs end in /${value}.`}
        </p>
      )}
    </div>
  );
}
