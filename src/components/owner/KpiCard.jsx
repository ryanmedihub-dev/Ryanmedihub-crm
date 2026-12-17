"use client";

import Link from "next/link";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { Skeleton } from "@/components/ui";
import { DEFINITIONS } from "@/lib/owner/definitions";
import { changePercent, compactMoney, formatValue, wholeRupees } from "@/lib/owner/format";
import InfoTip from "./InfoTip";
import { useRegisterVisible } from "./OwnerNav";
import useTarget from "./useTarget";

// One figure. previous: the same figure for the period before (omit to hide the change).
// goodWhen "down" is for costs and dues: falling is green. small: a secondary figure (smaller number).
// note: a line under the figure; an array gives one line each.
// target: { filters, metric }: when the page shows This month and a company / branch target exists for
// the metric, a thin bar and "68% of ₹2.1 Cr target · pace 55%" (useTarget). { row }: a progress row already loaded.
// spark: the figure per day, drawn as a small line.
const STATUS_BAR = { behind: "bg-rose-500", "on track": "bg-indigo-500", ahead: "bg-emerald-500" };
export default function KpiCard({ label, value, format = "count", previous, goodWhen = "up", definitionId, info, href, loading, note, small, target: targetOf, spark }) {
  const fetched = useTarget(targetOf?.filters, targetOf?.metric);
  const target = targetOf?.row || fetched;
  const name = label || DEFINITIONS[definitionId]?.label;
  const change = changePercent(value, previous);
  const good = change > 0 === (goodWhen === "up");
  const compact = format === "money" ? compactMoney(value) : null;
  const Arrow = change > 0 ? ArrowUpRight : ArrowDownRight;
  useRegisterVisible(name, loading || value == null ? null : `${formatValue(wholeRupees(value, format), format)}${change ? ` (${change > 0 ? "+" : ""}${change}% vs before)` : ""}`);

  return (
    <div className={`relative min-w-0 rounded-xl border border-gray-200 bg-white px-4 py-3.5 sm:px-5 sm:py-4 ${href ? "transition-[border-color,background-color] duration-150 hover:border-gray-300 hover:bg-gray-50/50" : ""}`}>
      <div className="flex items-start gap-1.5 text-[13px] font-medium leading-5 text-gray-500">
        {href ? <Link href={href} className="after:absolute after:inset-0 after:rounded-xl">{name}</Link> : <span>{name}</span>}
        <span className="mt-0.5"><InfoTip id={definitionId} text={info} label={name} /></span>
      </div>
      {loading ? (
        <><Skeleton className="mt-2 h-7 w-28" /><Skeleton className="mt-2.5 h-3.5 w-20" /></>
      ) : (
        <>
          <p className={`mt-1.5 ${small ? "text-base leading-7 sm:text-lg" : "text-lg leading-8 sm:text-[22px]"} font-semibold tracking-tight text-gray-900 tabular-nums break-words`}>{formatValue(wholeRupees(value, format), format)}</p>
          <p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-xs leading-5 text-gray-500 tabular-nums">
            {compact && <span>{compact}</span>}
            {change !== null && change !== 0 && (
              <span className={`inline-flex items-center font-medium ${good ? "text-emerald-700" : "text-rose-700"}`} title={`Before: ${formatValue(wholeRupees(previous, format), format)}`}>
                <Arrow className="w-3 h-3" aria-hidden />
                <span className="sr-only">{change > 0 ? "up" : "down"} </span>{Math.abs(change)}%
              </span>
            )}
            {previous !== undefined && change === 0 && <span>No change</span>}
            {previous === 0 && value > 0 && <span>Nothing in the period before</span>}
            {[].concat(note || []).map((n, i) => <span key={i} className={i > 0 ? "basis-full" : undefined}>{n}</span>)}
          </p>
          {spark?.length > 1 && spark.some((v) => v) && <Sparkline values={spark} />}
          {target?.achievement != null && (
            <div className="mt-2" title={`Status: ${target.status}. Projected month-end: ${formatValue(wholeRupees(target.projected, format), format)}`}>
              <div className="relative h-1 rounded-full bg-gray-100" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, target.achievement)} aria-label={`${target.achievement}% of target`}>
                <div className={`h-1 rounded-full ${STATUS_BAR[target.status] || "bg-indigo-500"}`} style={{ width: `${Math.min(100, target.achievement)}%` }} />
                <div className="absolute -top-0.5 h-2 w-px bg-gray-500" style={{ left: `${Math.min(100, target.pace)}%` }} aria-hidden />
              </div>
              <p className="mt-1 text-xs text-gray-500 tabular-nums">{target.achievement}% of {format === "money" ? compactMoney(target.target) || formatValue(target.target, format) : formatValue(target.target, format)} target · pace {target.pace}%</p>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function Sparkline({ values }) {
  const max = Math.max(...values), min = Math.min(0, ...values);
  const points = values.map((v, i) => `${(i / (values.length - 1)) * 100},${23 - ((v - min) / (max - min || 1)) * 22}`).join(" ");
  return (
    <svg viewBox="0 0 100 24" preserveAspectRatio="none" className="mt-2 h-6 w-full text-indigo-500" aria-hidden>
      <polyline points={points} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

// 2 columns on a phone, 4 on a desktop.
export function KpiGrid({ children, className = "" }) {
  return <div className={`grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4 ${className}`}>{children}</div>;
}
