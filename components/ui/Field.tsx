"use client";

import {
  cloneElement,
  forwardRef,
  isValidElement,
  useId,
  type InputHTMLAttributes,
  type ReactElement,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import { cn } from "./cn";

// 16px text below `sm` so iOS does not zoom the page when a field is focused.
const CONTROL =
  "rounded-lg border bg-white px-3 text-base sm:text-sm text-slate-900 placeholder:text-slate-500 shadow-xs outline-none transition-[border-color,box-shadow] duration-150 hover:border-slate-400 focus:border-primary-500 focus:ring-[3px] focus:ring-primary-500/20 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500 disabled:hover:border-slate-300 read-only:bg-slate-50";

const HEIGHT = "h-9 pointer-coarse:h-10";

type ControlExtras = { invalid?: boolean };

const borderFor = (invalid?: boolean) =>
  invalid
    ? "border-rose-400 hover:border-rose-500 focus:border-rose-500 focus:ring-rose-500/20"
    : "border-slate-300";

export const Input = forwardRef<
  HTMLInputElement,
  InputHTMLAttributes<HTMLInputElement> & ControlExtras & { fullWidth?: boolean }
>(function Input({ className, invalid, fullWidth = true, ...rest }, ref) {
  return (
    <input
      ref={ref}
      aria-invalid={invalid || undefined}
      className={cn(CONTROL, HEIGHT, fullWidth && "w-full", borderFor(invalid), className)}
      {...rest}
    />
  );
});

export const Textarea = forwardRef<
  HTMLTextAreaElement,
  TextareaHTMLAttributes<HTMLTextAreaElement> & ControlExtras
>(function Textarea({ className, invalid, rows = 3, ...rest }, ref) {
  return (
    <textarea
      ref={ref}
      rows={rows}
      aria-invalid={invalid || undefined}
      className={cn(CONTROL, "w-full resize-y py-2 leading-5", borderFor(invalid), className)}
      {...rest}
    />
  );
});

export const Select = forwardRef<
  HTMLSelectElement,
  SelectHTMLAttributes<HTMLSelectElement> & ControlExtras & { fullWidth?: boolean }
>(function Select({ className, invalid, fullWidth = true, ...rest }, ref) {
  return (
    <select
      ref={ref}
      aria-invalid={invalid || undefined}
      className={cn(
        CONTROL,
        HEIGHT,
        "ui-select truncate pr-8 font-medium text-slate-800",
        fullWidth && "w-full",
        borderFor(invalid),
        className
      )}
      {...rest}
    />
  );
});

/**
 * Label + control + hint/error, wired together for assistive tech
 * (htmlFor/id, aria-describedby, aria-invalid). Pass exactly one control.
 */
export function Field({
  label,
  hint,
  error,
  optional,
  children,
  className,
}: {
  label: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  optional?: boolean;
  children: ReactElement<{ id?: string; "aria-describedby"?: string; invalid?: boolean }>;
  className?: string;
}) {
  const autoId = useId();
  const controlId = (isValidElement(children) && children.props.id) || autoId;
  const hintId = hint ? `${controlId}-hint` : undefined;
  const errorId = error ? `${controlId}-error` : undefined;
  const describedBy = [errorId, hintId].filter(Boolean).join(" ") || undefined;

  return (
    <div className={cn("min-w-0", className)}>
      <label htmlFor={controlId} className="mb-1.5 block text-13 font-medium text-slate-700">
        {label}
        {optional && <span className="ml-1 font-normal text-slate-500">(optional)</span>}
      </label>
      {cloneElement(children, {
        id: controlId,
        "aria-describedby": describedBy,
        invalid: Boolean(error) || children.props.invalid,
      })}
      {error && (
        <p id={errorId} className="mt-1.5 text-13 text-rose-700" role="alert">
          {error}
        </p>
      )}
      {hint && !error && (
        <p id={hintId} className="mt-1.5 text-xs leading-5 text-slate-500">
          {hint}
        </p>
      )}
    </div>
  );
}

/** Checkbox with a title and optional description, full row clickable. */
export function CheckboxField({
  checked,
  onChange,
  title,
  description,
  disabled,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="flex items-start gap-3">
      <input
        id={id}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        aria-describedby={description ? `${id}-desc` : undefined}
        className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-400 accent-slate-900"
      />
      <div className="min-w-0">
        <label htmlFor={id} className="block text-sm font-medium text-slate-800">
          {title}
        </label>
        {description && (
          <p id={`${id}-desc`} className="mt-0.5 text-xs leading-5 text-slate-500">
            {description}
          </p>
        )}
      </div>
    </div>
  );
}
