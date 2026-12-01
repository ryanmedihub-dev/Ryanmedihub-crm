"use client";

/*
 * SearchableSelect: object-option picker (patients, employees, medicines, vendors…).
 * API unchanged for existing callers:
 *   options, value, onChange(value, option), placeholder, displayKey, valueKey, formatOption,
 *   disabled, onSearch (server-side search, debounced), searching.
 * Rendering, keyboard support and positioning come from the shared Combobox.
 */

import { useEffect, useMemo, useState } from "react";
import Combobox from "@/components/ui/Combobox";

export default function SearchableSelect({
  options = [],
  value,
  onChange,
  placeholder = "Search…",
  displayKey = "label",
  valueKey = "value",
  formatOption,
  disabled = false,
  onSearch,
  searching = false,
  error,
  className,
  id,
  required,
  ...aria
}) {
  const labelOf = (o) => (formatOption ? formatOption(o) : String(o?.[displayKey] ?? ""));
  const byKey = useMemo(() => {
    const m = new Map();
    for (const o of options) m.set(String(o?.[valueKey]), o);
    return m;
  }, [options, valueKey]);
  const items = useMemo(
    () => options.map((o) => ({ key: String(o?.[valueKey]), label: labelOf(o) })),
    [options, valueKey, formatOption, displayKey], // eslint-disable-line react-hooks/exhaustive-deps
  );

  // Keep showing the chosen option after a server search replaces `options`.
  const [cached, setCached] = useState(null);
  const key = value === undefined || value === null ? "" : String(value);
  useEffect(() => {
    if (!key) setCached(null);
    else if (byKey.has(key)) setCached(byKey.get(key));
  }, [key, byKey]);
  const selectedLabel = key ? (byKey.has(key) ? labelOf(byKey.get(key)) : cached && String(cached[valueKey]) === key ? labelOf(cached) : key) : "";

  return (
    <Combobox
      items={items}
      selectedKey={key}
      selectedLabel={selectedLabel}
      onSelect={(it) => {
        if (!it) onChange("", null);
        else onChange(byKey.get(it.key)?.[valueKey] ?? it.key, byKey.get(it.key));
      }}
      clearable
      placeholder={placeholder}
      searchPlaceholder="Type to search…"
      disabled={disabled}
      onQuery={onSearch}
      loading={searching}
      error={error}
      className={className}
      id={id}
      required={required}
      {...Object.fromEntries(Object.entries(aria).filter(([k]) => k.startsWith("aria-")))}
    />
  );
}
