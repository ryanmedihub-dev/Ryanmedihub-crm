"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import DownloadButton from "@/components/owner/DownloadButton";
import OwnerPage from "@/components/owner/OwnerPage";
import useOwnerData, { ownerUrl } from "@/components/owner/useOwnerData";
import { NetCell, clinicHref } from "@/components/owner/collab/collabUi";
import { ErrorState, Panel, Skeleton, table } from "@/components/ui";
import { formatCount, formatDate, formatMoney } from "@/lib/owner/format";

const COLUMNS = [
  ["label", "City"], ["appointments", "Appointments"], ["consulted", "Came"], ["converted", "Converted"], ["revenue", "Money earned", "money"], ["openCases", "Open cases"],
  ["collectedByUs", "Collected by us", "money"], ["collectedByClinic", "By clinic", "money"], ["clinicShare", "Clinic share", "money"], ["net", "Balance now", "net"], ["lastSettlement", "Last settlement", "date"],
];

function Clinics({ filters }) {
  const router = useRouter();
  const { data, error, isLoading, refresh } = useOwnerData("/api/owner/collab/by-clinic", filters);
  const [sort, setSort] = useState({ key: "revenue", dir: -1 });
  const val = (r, k) => (k === "lastSettlement" ? (r[k] ? new Date(r[k]).getTime() : 0) : r[k]);
  const rows = [...(data?.rows || [])].sort((a, b) => (sort.key === "label" ? a.label.localeCompare(b.label) * -sort.dir : (val(a, sort.key) - val(b, sort.key)) * sort.dir));
  const total = Object.fromEntries(COLUMNS.slice(1, -1).map(([k]) => [k, (data?.rows || []).reduce((s, r) => s + (r[k] || 0), 0)]));
  const cell = (r, [k, , f]) => (f === "money" ? formatMoney(Math.round(r[k] || 0)) : f === "net" ? <NetCell n={r.net} /> : f === "date" ? (r[k] ? formatDate(r[k]) : "—") : formatCount(r[k]));
  const open = (city) => router.push(ownerUrl(clinicHref(city), filters));
  return (
    <Panel flush title="Cities" description="Period figures: appointments, money, cases created (collected, clinic share). Now: open cases, balance (+ they owe us, − we owe them). Click a city." actions={<DownloadButton dataset="collab.byClinic" filters={filters} />}>
      {error ? <ErrorState description={error.message} onRetry={refresh} /> : isLoading ? <Skeleton className="m-4 h-72" /> : (
        <div className={table.wrap}>
          <table className={table.table}>
            <thead className={table.thead}>
              <tr>{COLUMNS.map(([k, label], i) => (
                <th key={k} scope="col" className={i ? table.thNum : table.th} aria-sort={sort.key === k ? (sort.dir > 0 ? "ascending" : "descending") : undefined}>
                  <button type="button" className="hover:text-gray-900" onClick={() => setSort((s) => ({ key: k, dir: s.key === k ? -s.dir : -1 }))}>{label}{sort.key === k ? (sort.dir > 0 ? " ↑" : " ↓") : ""}</button>
                </th>
              ))}</tr>
            </thead>
            <tbody className={table.tbody}>
              {rows.map((r) => (
                <tr key={r.key} className={`${table.tr} cursor-pointer hover:bg-gray-50`} onClick={() => open(r.key)}>
                  {COLUMNS.map((c, i) => <td key={c[0]} className={i ? table.tdNum : table.td}>{i ? cell(r, c) : <a href={ownerUrl(clinicHref(r.key), filters)} onClick={(e) => { e.preventDefault(); open(r.key); }} className="font-medium text-gray-900 hover:underline">{r.label}</a>}</td>)}
                </tr>
              ))}
              <tr className="bg-gray-50 font-semibold">
                {COLUMNS.map((c, i) => <td key={c[0]} className={i ? table.tdNum : table.td}>{i === 0 ? "All cities" : i === COLUMNS.length - 1 ? "" : cell(total, c)}</td>)}
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

export default function ClinicsPage() {
  return <OwnerPage title="Collab clinics" description="Every collab city side by side." filterBar={{ branch: false }}>{(args) => <Clinics {...args} />}</OwnerPage>;
}
