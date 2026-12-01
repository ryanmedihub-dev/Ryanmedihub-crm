"use client";

import { Search, SlidersHorizontal, X } from "lucide-react";
import { buttonClass, inputClass } from "@/components/ui";

/* Filter controls shared by the role /reports pages. Presentational only: state stays in each page. */

// Quick-pick group (date presets, branches). options: strings or { value, label }.
export function Segmented({ label, options, value, onChange }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex flex-wrap gap-0.5 p-0.5 bg-gray-100 rounded-lg">
      {options.map((o) => {
        const v = typeof o === "string" ? o : o.value;
        const text = typeof o === "string" ? o : o.label;
        const on = v === value;
        return (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(v)}
            className={`h-7 px-2.5 rounded-md text-[13px] font-medium whitespace-nowrap transition-colors duration-150 ${
              on ? "bg-white text-gray-900 shadow-xs" : "text-gray-600 hover:text-gray-900"
            }`}
          >
            {text}
          </button>
        );
      })}
    </div>
  );
}

export function SearchField({ value, onChange, placeholder = "Search reports", className = "" }) {
  return (
    <div className={`relative ${className}`}>
      <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" aria-hidden />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className={inputClass(false, "pl-9 pr-8")}
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange("")}
          aria-label="Clear search"
          className="absolute right-2 top-1/2 -translate-y-1/2 grid place-items-center w-5 h-5 rounded text-gray-400 hover:text-gray-700"
        >
          <X className="w-3.5 h-3.5" aria-hidden />
        </button>
      )}
    </div>
  );
}

// Label above a control. `inline` puts the label to the left (for quick-pick rows).
export function FilterField({ label, hint, inline, children, className = "" }) {
  if (inline)
    return (
      <div className={`flex flex-wrap items-center gap-x-3 gap-y-1.5 ${className}`}>
        <span className="w-14 shrink-0 text-xs font-medium text-gray-500">{label}</span>
        {children}
      </div>
    );
  return (
    <label className={`block min-w-0 ${className}`}>
      <span className="block mb-1.5 text-xs font-medium text-gray-600">{label}</span>
      {children}
      {hint && <span className="block mt-1 text-xs text-gray-400">{hint}</span>}
    </label>
  );
}

export function MoreFiltersButton({ open, count, onClick }) {
  return (
    <button type="button" onClick={onClick} aria-expanded={open} className={buttonClass("secondary", "md", open ? "border-indigo-300 text-indigo-700" : "")}>
      <SlidersHorizontal className="w-4 h-4" aria-hidden />
      More filters
      {count > 0 && (
        <span className="grid place-items-center min-w-5 h-5 px-1 rounded-full bg-indigo-600 text-white text-[11px] font-semibold tabular-nums">{count}</span>
      )}
    </button>
  );
}

export function ClearButton({ onClick, label = "Clear all" }) {
  return (
    <button type="button" onClick={onClick} className={buttonClass("ghost")}>
      <X className="w-4 h-4" aria-hidden />
      {label}
    </button>
  );
}

// The panel that holds the less-used selects; grid of FilterFields.
export function AdvancedFilters({ children, cols = "lg:grid-cols-4" }) {
  return <div className={`expand-in grid grid-cols-1 sm:grid-cols-2 ${cols} gap-4 pt-4 border-t border-gray-100`}>{children}</div>;
}

export const selectClass = inputClass(false, "pr-8");
