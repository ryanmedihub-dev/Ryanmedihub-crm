"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { SearchField } from "@/components/reports/FilterBar";
import { Select } from "@/components/ui";

// A select whose first choice is "everything" (allLabel renames it). options: ["a"] or [{ value, label }].
export function FilterSelect({ label, allLabel, value, options = [], onChange, className = "md:w-40" }) {
  return (
    <Select aria-label={label} value={value || ""} onChange={(e) => onChange(e.target.value)} className={`w-full ${className}`}>
      <option value="">{allLabel || `${label}: all`}</option>
      {options.map((o) => {
        const { value: v, label: text } = typeof o === "string" ? { value: o, label: o } : o;
        return <option key={v} value={v}>{text}</option>;
      })}
    </Select>
  );
}

// Search box that waits until the typing stops.
export function FilterSearch({ value, onChange, placeholder = "Name or phone" }) {
  const [text, setText] = useState(value || "");
  useEffect(() => { setText(value || ""); }, [value]);
  useEffect(() => {
    if (text.trim() === (value || "")) return;
    const t = setTimeout(() => onChange(text.trim()), 350);
    return () => clearTimeout(t);
  }, [text]); // eslint-disable-line react-hooks/exhaustive-deps
  return <SearchField value={text} onChange={setText} placeholder={placeholder} className="col-span-2 md:w-56" />;
}

// A filter that was set by a click elsewhere on the page, with a way out.
export function FilterChip({ children, onClear }) {
  return (
    <button type="button" onClick={onClear} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-50 px-3 text-[13px] font-medium text-indigo-800 hover:bg-indigo-100">
      {children}<X className="h-3.5 w-3.5" aria-hidden /><span className="sr-only">Remove this filter</span>
    </button>
  );
}

// Employees as select options; those who left are marked.
export const employeeOptions = (employees = [], noneLabel) => [
  ...(noneLabel ? [{ value: "none", label: noneLabel }] : []),
  ...employees.map((e) => ({ value: e.id, label: `${e.name}${e.branch ? ` · ${e.branch}` : ""}${e.active ? "" : " (left)"}` })),
];
