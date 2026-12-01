"use client";

/*
 * Labelled searchable multi-select for filter panels.
 * Props unchanged: label, value (array), onChange(array), options [{value,label}], icon, allLabel, placeholder.
 * The picker itself is the shared MultiCombobox.
 */

import { useId } from "react";
import MultiCombobox from "@/components/ui/MultiCombobox";

export default function SearchableMultiSelect({ label, value = [], onChange, options = [], icon, allLabel = "All", placeholder = "Search…" }) {
  const id = useId();
  return (
    <div>
      <div className="flex items-center justify-between h-5 mb-1">
        <label htmlFor={id} className="text-xs font-medium text-gray-600">{label}</label>
        {value.length > 0 && (
          <span className="inline-flex items-center justify-center min-w-5 h-5 px-1.5 rounded-full bg-indigo-600 text-[11px] font-semibold text-white tabular-nums">
            {value.length}
          </span>
        )}
      </div>
      <MultiCombobox id={id} options={options} value={value} onChange={onChange} icon={icon} allLabel={allLabel} searchPlaceholder={placeholder} />
    </div>
  );
}
