"use client";

import { useState } from "react";
import { AlertTriangle, ArrowUpRight, ChevronDown, ChevronRight } from "lucide-react";
import { formatCurrency } from "@/lib/financeUI";

export function BasisTag({ children }) {
  return (
    <span className="inline-flex items-center h-5 px-1.5 text-[11px] font-medium text-gray-500 bg-gray-50 border border-gray-200 rounded">
      {children}
    </span>
  );
}

/* A bordered surface whose cells are separated by hairlines instead of nested cards. */
export function KpiStrip({ cols, children, className = "" }) {
  return (
    <div
      className={`stagger grid grid-cols-1 sm:grid-cols-2 ${cols} gap-px bg-gray-100 border border-gray-200 rounded-xl overflow-hidden
        [&>*]:bg-white sm:[&>*:last-child:nth-child(odd)]:col-span-2 lg:[&>*:last-child:nth-child(odd)]:col-span-1 ${className}`}
    >
      {children}
    </div>
  );
}

/* One figure inside a KpiStrip. size="lg" for the headline balances. */
export function KpiCell({ onDrill, title, value, subtitle, status = "ready", onRetry, size = "md", tone }) {
  const figure =
    status === "loading" ? (
      <span className={`block bg-gray-100 rounded animate-pulse ${size === "lg" ? "h-8 w-40 mt-1" : "h-6 w-28 mt-1"}`} />
    ) : status === "error" ? (
      <span className="flex items-center gap-2 text-sm">
        <span className="text-rose-600">Failed to load</span>
        {onRetry && (
          <span
            role="button"
            tabIndex={0}
            onClick={(e) => { e.stopPropagation(); onRetry(); }}
            onKeyDown={(e) => { if (e.key === "Enter") { e.stopPropagation(); onRetry(); } }}
            className="text-xs font-medium text-indigo-600 hover:underline"
          >
            Retry
          </span>
        )}
      </span>
    ) : (
      <span
        className={`block font-semibold tracking-tight tabular-nums whitespace-nowrap ${
          size === "lg" ? "text-[28px] leading-9" : "text-xl leading-7"
        } ${tone === "negative" ? "text-rose-700" : "text-gray-900"}`}
      >
        {value === null || value === undefined ? "—" : value}
      </span>
    );

  const inner = (
    <>
      <span className="flex items-center justify-between gap-2">
        <span className="text-[13px] font-medium text-gray-500 truncate">{title}</span>
        {onDrill && (
          <ArrowUpRight className="w-3.5 h-3.5 shrink-0 text-gray-300 transition-colors duration-150 group-hover:text-gray-600" aria-hidden />
        )}
      </span>
      <span className="block mt-1.5">{figure}</span>
      {subtitle && <span className="block mt-1 text-xs leading-5 text-gray-500 truncate">{subtitle}</span>}
    </>
  );

  const pad = size === "lg" ? "px-5 py-5 sm:px-6" : "px-5 py-4";
  return onDrill ? (
    <button
      type="button"
      onClick={onDrill}
      className={`group block w-full min-w-0 text-left ${pad} transition-colors duration-150 hover:bg-gray-50/80 active:bg-gray-100/70 focus-visible:outline-offset-[-2px]`}
    >
      {inner}
    </button>
  ) : (
    <div className={`min-w-0 ${pad}`}>{inner}</div>
  );
}

/* Section heading used above strips: title, basis tag, optional "How it's calculated". */
export function SectionHead({ title, basis, aside, explain }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mb-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2 className="text-sm font-semibold text-gray-900">{title}</h2>
        {basis && <BasisTag>{basis}</BasisTag>}
        {explain && (
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            className="inline-flex items-center gap-1 text-xs text-gray-500 hover:text-gray-800 transition-colors"
          >
            How it&apos;s calculated
            <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ease-(--ease-out) ${open ? "rotate-180" : ""}`} aria-hidden />
          </button>
        )}
        {aside && <span className="ml-auto text-xs text-gray-400">{aside}</span>}
      </div>
      {explain && (
        <div className="expand" data-open={open}>
          <div>
            <p className="pt-2 text-xs leading-relaxed text-gray-500 max-w-3xl">{explain}</p>
          </div>
        </div>
      )}
    </div>
  );
}

/* ── Statement layout: figures read as a ledger, label left, amount right ── */

function Figure({ status, value, className = "", tone }) {
  if (status === "loading") return <span className="inline-block h-4 w-24 bg-gray-100 rounded animate-pulse align-middle" />;
  if (status === "error") return <span className="text-xs text-rose-600">Failed</span>;
  return (
    <span className={`tabular-nums whitespace-nowrap ${tone === "negative" ? "text-rose-700" : ""} ${className}`}>
      {value == null ? "—" : formatCurrency(value)}
    </span>
  );
}

/* One statement line. `total` rows sit on a hairline and carry weight; `indent` rows are components. */
export function StatementRow({ label, hint, value, status, onDrill, total, tone, delta, deltaGood = "up" }) {
  const deltaTone =
    delta == null ? "" : delta === 0 ? "text-gray-500 bg-gray-100"
    : (delta > 0) === (deltaGood === "up") ? "text-emerald-700 bg-emerald-50" : "text-rose-700 bg-rose-50";
  const body = (
    <>
      <span className="min-w-0 flex-1">
        <span className={`block truncate ${total ? "text-[13px] font-semibold text-gray-900" : "text-[13px] text-gray-700"}`}>{label}</span>
        {hint && <span className="block truncate text-xs text-gray-500 mt-0.5">{hint}</span>}
      </span>
      {delta != null && status === "ready" && (
        <span className={`shrink-0 inline-flex items-center h-5 px-1.5 rounded-md text-[11px] font-medium tabular-nums ${deltaTone}`}>
          {delta > 0 ? "+" : ""}{delta}%
        </span>
      )}
      <Figure status={status} value={value} tone={tone} className={total ? "text-[15px] font-semibold text-gray-900" : "text-[13px] font-medium text-gray-900"} />
      {onDrill ? (
        <ChevronRight className="w-3.5 h-3.5 shrink-0 text-gray-300 transition-[color,transform] duration-150 group-hover:text-gray-500 group-hover:translate-x-0.5" aria-hidden />
      ) : (
        <span className="w-3.5 shrink-0" aria-hidden />
      )}
    </>
  );
  const cls = `group flex items-center gap-3 w-full min-h-11 px-5 py-2 text-left ${total ? "border-t border-gray-200" : ""}`;
  return onDrill ? (
    <button type="button" onClick={onDrill} className={`${cls} transition-colors duration-150 hover:bg-gray-50 active:bg-gray-100 focus-visible:outline-offset-[-2px]`}>
      {body}
    </button>
  ) : (
    <div className={cls}>{body}</div>
  );
}

/* Two-part proportion bar (income vs expense, receipts vs payments). */
export function SplitBar({ a, b, aLabel, bLabel, status }) {
  const total = (a || 0) + (b || 0);
  const pa = total > 0 ? ((a || 0) / total) * 100 : 50;
  return (
    <div className="px-5 pt-1 pb-4">
      <div className="flex h-1.5 rounded-full overflow-hidden bg-gray-100" aria-hidden>
        {status === "ready" && total > 0 && (
          <>
            <span className="h-full transition-[width] duration-500 ease-(--ease-out)" style={{ width: `${pa}%`, background: "var(--chart-in)" }} />
            <span className="h-full flex-1 ml-0.5" style={{ background: "var(--chart-out)" }} />
          </>
        )}
      </div>
      <div className="mt-2 flex justify-between text-[11px] text-gray-500">
        <span className="inline-flex items-center gap-1.5"><span className="w-2 h-2 rounded-sm" style={{ background: "var(--chart-in)" }} />{aLabel}</span>
        <span className="inline-flex items-center gap-1.5">{bLabel}<span className="w-2 h-2 rounded-sm" style={{ background: "var(--chart-out)" }} /></span>
      </div>
    </div>
  );
}

export function StatementPanel({ title, basis, explain, aside, children, className = "" }) {
  const [open, setOpen] = useState(false);
  return (
    <section className={`bg-white border border-gray-200 rounded-xl overflow-hidden flex flex-col ${className}`}>
      <header className="px-5 pt-4 pb-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <h2 className="text-sm font-semibold text-gray-900 truncate">{title}</h2>
          {basis && <BasisTag>{basis}</BasisTag>}
          {aside && <span className="ml-auto text-xs text-gray-400 whitespace-nowrap">{aside}</span>}
          {explain && (
            <button
              type="button"
              onClick={() => setOpen((o) => !o)}
              aria-expanded={open}
              className={`${aside ? "" : "ml-auto"} inline-flex items-center gap-1 text-xs text-gray-500 hover:text-gray-900 transition-colors duration-150`}
            >
              How it&apos;s calculated
              <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ease-(--ease-out) ${open ? "rotate-180" : ""}`} aria-hidden />
            </button>
          )}
        </div>
        {explain && (
          <div className="expand" data-open={open}>
            <div>
              <p className="pt-2 text-xs leading-relaxed text-gray-500">{explain}</p>
            </div>
          </div>
        )}
      </header>
      <div className="flex-1 flex flex-col">{children}</div>
    </section>
  );
}

export function AttentionRow({ label, count, amount, onDrill }) {
  if (!count) return null;
  return (
    <button
      type="button"
      onClick={onDrill}
      className="group flex items-center gap-3 w-full px-5 py-3 text-left transition-colors duration-150 hover:bg-gray-50/80 active:bg-gray-100/70 focus-visible:outline-offset-[-2px]"
    >
      <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" aria-hidden />
      <span className="flex-1 min-w-0">
        <span className="block text-sm text-gray-800 leading-5">{label}</span>
        {amount != null && <span className="block text-xs text-gray-500 tabular-nums leading-5">{formatCurrency(amount)}</span>}
      </span>
      <span className="text-sm font-semibold text-gray-900 tabular-nums">{count.toLocaleString("en-IN")}</span>
      <ChevronRight className="w-4 h-4 text-gray-300 group-hover:text-gray-500 transition-colors" aria-hidden />
    </button>
  );
}
