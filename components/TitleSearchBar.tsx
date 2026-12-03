"use client";

import { Search, X } from "lucide-react";
import { cn } from "@/components/ui/cn";

interface TitleSearchBarProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  /** Accessible name; defaults to the placeholder. */
  label?: string;
  className?: string;
}

/** Search field for filtering a list on the page (links, projects, creators). */
export function TitleSearchBar({
  value,
  onChange,
  placeholder = "Search…",
  label,
  className = "",
}: TitleSearchBarProps) {
  return (
    <div className={cn("relative", className)}>
      <Search
        className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500"
        aria-hidden
      />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape" && value) {
            e.stopPropagation();
            onChange("");
          }
        }}
        placeholder={placeholder}
        aria-label={label ?? placeholder.replace(/\.{3}|…$/, "")}
        className="h-9 w-full rounded-lg border border-slate-300 bg-white pl-8 pr-8 text-base text-slate-900 shadow-xs outline-none transition-[border-color,box-shadow] duration-150 placeholder:text-slate-500 hover:border-slate-400 focus:border-primary-500 focus:ring-[3px] focus:ring-primary-500/20 sm:text-sm pointer-coarse:h-10 [&::-webkit-search-cancel-button]:hidden"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange("")}
          className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
          aria-label="Clear search"
        >
          <X className="h-4 w-4" aria-hidden />
        </button>
      )}
    </div>
  );
}
