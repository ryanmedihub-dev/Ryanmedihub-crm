"use client";

import { useState } from "react";
import Link from "next/link";
import { EmptyState } from "@/components/ui";
import { formatPercent, formatValue, wholeRupees } from "@/lib/owner/format";

// Ranked horizontal bars. rows: [{ key, label, value, note?, muted?, tag?, href? }], biggest first.
// muted: a bar kept below the rest, grey (true) or a bar colour class (e.g. "Direct clinic patients").
// tag: a small label after the name (e.g. "finance").
// total: what the share is of (default: the sum). onSelect(key): opens the list behind the bar.
export default function BreakdownBars({ rows = [], format = "money", total, onSelect, top = 8, emptyText = "Nothing in this period" }) {
  const [all, setAll] = useState(false);
  if (!rows.length) return <EmptyState title={emptyText} className="py-8" />;
  const max = Math.max(...rows.map((r) => Math.abs(r.value)), 1);
  const sum = total ?? rows.reduce((s, r) => s + r.value, 0);
  const ranked = rows.filter((r) => !r.muted);
  const shown = [...(all ? ranked : ranked.slice(0, top)), ...rows.filter((r) => r.muted)];

  return (
    <>
      <ul className="space-y-1">
        {shown.map((r) => {
          const Tag = r.href ? Link : onSelect ? "button" : "div";
          return (
            <li key={r.key}>
              <Tag {...(r.href ? { href: r.href } : onSelect && { type: "button", onClick: () => onSelect(r.key) })} className={`block w-full rounded-lg px-2 py-1.5 text-left ${onSelect || r.href ? "hover:bg-gray-50" : ""}`}>
                <span className="flex items-baseline justify-between gap-3 text-[13px]">
                  <span className="min-w-0 truncate text-gray-700">{r.label}{r.tag && <span className="ml-1.5 rounded bg-amber-50 px-1.5 py-px text-[11px] font-medium text-amber-800">{r.tag}</span>}</span>
                  <span className="shrink-0 tabular-nums font-medium text-gray-900">
                    {formatValue(wholeRupees(r.value, format), format)}
                    {sum > 0 && <span className="ml-2 inline-block w-11 text-right text-xs font-normal text-gray-500">{formatPercent((r.value / sum) * 100)}</span>}
                  </span>
                </span>
                <span className="mt-1 block h-1.5 rounded-full bg-gray-100" aria-hidden>
                  <span className={`block h-full rounded-full ${r.muted === true ? "bg-gray-400" : r.muted || "bg-indigo-500"}`} style={{ width: `${(Math.abs(r.value) / max) * 100}%` }} />
                </span>
                {r.note && <span className="mt-1 block text-xs text-gray-500">{r.note}</span>}
              </Tag>
            </li>
          );
        })}
      </ul>
      {ranked.length > top && (
        <button type="button" onClick={() => setAll((a) => !a)} className="mt-2 px-2 text-[13px] font-medium text-indigo-700 hover:underline">
          {all ? "Show fewer" : `Show all ${ranked.length}`}
        </button>
      )}
    </>
  );
}
