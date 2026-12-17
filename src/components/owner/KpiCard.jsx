"use client";

import Link from "next/link";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { Skeleton } from "@/components/ui";
import { DEFINITIONS } from "@/lib/owner/definitions";
import { changePercent, compactMoney, formatValue, wholeRupees } from "@/lib/owner/format";
import InfoTip from "./InfoTip";
import { useRegisterVisible } from "./OwnerNav";

// One figure. previous: the same figure for the period before (omit to hide the change).
// goodWhen "down" is for costs and dues: falling is green. small: a secondary figure (smaller number).
// note: a line under the figure; an array gives one line each.
export default function KpiCard({ label, value, format = "count", previous, goodWhen = "up", definitionId, info, href, loading, note, small }) {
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
        </>
      )}
    </div>
  );
}

// 2 columns on a phone, 4 on a desktop.
export function KpiGrid({ children, className = "" }) {
  return <div className={`grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4 ${className}`}>{children}</div>;
}
