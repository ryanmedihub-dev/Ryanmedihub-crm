"use client";

import Link from "next/link";
import useCrmData from "@/lib/useCrmData";
import { SEVERITY, timeAgo } from "./alertUi";

/* On a record page: open alerts that list this record (patient, staff member…). Nothing when none. */
export default function RecordAlerts({ id }) {
  const { data } = useCrmData(id ? `/api/owner/alerts/list?itemId=${encodeURIComponent(id)}&status=open&pageSize=5` : null);
  const rows = data?.data?.rows || [];
  if (!rows.length) return null;
  return (
    <section aria-label="Alerts about this record" className="mb-4 rounded-lg border border-amber-200 bg-amber-50/40 px-3 py-2">
      <h2 className="text-xs font-medium text-gray-600">In {rows.length === 1 ? "an open alert" : `${rows.length} open alerts`}</h2>
      <ul className="mt-1 space-y-1 text-[13px]">
        {rows.map((a) => (
          <li key={a.id} className="flex items-center gap-2">
            <span className={`h-2 w-2 shrink-0 rounded-full ${SEVERITY[a.severity].dot}`} aria-label={SEVERITY[a.severity].label} />
            <Link href={`/owner/alerts?id=${a.id}`} className="min-w-0 flex-1 truncate text-gray-900 hover:underline">{a.title}</Link>
            <span className="shrink-0 text-xs text-gray-500">{timeAgo(a.lastSeenAt)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
