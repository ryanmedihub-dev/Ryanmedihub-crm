"use client";

/*
 * Unlabelled searchable multi-select (patient table filters).
 * Props unchanged: values (array), onChange(array), options [{value,label}], placeholder, className.
 * The picker itself is the shared MultiCombobox.
 */

import MultiCombobox from "@/components/ui/MultiCombobox";

export default function MultiSelect({ values = [], onChange, options = [], placeholder = "All", className = "" }) {
  return <MultiCombobox options={options} value={values} onChange={onChange} allLabel={placeholder} className={className} />;
}
