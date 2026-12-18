"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { useToast } from "@/components/Toast";
import useCrmData from "@/lib/useCrmData";
import { DEPARTMENT_LABEL, SEVERITY, alertAction, figure } from "./alertUi";

const KEY = "owner:alert-strip-closed";

/* A department's open critical + warning alerts (info only in the Alerts center) under the filter bar: 3 rows + "N more", collapsible (remembered). */
export default function AlertStrip({ department }) {
  const toast = useToast();
  const { data } = useCrmData(`/api/owner/alerts/list?department=${department}&status=open&severity=attention&pageSize=3`, { keepPreviousData: false });
  const [closed, setClosed] = useState(false);
  const [busy, setBusy] = useState(null);
  useEffect(() => { try { setClosed(localStorage.getItem(KEY) === "1"); } catch {} }, []);
  const rows = data?.data?.rows || [];
  const total = data?.data?.total || 0;
  if (!total) return null;

  const toggle = () => setClosed((c) => { try { localStorage.setItem(KEY, c ? "0" : "1"); } catch {} return !c; });
  const act = async (a, body) => {
    setBusy(a.id);
    try { await alertAction(a.id, body); toast.success(body.action === "resolve" ? "Marked resolved" : "Snoozed for a day"); }
    catch (e) { toast.error(e.message); }
    finally { setBusy(null); }
  };

  return (
    <section aria-label={`${DEPARTMENT_LABEL[department]} alerts`} className="mb-5 rounded-lg border border-amber-200 bg-amber-50/40">
      <button type="button" onClick={toggle} aria-expanded={!closed} className="flex w-full items-center gap-2 px-3 py-2 text-left text-[13px] font-medium text-gray-900">
        <ChevronDown className={`h-4 w-4 text-gray-500 transition-transform duration-150 ${closed ? "-rotate-90" : ""}`} aria-hidden />
        {total} {total === 1 ? "alert needs" : "alerts need"} attention in {DEPARTMENT_LABEL[department]}
      </button>
      {!closed && (
        <ul className="divide-y divide-amber-100 border-t border-amber-100">
          {rows.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-[13px]">
              <span className={`inline-flex h-5 items-center rounded-full px-2 text-xs font-medium ${SEVERITY[a.severity].pill}`}>{SEVERITY[a.severity].label}</span>
              <span className="min-w-0 flex-1 text-gray-900">{a.title}</span>
              {figure(a) && <span className="text-gray-500 tabular-nums">{figure(a)}</span>}
              <span className="flex items-center gap-3">
                {a.href && <Link href={a.href} className="font-medium text-indigo-700 hover:underline">Open list →</Link>}
                <button type="button" disabled={busy === a.id} onClick={() => act(a, { action: "snooze", days: 1 })} className="text-gray-600 hover:text-gray-900 disabled:opacity-50">Snooze</button>
                <button type="button" disabled={busy === a.id} onClick={() => act(a, { action: "resolve" })} className="text-gray-600 hover:text-gray-900 disabled:opacity-50">Resolve</button>
              </span>
            </li>
          ))}
          {total > rows.length && <li className="px-3 py-2 text-[13px]"><Link href={`/owner/alerts?department=${department}`} className="font-medium text-indigo-700 hover:underline">{total - rows.length} more →</Link></li>}
        </ul>
      )}
    </section>
  );
}
