"use client";

import Link from "next/link";
import { SEVERITY } from "@/components/owner/alerts/alertUi";
import StatusBadge from "@/components/owner/StatusBadge";
import { Badge, EmptyState, table } from "@/components/ui";
import { formatCount, formatPercent, formatValue } from "@/lib/owner/format";
import { MONEY_METRICS } from "@/lib/owner/targetsMath";

// What every Sales page shares: links, target pills, columns and small tables.
export const agentHref = (id) => `/owner/sales/agents/${id}`;
export const teamHref = (key) => `/owner/sales/teams/${encodeURIComponent(key)}`;
export const linkClass = "font-medium text-gray-900 hover:underline";
export const moreClass = "text-[13px] font-medium text-indigo-700 hover:underline";
export const metricFormat = (m) => (MONEY_METRICS.includes(m) ? "money" : "count");
export const BRANCH_NOTE = "The branch filter is the patient's branch";

const TONE = { behind: "red", "on track": "blue", ahead: "green" };
export const TargetPill = ({ status }) => (status ? <Badge tone={TONE[status]}>{status === "behind" ? "Behind" : status === "ahead" ? "Ahead" : "On track"}</Badge> : "—");
export const targetText = (r) => (r.target === null || r.target === undefined ? "—" : `${formatValue(r.target, metricFormat(r.targetMetric || r.metric))} ${(r.targetLabel || r.metricLabel || "").toLowerCase()}`);
export const AgentName = ({ r }) => <><Link href={agentHref(r.id)} className={linkClass}>{r.name}</Link>{r.active === false && <Badge className="ml-1.5">Left</Badge>}</>;

const figure = (key, label, format = "count") => ({ key, label, format, sort: true });
export const FIGURES = [
  figure("patientsAdded", "Patients added"), figure("appointments", "Appointments"), figure("consulted", "Came"), figure("converted", "Converted"), figure("conversionRate", "Conversion", "percent"), figure("revenue", "Money earned", "money"),
];
export const PATIENTS = [
  { key: "name", label: "Patient", sort: true, render: (r) => <Link href={`/owner/clinic/patients/${r.id}`} className={linkClass}>{r.name || "—"}</Link> },
  { key: "phone", label: "Phone" }, { key: "branch", label: "Branch" },
  { key: "agent", label: "Agent", render: (r) => (r.agentId ? <Link href={agentHref(r.agentId)} className="hover:underline">{r.agent}</Link> : r.agent || "Nobody recorded") },
  { key: "tl", label: "Team leader" }, { key: "visitDate", label: "Visit date", format: "date", sort: true }, { key: "status", label: "Status", render: (r) => <StatusBadge status={r.status} /> },
  { key: "counsellor", label: "Counsellor" }, { key: "package", label: "Package", format: "money", sort: true }, { key: "received", label: "Received", format: "money" }, { key: "pending", label: "Pending", format: "money", sort: true },
];

// A small table for rows already loaded. columns as in OwnerTable (no sorting or paging).
export function MiniTable({ columns, rows, empty = "Nothing in this period", keyOf = (r) => r.id || r.key }) {
  if (!rows.length) return <EmptyState title={empty} className="py-8" />;
  const num = (c) => ["money", "count", "percent"].includes(c.format);
  return (
    <div className={table.wrap}>
      <table className={table.table}>
        <thead className={table.thead}><tr>{columns.map((c) => <th key={c.key} scope="col" className={num(c) ? table.thNum : table.th}>{c.label}</th>)}</tr></thead>
        <tbody className={table.tbody}>{rows.map((r, i) => <tr key={`${keyOf(r)}-${i}`} className={table.tr}>{columns.map((c) => <td key={c.key} className={num(c) ? table.tdNum : table.td}>{c.render ? c.render(r) : formatValue(r[c.key], c.format)}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

export function AlertList({ alerts, empty = "Nothing needs attention." }) {
  if (!alerts.length) return <p className="px-4 py-6 text-center text-sm text-gray-500">{empty}</p>;
  return (
    <ul className="divide-y divide-gray-100">
      {alerts.map((a) => (
        <li key={a.id}>
          <Link href={`/owner/alerts?id=${a.id}`} className="flex gap-2.5 px-4 py-2 text-[13px] hover:bg-gray-50">
            <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${SEVERITY[a.severity].dot}`} role="img" aria-label={SEVERITY[a.severity].label} />
            <span className="min-w-0 text-gray-800">{a.title}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

// Appointments → came → converted → fully paid → surgery done, each as a share of the appointments.
const STEPS = [["appointments", "Appointments"], ["consulted", "Came"], ["converted", "Converted"], ["fullyPaid", "Fully paid"], ["surgeryDone", "Surgery done"]];
export function Funnel({ f }) {
  if (!f.appointments) return <EmptyState title="No appointments in this period" className="py-8" />;
  return (
    <ol className="space-y-2">
      {STEPS.map(([k, label]) => {
        const share = (f[k] / f.appointments) * 100;
        return (
          <li key={k} className="text-[13px]">
            <span className="flex justify-between gap-3"><span className="text-gray-700">{label}</span><span className="font-medium tabular-nums text-gray-900">{formatCount(f[k])}<span className="ml-2 inline-block w-12 text-right text-xs font-normal text-gray-500">{formatPercent(Math.round(share * 10) / 10)}</span></span></span>
            <span className="mt-1 block h-2 rounded-full bg-gray-100" aria-hidden><span className="block h-full rounded-full bg-indigo-500" style={{ width: `${share}%` }} /></span>
          </li>
        );
      })}
    </ol>
  );
}
