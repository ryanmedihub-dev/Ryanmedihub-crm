"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { SlidersHorizontal } from "lucide-react";
import { Segmented } from "@/components/reports/FilterBar";
import { Button, Modal, Select, buttonClass, inputClass } from "@/components/ui";
import { COLLAB_BRANCHES, MAIN_BRANCHES } from "@/lib/branches";
import { NO_BRANCH, branchLabel } from "@/lib/owner/filters";
import useCrmData from "@/lib/useCrmData";
import { shortBucket } from "@/lib/owner/format";
import { PRESETS } from "@/lib/owner/periods";

const PRESET_OPTIONS = PRESETS.map((p) => ({ value: p.id, label: p.label }));

/*
 * Period, branch and comparison for every owner page. The books switcher is in the app header.
 * period / branch / compare = false hides a control a page doesn't use. children: page filters. onReset: shows "Reset".
 */
export default function OwnerFilterBar({ filters, setFilters, period = true, branch = true, compare = true, onReset, children }) {
  const [sheet, setSheet] = useState(false);
  // "No branch recorded" only where this department has such records (or it is already chosen, e.g. from an alert).
  const dept = usePathname()?.split("/")[2] || "";
  const { data: noBranch } = useCrmData(branch ? "/api/owner/options/no-branch" : null);
  const showNone = filters.branch === NO_BRANCH || !!noBranch?.data?.[dept];
  const summary = [
    period && (filters.preset === "custom" ? `${shortBucket(filters.from)} – ${shortBucket(filters.to)}` : PRESETS.find((p) => p.id === filters.preset)?.label),
    branch && branchLabel(filters.branch),
  ].filter(Boolean).join(" · ");

  const setDate = (patch) => {
    const next = { from: filters.from, to: filters.to, ...patch };
    if (next.from && next.to) setFilters({ preset: "custom", ...next });
  };

  const controls = (
    <>
      {period && <Segmented label="Period" options={PRESET_OPTIONS} value={filters.preset} onChange={(preset) => setFilters({ preset, from: filters.from, to: filters.to })} />}
      {period && filters.preset === "custom" && (
        <span className="flex items-center gap-2 text-[13px] text-gray-500">
          <input type="date" aria-label="From" value={filters.from} max={filters.to} onChange={(e) => e.target.value && setDate({ from: e.target.value })} className={inputClass(false, "w-36")} />
          to
          <input type="date" aria-label="To" value={filters.to} min={filters.from} onChange={(e) => e.target.value && setDate({ to: e.target.value })} className={inputClass(false, "w-36")} />
        </span>
      )}
      {branch && (
        <Select aria-label="Branch" value={filters.branch} onChange={(e) => setFilters({ branch: e.target.value })} className="w-44">
          <option value="All">All branches</option>
          <option value="MAIN">Main branches</option>
          <option value="COLLAB">Collab cities</option>
          {[...MAIN_BRANCHES, ...COLLAB_BRANCHES].map((b) => <option key={b} value={b}>{b}</option>)}
          {showNone && <option value={NO_BRANCH}>{branchLabel(NO_BRANCH)}</option>}
        </Select>
      )}
      {children}
      {compare && (
        <label className="inline-flex items-center gap-2 text-[13px] text-gray-600">
          <input type="checkbox" checked={filters.compare} onChange={(e) => setFilters({ compare: e.target.checked })} className="h-4 w-4 rounded border-gray-300 accent-indigo-600" />
          Compare with the period before
        </label>
      )}
      {onReset && <button type="button" onClick={onReset} className={buttonClass("ghost", "sm")}>Reset</button>}
    </>
  );

  return (
    <div className="mb-5">
      <div className="hidden md:flex flex-wrap items-center gap-3">{controls}</div>
      <Button className="md:hidden w-full justify-between" onClick={() => setSheet(true)}>
        <span className="inline-flex items-center gap-2 min-w-0"><SlidersHorizontal className="w-4 h-4 shrink-0" aria-hidden /><span className="truncate">{summary || "Filters"}</span></span>
        <span className="text-xs font-normal text-gray-500">Filters</span>
      </Button>
      {sheet && (
        <Modal title="Filters" size="sm" onClose={() => setSheet(false)} className="mb-0 w-full max-w-none rounded-b-none" footer={<Button variant="primary" onClick={() => setSheet(false)}>Done</Button>}>
          <div className="flex flex-col items-start gap-4">{controls}</div>
        </Modal>
      )}
    </div>
  );
}
