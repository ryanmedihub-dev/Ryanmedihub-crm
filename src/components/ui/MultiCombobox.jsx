"use client";

/*
 * MultiCombobox: the one searchable multi-select (filters).
 * options: [{ value, label }], value: array of selected values, onChange(nextArray).
 * - Search inside the panel (case-insensitive, partial, highlighted).
 * - Checkbox rows; "Select all" applies to the current matches; "Clear" empties.
 * - Selected values show as removable chips at the top of the panel.
 * - Keyboard: ArrowUp/Down, Home/End, Enter or Space toggles, Escape closes, Tab closes.
 * - Fixed-position panel portalled into the open <dialog> (or <body>): never clipped, flips up.
 */

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Search, X } from "lucide-react";

const norm = (s) => String(s ?? "").toLowerCase();

function Highlight({ text, query }) {
  const t = String(text ?? "");
  const q = query.trim();
  const i = q ? norm(t).indexOf(norm(q)) : -1;
  if (i < 0) return t;
  return (<>{t.slice(0, i)}<mark className="bg-indigo-100 text-inherit rounded-[2px]">{t.slice(i, i + q.length)}</mark>{t.slice(i + q.length)}</>);
}

export default function MultiCombobox({
  options = [],
  value = [],
  onChange,
  allLabel = "All",
  searchPlaceholder = "Search…",
  icon: Icon,
  className = "",
  id,
  ...aria
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [pos, setPos] = useState(null);
  const [host, setHost] = useState(null);
  const triggerRef = useRef(null);
  const panelRef = useRef(null);
  const inputRef = useRef(null);
  const listRef = useRef(null);
  const listId = useId();

  const selected = useMemo(() => new Set(value), [value]);
  const labelOf = (v) => options.find((o) => o.value === v)?.label ?? String(v);
  const filtered = useMemo(() => {
    const q = norm(query.trim());
    return q ? options.filter((o) => norm(o.label).includes(q)) : options;
  }, [options, query]);
  const allShownSelected = filtered.length > 0 && filtered.every((o) => selected.has(o.value));

  const summary = value.length === 0 ? allLabel : value.length === 1 ? labelOf(value[0]) : `${value.length} selected`;

  const place = () => {
    const r = triggerRef.current?.getBoundingClientRect();
    if (!r) return;
    const vh = window.innerHeight, vw = window.innerWidth;
    const width = Math.min(Math.max(r.width, 260), vw - 16);
    const left = Math.min(Math.max(8, r.left), vw - width - 8);
    const below = vh - r.bottom, above = r.top;
    const up = below < 320 && above > below;
    const maxH = Math.max(200, Math.min(380, (up ? above : below) - 12));
    setPos(up ? { left, width, bottom: vh - r.top + 4, maxH, up } : { left, width, top: r.bottom + 4, maxH, up });
  };
  const openPanel = () => {
    setHost(triggerRef.current?.closest("dialog[open]") || document.body);
    setQuery("");
    setActive(0);
    place();
    setOpen(true);
  };
  const closePanel = (refocus = true) => {
    setOpen(false);
    setQuery("");
    if (refocus) triggerRef.current?.focus({ preventScroll: true });
  };

  useLayoutEffect(() => {
    if (!open) return;
    inputRef.current?.focus({ preventScroll: true });
    const onMove = () => place();
    const onDown = (e) => {
      if (triggerRef.current?.contains(e.target) || panelRef.current?.contains(e.target)) return;
      closePanel(false);
    };
    window.addEventListener("resize", onMove);
    window.addEventListener("scroll", onMove, true);
    document.addEventListener("mousedown", onDown);
    return () => {
      window.removeEventListener("resize", onMove);
      window.removeEventListener("scroll", onMove, true);
      document.removeEventListener("mousedown", onDown);
    };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { setActive(0); }, [query]);
  useEffect(() => {
    if (open) listRef.current?.querySelector(`[data-i="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  const toggle = (v) => onChange(selected.has(v) ? value.filter((x) => x !== v) : [...value, v]);
  const toggleAllShown = () => {
    const shown = filtered.map((o) => o.value);
    onChange(allShownSelected ? value.filter((v) => !shown.includes(v)) : [...new Set([...value, ...shown])]);
  };

  const onInputKey = (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((i) => Math.min(i + 1, filtered.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => Math.max(i - 1, 0)); }
    else if (e.key === "Home") { e.preventDefault(); setActive(0); }
    else if (e.key === "End") { e.preventDefault(); setActive(Math.max(0, filtered.length - 1)); }
    else if (e.key === "Enter" || (e.key === " " && !query)) { e.preventDefault(); if (filtered[active]) toggle(filtered[active].value); }
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closePanel(); }
    else if (e.key === "Tab") closePanel(false);
  };

  return (
    <div className={`relative w-full ${className}`}>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        onClick={() => (open ? closePanel() : openPanel())}
        onKeyDown={(e) => { if (["ArrowDown", "Enter", " "].includes(e.key)) { e.preventDefault(); openPanel(); } }}
        className={`flex items-center gap-2 w-full h-9 ${Icon ? "pl-9" : "pl-3"} ${value.length ? "pr-14" : "pr-8"} text-left text-sm bg-white border rounded-lg shadow-xs transition-[border-color,box-shadow] duration-150
          ${open ? "border-indigo-500 ring-3 ring-indigo-500/15" : value.length ? "border-gray-300 hover:border-gray-400" : "border-gray-200 hover:border-gray-300"}
          focus:outline-none focus-visible:border-indigo-500 focus-visible:ring-3 focus-visible:ring-indigo-500/15`}
        {...aria}
      >
        <span className={`truncate ${value.length ? "text-gray-900" : "text-gray-500"}`}>{summary}</span>
      </button>
      {Icon && <Icon aria-hidden className={`pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 ${value.length || open ? "text-gray-600" : "text-gray-400"}`} />}
      <ChevronDown aria-hidden className={`pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
      {value.length > 0 && (
        <button type="button" aria-label="Clear all" onClick={() => onChange([])}
          className="absolute right-7 top-1/2 -translate-y-1/2 grid place-items-center w-5 h-5 rounded text-gray-400 hover:text-gray-700 hover:bg-gray-100">
          <X className="w-3.5 h-3.5" aria-hidden />
        </button>
      )}

      {open && host && pos && createPortal(
        <div
          ref={panelRef}
          className="pop-in fixed z-[80] flex flex-col rounded-xl border border-gray-200 bg-white shadow-xl overflow-hidden"
          style={{ left: pos.left, width: pos.width, top: pos.top, bottom: pos.bottom, maxHeight: pos.maxH, transformOrigin: pos.up ? "bottom" : "top" }}
        >
          <div className="relative p-2 border-b border-gray-100">
            <Search aria-hidden className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={onInputKey}
              placeholder={searchPlaceholder}
              role="searchbox"
              aria-controls={listId}
              aria-activedescendant={filtered[active] ? `${listId}-${active}` : undefined}
              autoComplete="off"
              className="w-full h-8 pl-8 pr-2 text-sm text-gray-900 bg-gray-50 border border-gray-200 rounded-lg placeholder:text-gray-400 focus:outline-none focus:bg-white focus:border-indigo-500 focus:ring-3 focus:ring-indigo-500/15"
            />
          </div>

          {value.length > 0 && (
            <div className="flex flex-wrap gap-1 px-2 py-2 border-b border-gray-100 max-h-24 overflow-y-auto">
              {value.map((v) => (
                <span key={String(v)} className="inline-flex items-center gap-1 h-6 pl-2 pr-1 rounded-md bg-indigo-50 text-xs font-medium text-indigo-800">
                  <span className="truncate max-w-40">{labelOf(v)}</span>
                  <button type="button" aria-label={`Remove ${labelOf(v)}`} onClick={() => toggle(v)} className="grid place-items-center w-4 h-4 rounded hover:bg-indigo-100">
                    <X className="w-3 h-3" aria-hidden />
                  </button>
                </span>
              ))}
            </div>
          )}

          <div className="flex items-center justify-between px-3 py-1.5 border-b border-gray-100 text-xs">
            <button type="button" onClick={toggleAllShown} disabled={!filtered.length} className="font-medium text-indigo-700 hover:underline underline-offset-2 disabled:opacity-40">
              {allShownSelected ? "Unselect" : "Select"} {query.trim() ? "matches" : "all"}
            </button>
            <span className="text-gray-500 tabular-nums">{value.length} selected</span>
          </div>

          <ul id={listId} ref={listRef} role="listbox" aria-multiselectable="true" className="flex-1 overflow-y-auto p-1 overscroll-contain">
            {filtered.length === 0 ? (
              <li className="px-3 py-6 text-center text-sm text-gray-500">{query.trim() ? `No matches for “${query.trim()}”` : "No options"}</li>
            ) : (
              filtered.map((o, i) => {
                const on = selected.has(o.value);
                return (
                  <li
                    key={String(o.value)}
                    id={`${listId}-${i}`}
                    data-i={i}
                    role="option"
                    aria-selected={on}
                    onMouseMove={() => active !== i && setActive(i)}
                    onMouseDown={(e) => { e.preventDefault(); toggle(o.value); }}
                    className={`flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm cursor-pointer select-none ${i === active ? "bg-indigo-50 text-indigo-900" : "text-gray-700"}`}
                  >
                    <span aria-hidden className={`grid place-items-center w-4 h-4 shrink-0 rounded border transition-colors duration-150 ${on ? "bg-indigo-600 border-indigo-600 text-white" : "bg-white border-gray-300"}`}>
                      {on && <Check className="w-3 h-3" strokeWidth={3} />}
                    </span>
                    <span className="min-w-0 truncate"><Highlight text={o.label} query={query} /></span>
                  </li>
                );
              })
            )}
          </ul>
        </div>,
        host,
      )}
    </div>
  );
}
