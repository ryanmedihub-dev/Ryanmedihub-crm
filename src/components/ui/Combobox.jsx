"use client";

/*
 * Combobox: the one searchable picker behind SearchableSelect and SmartSelect.
 *
 * items: [{ key, label, disabled?, hint? }]   (key is a string)
 * - Search box inside the panel: case-insensitive partial match, matched text highlighted.
 * - Keyboard: on the trigger, ArrowDown / Enter / Space or a typed character opens; in the panel,
 *   Arrow keys / Home / End move, Enter picks, Escape closes (without closing a surrounding modal),
 *   Tab closes.
 * - Server search: pass onQuery(text). It is called on open and, debounced, as the user types;
 *   the caller owns the request (and ignoring stale responses). loading / error are shown in the panel.
 * - The panel is position:fixed and portalled into the open <dialog> that holds the trigger (or <body>),
 *   so it is never clipped by a scrolling parent and never hidden under a modal. It flips up when
 *   there is no room below.
 */

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Loader2, Search, X } from "lucide-react";

// Layout tokens of a select's className belong on the wrapper; the rest styles the trigger.
const LAYOUT = /^(?:[a-z0-9]+:)*-?(?:w-|min-w-|max-w-|flex-|grow|shrink|basis-|col-span-|col-start-|row-span-|self-|justify-self-|order-|m[trblxy]?-)/;
const splitClasses = (cls = "") => {
  const outer = [], inner = [];
  for (const t of String(cls).split(/\s+/).filter(Boolean)) (LAYOUT.test(t) ? outer : inner).push(t);
  return { outer: outer.join(" "), inner: inner.join(" ") };
};
const MAX_RENDER = 150; // long lists: render the first matches, ask to keep typing
const norm = (s) => String(s ?? "").toLowerCase();

function Highlight({ text, query }) {
  const t = String(text ?? "");
  const q = query.trim();
  if (!q) return t;
  const i = norm(t).indexOf(norm(q));
  if (i < 0) return t;
  return (
    <>
      {t.slice(0, i)}
      <mark className="bg-indigo-100 text-inherit rounded-[2px]">{t.slice(i, i + q.length)}</mark>
      {t.slice(i + q.length)}
    </>
  );
}

export default function Combobox({
  items,
  selectedKey,
  onSelect,            // (item | null) => void
  placeholder = "Select…",
  searchPlaceholder = "Search…",
  clearable = false,
  disabled = false,
  invalid = false,
  required = false,
  name,
  id,
  className = "",
  onQuery,             // server-side search; when set, items are shown as given (not filtered here)
  loading = false,
  error = "",
  emptyText = "No matches",
  selectedLabel,       // label to show when the selected item is not in `items` (e.g. server search)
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
  const autoId = useId();
  const triggerId = id || autoId;

  const { outer: outerCls, inner: innerCls } = splitClasses(className);
  const selected = items.find((it) => it.key === selectedKey);
  const shownLabel = selected?.label ?? selectedLabel ?? "";
  const hasValue = selectedKey !== undefined && selectedKey !== null && selectedKey !== "";

  const filtered = useMemo(() => {
    if (onQuery || !query.trim()) return items;
    const q = norm(query.trim());
    return items.filter((it) => norm(it.label).includes(q) || norm(it.hint).includes(q));
  }, [items, query, onQuery]);
  const visible = filtered.slice(0, MAX_RENDER);

  // ── server search: immediate on open, debounced while typing ──
  const qTimer = useRef(null);
  const onQueryRef = useRef(onQuery);
  useEffect(() => { onQueryRef.current = onQuery; }, [onQuery]);
  useEffect(() => () => clearTimeout(qTimer.current), []);
  const emitQuery = (text, immediate) => {
    if (!onQueryRef.current) return;
    clearTimeout(qTimer.current);
    if (immediate) onQueryRef.current(text);
    else qTimer.current = setTimeout(() => onQueryRef.current?.(text), 300);
  };

  // ── positioning ──
  const place = () => {
    const t = triggerRef.current;
    if (!t) return;
    const r = t.getBoundingClientRect();
    const vh = window.innerHeight, vw = window.innerWidth;
    const width = Math.min(Math.max(r.width, 240), vw - 16);
    const left = Math.min(Math.max(8, r.left), vw - width - 8);
    const below = vh - r.bottom, above = r.top;
    const up = below < 300 && above > below;
    const maxH = Math.max(160, Math.min(340, (up ? above : below) - 12));
    setPos(up ? { left, width, bottom: vh - r.top + 4, maxH, up } : { left, width, top: r.bottom + 4, maxH, up });
  };

  const openPanel = (initial = "") => {
    if (disabled) return;
    setHost(triggerRef.current?.closest("dialog[open]") || document.body);
    setQuery(initial);
    const idx = Math.max(0, items.findIndex((it) => it.key === selectedKey));
    setActive(initial ? 0 : idx);
    place();
    setOpen(true);
    emitQuery(initial, true);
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
    if (!open) return;
    listRef.current?.querySelector(`[data-i="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  const pick = (it) => {
    if (!it || it.disabled) return;
    onSelect(it);
    closePanel();
  };
  const step = (dir) => {
    if (!visible.length) return;
    let i = active;
    for (let n = 0; n < visible.length; n++) {
      i = (i + dir + visible.length) % visible.length;
      if (!visible[i].disabled) break;
    }
    setActive(i);
  };

  const onTriggerKey = (e) => {
    if (disabled) return;
    if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) { e.preventDefault(); openPanel(); }
    else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); openPanel(e.key); }
  };
  const onInputKey = (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); step(1); }
    else if (e.key === "ArrowUp") { e.preventDefault(); step(-1); }
    else if (e.key === "Home") { e.preventDefault(); setActive(0); }
    else if (e.key === "End") { e.preventDefault(); setActive(Math.max(0, visible.length - 1)); }
    else if (e.key === "Enter") { e.preventDefault(); pick(visible[active]); }
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closePanel(); }
    else if (e.key === "Tab") { closePanel(false); }
  };

  return (
    <div className={`relative ${/(^|\s)(?:[a-z0-9]+:)*w-/.test(outerCls) ? "" : "w-full"} ${outerCls}`}>
      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-invalid={invalid || undefined}
        aria-required={required || undefined}
        disabled={disabled}
        onClick={() => (open ? closePanel() : openPanel())}
        onKeyDown={onTriggerKey}
        className={`flex items-center gap-2 w-full h-9 pl-3 ${clearable && hasValue ? "pr-14" : "pr-8"} text-left text-sm bg-white border rounded-lg shadow-xs transition-[border-color,box-shadow] duration-150
          ${invalid ? "border-rose-400" : open ? "border-indigo-500 ring-3 ring-indigo-500/15" : "border-gray-200 hover:border-gray-300"}
          focus:outline-none focus-visible:border-indigo-500 focus-visible:ring-3 focus-visible:ring-indigo-500/15
          disabled:bg-gray-50 disabled:text-gray-500 disabled:cursor-not-allowed ${innerCls}`}
        {...aria}
      >
        <span className={`truncate ${hasValue || shownLabel ? "text-gray-900" : "text-gray-400"}`}>{shownLabel || placeholder}</span>
      </button>
      <ChevronDown aria-hidden className={`pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
      {clearable && hasValue && !disabled && (
        <button
          type="button"
          aria-label="Clear selection"
          onClick={() => { onSelect(null); emitQuery("", true); }}
          className="absolute right-7 top-1/2 -translate-y-1/2 grid place-items-center w-5 h-5 rounded text-gray-400 hover:text-gray-700 hover:bg-gray-100"
        >
          <X className="w-3.5 h-3.5" aria-hidden />
        </button>
      )}
      {required && (
        // keeps native "required" form validation working
        <input tabIndex={-1} aria-hidden required value={hasValue ? String(selectedKey) : ""} onChange={() => {}} name={name}
          className="absolute inset-x-0 bottom-0 h-px opacity-0 pointer-events-none" />
      )}
      {!required && name && <input type="hidden" name={name} value={hasValue ? String(selectedKey) : ""} />}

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
              onChange={(e) => { setQuery(e.target.value); emitQuery(e.target.value, false); }}
              onKeyDown={onInputKey}
              placeholder={searchPlaceholder}
              role="searchbox"
              aria-controls={listId}
              aria-activedescendant={visible[active] ? `${listId}-${active}` : undefined}
              autoComplete="off"
              className="w-full h-8 pl-8 pr-2 text-sm text-gray-900 bg-gray-50 border border-gray-200 rounded-lg placeholder:text-gray-400 focus:outline-none focus:bg-white focus:border-indigo-500 focus:ring-3 focus:ring-indigo-500/15"
            />
          </div>
          <ul id={listId} ref={listRef} role="listbox" aria-labelledby={triggerId} className="flex-1 overflow-y-auto p-1 overscroll-contain">
            {loading ? (
              <li className="flex items-center justify-center gap-2 px-3 py-6 text-sm text-gray-500" role="status">
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Searching…
              </li>
            ) : error ? (
              <li className="px-3 py-6 text-center text-sm text-rose-700" role="alert">{error}</li>
            ) : visible.length === 0 ? (
              <li className="px-3 py-6 text-center text-sm text-gray-500">{query.trim() ? `${emptyText} for “${query.trim()}”` : emptyText}</li>
            ) : (
              visible.map((it, i) => {
                const isSel = it.key === selectedKey;
                return (
                  <li
                    key={`${it.key}-${i}`}
                    id={`${listId}-${i}`}
                    data-i={i}
                    role="option"
                    aria-selected={isSel}
                    aria-disabled={it.disabled || undefined}
                    onMouseMove={() => active !== i && setActive(i)}
                    onMouseDown={(e) => { e.preventDefault(); pick(it); }}
                    className={`flex items-center gap-2 px-2.5 py-2 rounded-lg text-sm cursor-pointer select-none
                      ${it.disabled ? "opacity-40 cursor-not-allowed" : ""}
                      ${i === active ? "bg-indigo-50 text-indigo-900" : "text-gray-700"}`}
                  >
                    <span className="min-w-0 flex-1 truncate">
                      <span className={isSel ? "font-medium" : ""}><Highlight text={it.label} query={query} /></span>
                      {it.hint && <span className="ml-2 text-xs text-gray-500"><Highlight text={it.hint} query={query} /></span>}
                    </span>
                    {isSel && <Check className="w-4 h-4 shrink-0 text-indigo-600" aria-hidden />}
                  </li>
                );
              })
            )}
            {!loading && !error && filtered.length > MAX_RENDER && (
              <li className="px-3 py-2 text-center text-xs text-gray-500">Showing {MAX_RENDER} of {filtered.length}. Keep typing to narrow it down.</li>
            )}
          </ul>
        </div>,
        host,
      )}
    </div>
  );
}
