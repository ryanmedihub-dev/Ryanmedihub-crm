"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Bell } from "lucide-react";
import { DEPARTMENT_LABEL, SEVERITY, figure, timeAgo } from "./alertUi";

/* Top-bar bell: open critical + warning count for the active books, newest 8 in a popover. */
export default function AlertBell({ summary }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const away = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false);
    const esc = (e) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", away);
    window.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", away); window.removeEventListener("keydown", esc); };
  }, [open]);
  const badge = summary?.badge || 0;
  const newest = summary?.newest || [];

  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={`Alerts${badge ? `, ${badge} need attention` : ""}`}
        className="relative grid place-items-center w-8 h-8 rounded-md text-gray-600 hover:bg-gray-100 hover:text-gray-900">
        <Bell className="w-4 h-4" aria-hidden />
        {badge > 0 && <span className="absolute -top-0.5 -right-0.5 min-w-4 h-4 px-1 rounded-full bg-rose-600 text-white text-[10px] font-semibold leading-4 text-center tabular-nums">{badge > 99 ? "99+" : badge}</span>}
      </button>
      {open && (
        <div className="absolute right-0 top-full mt-2 w-[22rem] max-w-[calc(100vw-1rem)] rounded-lg border border-gray-200 bg-white shadow-lg z-[60]">
          <div className="flex items-center justify-between px-3 py-2.5 border-b border-gray-100">
            <p className="text-sm font-semibold text-gray-900">Alerts</p>
            <p className="text-xs text-gray-500">{summary?.lastRunAt ? `Checked ${timeAgo(summary.lastRunAt)}` : "Not checked yet"}</p>
          </div>
          {newest.length === 0 ? <p className="px-3 py-6 text-center text-sm text-gray-500">Nothing needs attention.</p> : (
            <ul className="max-h-96 overflow-y-auto divide-y divide-gray-100">
              {newest.map((a) => (
                <li key={a.id}>
                  <Link href={`/owner/alerts?id=${a.id}`} onClick={() => setOpen(false)} className="flex gap-2.5 px-3 py-2.5 hover:bg-gray-50">
                    <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${SEVERITY[a.severity].dot}`} aria-label={SEVERITY[a.severity].label} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13px] leading-5 text-gray-900">{a.title}</span>
                      <span className="block text-xs text-gray-500 tabular-nums">{[DEPARTMENT_LABEL[a.department], figure(a), timeAgo(a.lastSeenAt)].filter(Boolean).join(" · ")}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <Link href="/owner/alerts" onClick={() => setOpen(false)} className="block border-t border-gray-100 px-3 py-2.5 text-center text-[13px] font-medium text-indigo-700 hover:bg-gray-50">View all alerts</Link>
        </div>
      )}
    </div>
  );
}
