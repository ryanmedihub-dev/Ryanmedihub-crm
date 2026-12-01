"use client";

/* Shared layout pieces for the admin and super-admin reports pages. */

import { Filter, Search, Star } from "lucide-react";
import { buttonClass, inputClass } from "@/components/ui";
import SmartSelect from "@/components/ui/SmartSelect";

// Page title + the scope (branch, period) that drives the snapshot and every export.
export function ReportsScope({
  title, description, branches, branch, onBranch, presets, preset, onPreset,
  pendingCustom, setPendingCustom, customDates, onApplyCustom, branchLocked,
}) {
  return (
    <>
      <header>
        <h1 className="text-xl font-semibold tracking-tight text-gray-900">{title}</h1>
        {description && <p className="mt-1 text-sm text-gray-500">{description}</p>}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <div role="group" aria-label="Period" className="inline-flex flex-wrap min-h-9 p-0.5 rounded-lg border border-gray-200 bg-gray-100/70">
            {presets.map((p) => (
              <button
                key={p.value}
                type="button"
                onClick={() => onPreset(p.value)}
                aria-pressed={preset === p.value}
                className={`h-8 px-2.5 rounded-md text-[13px] whitespace-nowrap transition-[background-color,color,box-shadow] duration-150 ${
                  preset === p.value ? "bg-white text-indigo-700 font-medium shadow-xs ring-1 ring-gray-200" : "text-gray-500 hover:text-gray-900"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
          {branches && !branchLocked && (
            <SmartSelect aria-label="Branch" value={branch} onChange={(e) => onBranch(e.target.value)} className={inputClass(false, "w-auto pr-8 sm:ml-auto")}>
              {branches.map((b) => <option key={b} value={b}>{b === "All" ? "All branches" : b}</option>)}
            </SmartSelect>
          )}
        </div>
      </header>

      {preset === "custom" && (
        <div className="expand-in flex flex-wrap items-end gap-3">
          <label className="text-xs font-medium text-gray-600">
            <span className="block mb-1.5">From</span>
            <input type="date" value={pendingCustom.from} onChange={(e) => setPendingCustom((p) => ({ ...p, from: e.target.value }))} className={inputClass(false, "w-auto")} />
          </label>
          <label className="text-xs font-medium text-gray-600">
            <span className="block mb-1.5">To</span>
            <input type="date" value={pendingCustom.to} min={pendingCustom.from} onChange={(e) => setPendingCustom((p) => ({ ...p, to: e.target.value }))} className={inputClass(false, "w-auto")} />
          </label>
          <button type="button" onClick={onApplyCustom} disabled={!pendingCustom.from} className={buttonClass("primary")}>Apply range</button>
          {customDates.from && (
            <span className="pb-2.5 text-xs text-gray-500 tabular-nums">Showing {customDates.from} → {customDates.to || customDates.from}</span>
          )}
        </div>
      )}
    </>
  );
}

// The export library: search + export filters + category tabs + a grid of category boxes.
export function ReportLibrary({
  total, searchTerm, setSearchTerm, showFilters, setShowFilters, activeFilterCount, onReset,
  filterFields = [], filters, setFilters, extraFilters,
  categories, categoryCounts, activeCategory, setActiveCategory, groups, renderReport,
}) {
  return (
    <section aria-labelledby="lib-title" className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <h2 id="lib-title" className="mr-auto text-base font-semibold text-gray-900">
          Export library <span className="ml-1 text-sm font-normal text-gray-500 tabular-nums">{total}</span>
        </h2>
        <div className="relative w-full sm:w-72">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" aria-hidden />
          <input
            type="search"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Find a report"
            aria-label="Find a report"
            className={inputClass(false, "pl-9")}
          />
        </div>
        {(filterFields.length > 0 || extraFilters) && (
          <button
            type="button"
            onClick={() => setShowFilters(!showFilters)}
            aria-expanded={showFilters}
            className={buttonClass("secondary", "md", showFilters ? "border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-50" : "")}
          >
            <Filter className="w-4 h-4" aria-hidden />
            Export filters
            {activeFilterCount > 0 && (
              <span className="inline-flex items-center justify-center min-w-5 h-5 px-1 rounded-full bg-indigo-600 text-white text-[11px] font-semibold tabular-nums">{activeFilterCount}</span>
            )}
          </button>
        )}
        {activeFilterCount > 0 && <button type="button" onClick={onReset} className={buttonClass("ghost")}>Reset</button>}
      </div>

      {showFilters && (
        <div className="expand-in grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 p-4 rounded-xl border border-gray-200 bg-gray-50/70">
          {filterFields.map(([key, label, opts, fmt]) => (
            <label key={key} className="block">
              <span className="block mb-1.5 text-xs font-medium text-gray-600">{label}</span>
              <SmartSelect value={filters[key] || ""} onChange={(e) => setFilters((f) => ({ ...f, [key]: e.target.value }))} className={inputClass(false, "pr-8")}>
                <option value="">Any</option>
                {opts.map((o) => {
                  const v = typeof o === "object" ? o.value : o;
                  const l = typeof o === "object" ? o.label : fmt ? fmt(o) : o;
                  return <option key={v} value={v}>{l}</option>;
                })}
              </SmartSelect>
            </label>
          ))}
          {extraFilters}
          <p className="sm:col-span-2 lg:col-span-5 text-xs text-gray-500">Applied to the exports that support them.</p>
        </div>
      )}

      <div role="tablist" aria-label="Report category" className="flex gap-1 overflow-x-auto scrollbar-hide border-b border-gray-200">
        {categories.map((cat) => (
          <button
            key={cat}
            role="tab"
            type="button"
            aria-selected={activeCategory === cat}
            onClick={() => setActiveCategory(cat)}
            className={`-mb-px flex items-center gap-2 h-10 px-3 border-b-2 text-sm whitespace-nowrap transition-colors duration-150 ${
              activeCategory === cat ? "border-indigo-600 text-gray-900 font-medium" : "border-transparent text-gray-500 hover:text-gray-900 hover:border-gray-300"
            }`}
          >
            {cat}
            <span className="text-xs tabular-nums text-gray-400">{categoryCounts[cat]}</span>
          </button>
        ))}
      </div>

      {total === 0 ? (
        <div className="bg-white rounded-xl border border-gray-200 py-14 px-6 text-center">
          <p className="text-sm font-medium text-gray-900">No report matches “{searchTerm}”</p>
          <button type="button" onClick={() => { setSearchTerm(""); setActiveCategory(categories[0]); }} className={buttonClass("secondary", "sm", "mt-3")}>
            Show all reports
          </button>
        </div>
      ) : (
        <div className="columns-1 md:columns-2 2xl:columns-3 gap-4">
          {groups.map((g) => (
            <section key={g.title} aria-label={g.title} className="mb-4 break-inside-avoid bg-white rounded-xl border border-gray-200 overflow-hidden">
              <header className="flex items-center justify-between px-4 h-11 border-b border-gray-100">
                <h3 className="flex items-center gap-1.5 text-[13px] font-semibold text-gray-900">
                  {g.pinned && <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-400" aria-hidden />}
                  {g.title}
                </h3>
                <span className="text-xs text-gray-500 tabular-nums">{g.items.length}</span>
              </header>
              <ul className="divide-y divide-gray-100">{g.items.map(renderReport)}</ul>
            </section>
          ))}
        </div>
      )}
    </section>
  );
}
