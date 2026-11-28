"use client";

import { useId, type ReactNode } from "react";
import { cn } from "./cn";

/** Accessible on/off switch with a visible label. */
export function Switch({
  checked,
  onChange,
  label,
  description,
  className,
  disabled = false,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: ReactNode;
  description?: ReactNode;
  className?: string;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-describedby={description ? `${id}-desc` : undefined}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-200 disabled:opacity-50",
          "before:absolute before:-inset-2 before:content-['']",
          checked ? "bg-slate-900" : "bg-slate-300 hover:bg-slate-400"
        )}
      >
        <span
          className={cn(
            "inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-200 ease-out-quint",
            checked ? "translate-x-[18px]" : "translate-x-0.5"
          )}
        />
      </button>
      <div className="min-w-0">
        <label htmlFor={id} className="block cursor-pointer text-13 font-medium leading-5 text-slate-800">
          {label}
        </label>
        {description && (
          <p id={`${id}-desc`} className="text-xs leading-4 text-slate-500">
            {description}
          </p>
        )}
      </div>
    </div>
  );
}
