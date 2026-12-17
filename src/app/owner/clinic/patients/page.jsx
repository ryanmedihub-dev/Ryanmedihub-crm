"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { Segmented } from "@/components/reports/FilterBar";
import InfoTip from "@/components/owner/InfoTip";
import StatusBadge from "@/components/owner/StatusBadge";
import KpiCard, { KpiGrid } from "@/components/owner/KpiCard";
import OwnerPage from "@/components/owner/OwnerPage";
import OwnerTable from "@/components/owner/OwnerTable";
import OwnerTabs from "@/components/owner/OwnerTabs";
import { FilterChip, FilterSearch, FilterSelect, employeeOptions } from "@/components/owner/TableFilters";
import Updated from "@/components/owner/Updated";
import useOwnerData from "@/components/owner/useOwnerData";
import { ErrorState, Input, Panel, Skeleton, table } from "@/components/ui";
import { DEFINITIONS, STATUS_LABELS } from "@/lib/owner/definitions";
import { changePercent, formatCount, formatMoney, formatPercent } from "@/lib/owner/format";

const DATE_BASIS = [{ value: "visitDate", label: "Visit date" }, { value: "createdAt", label: "Added on" }, { value: "surgeryDate", label: "Surgery date" }];
const KEYS = ["dateField", "status", "agentId", "counsellorId", "q", "minPending"];
const CAME = "NOT_CONVERTED,BOOKING_DONE,SURGERY_BOOKED,CLOSED,CONSULTED";
const STEPS = [
  { key: "appointments", label: "Appointments", status: "" },
  { key: "consulted", label: "Came for consult", status: CAME },
  { key: "converted", label: "Converted (paid)", status: "BOOKING_DONE,SURGERY_BOOKED,CLOSED" },
  { key: "fullyPaid", label: "Fully paid", status: "SURGERY_BOOKED,CLOSED" },
  { key: "surgeryDone", label: "Surgery done", status: "CLOSED" },
];
const DROPS = [
  { key: "notVisited", label: "Didn't come", status: "NOT_VISITED" },
  { key: "notConverted", label: "Came but didn't pay", status: "NOT_CONVERTED" },
  { key: "upcoming", label: "Upcoming", status: "NEW" },
];
const TAB_STATUSES = ["NEW", "NOT_VISITED", "NOT_CONVERTED", "BOOKING_DONE", "SURGERY_BOOKED", "CLOSED"];
const SET_NAMES = Object.fromEntries([...STEPS, ...DROPS].map((s) => [s.status, s.label]));

const nameCell = (r) => <Link href={`/owner/clinic/patients/${r.id}`} className="font-medium text-gray-900 hover:underline">{r.name || "—"}</Link>;
const COLUMNS = [
  { key: "name", label: "Name", sort: true, render: nameCell },
  { key: "phone", label: "Phone", hidden: true },
  { key: "branch", label: "Branch" },
  { key: "visitDate", label: "Visit date", format: "date", sort: true },
  { key: "status", label: "Status", render: (r) => <StatusBadge status={r.status} /> },
  { key: "agent", label: "Agent", hidden: true },
  { key: "counsellor", label: "Counsellor", hidden: true },
  { key: "technique", label: "Technique", hidden: true },
  { key: "package", label: "Package", format: "money", sort: true },
  { key: "received", label: "Received", format: "money", hidden: true },
  { key: "pending", label: "Pending", format: "money", sort: true },
  { key: "surgeryDate", label: "Surgery date", format: "date", sort: true, hidden: true },
  { key: "createdAt", label: "Added on", format: "date", sort: true, hidden: true },
];
const DUES_COLUMNS = [
  { key: "name", label: "Name", render: nameCell },
  { key: "pending", label: "Pending", format: "money" },
  { key: "branch", label: "Branch" },
  { key: "status", label: "Status", render: (r) => <StatusBadge status={r.status} /> },
  { key: "phone", label: "Phone", hidden: true },
  { key: "package", label: "Package", format: "money" },
  { key: "received", label: "Received", format: "money", hidden: true },
  { key: "discount", label: "Discount", format: "money", hidden: true },
  { key: "lastPaymentDate", label: "Last payment", render: (r) => (r.lastPaymentDate ? `${r.daysSincePayment} days ago` : "No payment recorded") },
  { key: "agent", label: "Agent", hidden: true },
  { key: "counsellor", label: "Counsellor", hidden: true },
];
const toList = () => document.getElementById("patients")?.scrollIntoView({ behavior: "smooth", block: "start" });

function Change({ now, before }) {
  const c = changePercent(now, before);
  if (!c) return null;
  const Arrow = c > 0 ? ArrowUpRight : ArrowDownRight;
  return <span className={`inline-flex items-center text-xs font-medium ${c > 0 ? "text-emerald-700" : "text-rose-700"}`} title={`Before: ${formatCount(before)}`}><Arrow className="h-3 w-3" aria-hidden />{Math.abs(c)}%</span>;
}

function Funnel({ data, compare, onPick }) {
  const max = data.appointments || 1;
  return (
    <>
      <ol className="space-y-1">
        {STEPS.map((s, i) => {
          const prev = i ? data[STEPS[i - 1].key] : null;
          return (
            <li key={s.key} className="relative">
              <button type="button" onClick={() => onPick(s.status)} className="block w-full rounded-lg px-2 py-2 text-left hover:bg-gray-50">
                <span className="flex items-baseline justify-between gap-3 text-[13px]">
                  <span className="text-gray-700">{s.label}</span>
                  <span className="flex shrink-0 items-baseline gap-2 tabular-nums">
                    <span className="text-base font-semibold text-gray-900">{formatCount(data[s.key])}</span>
                    {i > 0 && <span className="w-24 whitespace-nowrap text-right text-xs text-gray-500">{prev ? `${formatPercent((data[s.key] / prev) * 100)} of above` : "—"}</span>}
                    {compare && <span className="w-14 text-right"><Change now={data[s.key]} before={data.previous[s.key]} /></span>}
                  </span>
                </span>
                <span className="mt-1.5 block h-2 rounded-full bg-gray-100" aria-hidden>
                  <span className="block h-full rounded-full bg-indigo-500" style={{ width: `${(data[s.key] / max) * 100}%` }} />
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      <div className="mt-3 flex flex-wrap gap-2 px-2">
        {DROPS.map((d) => (
          <button key={d.key} type="button" onClick={() => onPick(d.status)} className="inline-flex h-8 items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 text-[13px] text-gray-700 hover:border-gray-300 hover:bg-gray-50">
            {d.label}<span className="font-semibold tabular-nums text-gray-900">{formatCount(data[d.key])}</span>
          </button>
        ))}
      </div>
    </>
  );
}

function Breakdown({ filters, onPick }) {
  const [tab, setTab] = useState("branch");
  const [sort, setSort] = useState({ key: "appointments", dir: -1 });
  const { data, error, isLoading, refresh } = useOwnerData("/api/owner/patients/funnel", filters, { groupBy: tab });
  const rows = [...(data?.rows || [])].sort((a, b) => sort.dir * (((a[sort.key] ?? -1) > (b[sort.key] ?? -1)) - ((a[sort.key] ?? -1) < (b[sort.key] ?? -1))));
  const cols = [["appointments", "Appointments"], ["consulted", "Came"], ["converted", "Converted"], ["convertedRate", "Conversion"]];
  const th = (key, label) => (
    <th key={key} scope="col" className={table.thNum} aria-sort={sort.key === key ? (sort.dir > 0 ? "ascending" : "descending") : undefined}>
      <button type="button" onClick={() => setSort((s) => ({ key, dir: s.key === key ? -s.dir : -1 }))} className="hover:text-gray-900">{label}{sort.key === key ? (sort.dir > 0 ? " ↑" : " ↓") : ""}</button>
    </th>
  );
  return (
    <Panel flush className="mb-4" title="Journey by branch, agent and counsellor" description="Patients with a visit date in the period">
      <div className="px-4 pt-4 sm:px-5"><OwnerTabs label="Split by" value={tab} onChange={setTab} tabs={[{ value: "branch", label: "By branch" }, { value: "agent", label: "By agent" }, { value: "counsellor", label: "By counsellor" }]} /></div>
      {error ? <ErrorState description={error.message} onRetry={refresh} /> : isLoading ? <Skeleton className="m-5 h-48" /> : (
        <div className={`${table.wrap} mt-3 max-h-[28rem] overflow-y-auto`}>
          <table className={table.table}>
            <thead className={table.thead}><tr><th scope="col" className={table.th}>{tab === "branch" ? "Branch" : tab === "agent" ? "Agent" : "Counsellor"}</th>{cols.map(([k, l]) => th(k, l))}</tr></thead>
            <tbody className={table.tbody}>
              {rows.map((r) => (
                <tr key={r.key} className={table.tr}>
                  <td className={table.td}>
                    {tab === "branch" ? <button type="button" className="hover:underline" onClick={() => onPick({ branch: r.key === "none" ? "All" : r.key })}>{r.label}</button>
                      : <button type="button" className="hover:underline" onClick={() => onPick({ [`${tab}Id`]: r.key })}>{r.label}</button>}
                  </td>
                  <td className={table.tdNum}>{formatCount(r.appointments)}</td>
                  <td className={table.tdNum}>{formatCount(r.consulted)}</td>
                  <td className={table.tdNum}>{formatCount(r.converted)}</td>
                  <td className={table.tdNum}>{formatPercent(r.convertedRate)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

function Patients({ filters, setFilters, params }) {
  const own = Object.fromEntries(KEYS.map((k) => [k, params.get(k) || ""]));
  const dues = own.status === "dues";
  const funnel = useOwnerData("/api/owner/patients/funnel", filters);
  const added = useOwnerData("/api/owner/patients/added", filters);
  const owed = useOwnerData("/api/owner/patients/dues", filters, { pageSize: 1 });
  const { status: _s, ...countFilters } = own;
  const counts = useOwnerData("/api/owner/patients/status-counts", filters, countFilters);
  const { data: options } = useOwnerData("/api/owner/options");
  const f = funnel.data;
  const listStatus = (status) => { setFilters({ status, dateField: "", q: "" }); toList(); };

  const tabs = [
    { value: "", label: `All${counts.data ? ` ${formatCount(counts.data.total)}` : ""}` },
    ...TAB_STATUSES.map((s) => ({ value: s, label: `${STATUS_LABELS[s]}${counts.data ? ` ${formatCount(counts.data.counts[s])}` : ""}` })),
    { value: "dues", label: "Dues" },
  ];
  const tabValue = tabs.some((t) => t.value === own.status) ? own.status : "custom";

  return (
    <>
      <div className="mb-3 flex justify-end"><Updated meta={funnel.meta} onRefresh={funnel.refresh} busy={funnel.refreshing} /></div>
      <KpiGrid className="mb-4">
        <KpiCard definitionId="newPatients" value={added.data?.total} previous={filters.compare ? added.data?.previous.total : undefined} loading={added.isLoading} target={{ filters, metric: "newPatients" }} />
        <KpiCard definitionId="appointments" value={f?.appointments} previous={filters.compare ? f?.previous.appointments : undefined} loading={funnel.isLoading} href="#patients" target={{ filters, metric: "appointments" }} />
        <KpiCard definitionId="conversionRate" format="percent" value={f?.convertedRate} loading={funnel.isLoading} note={filters.compare && f?.previous.convertedRate != null ? `${formatPercent(f.previous.convertedRate)} before` : undefined} />
        <KpiCard definitionId="pendingDues" format="money" value={owed.data?.totalAmount} loading={owed.isLoading} note={owed.data ? `${formatCount(owed.data.total)} patients · now` : undefined} href="?status=dues#patients" />
      </KpiGrid>

      <Panel className="relative mb-4" title="Patient journey" description="Patients with a visit date in the period, by where they are today. Click a step to see them." actions={<InfoTip text={`${DEFINITIONS.consulted.short} ${DEFINITIONS.converted.short}`} label="the journey" />}>
        {funnel.error ? <ErrorState description={funnel.error.message} onRetry={funnel.refresh} /> : funnel.isLoading ? <Skeleton className="h-64" /> : <Funnel data={f} compare={filters.compare} onPick={listStatus} />}
      </Panel>

      <Breakdown filters={filters} onPick={(patch) => { setFilters({ ...patch, status: "", dateField: "" }); toList(); }} />

      <div id="patients" className="scroll-mt-20">
        <OwnerTabs label="Status" tabs={tabs} value={tabValue} onChange={(status) => setFilters({ status })} className="mb-3 overflow-x-auto" />
        <OwnerTable
          key={dues ? "dues" : "list"}
          id={dues ? "patients-dues" : "patients"}
          title={dues ? "Patients who owe money" : "Patients"}
          description={dues ? "Booked patients with part of their package unpaid, as of now (not limited to the period)" : own.q ? "Search covers all dates" : undefined}
          path={dues ? "/api/owner/patients/dues" : "/api/owner/patients/list"}
          filters={filters}
          extra={dues ? {} : own}
          defaultSort={dues ? undefined : { key: own.dateField || "visitDate", dir: "desc" }}
          columns={dues ? DUES_COLUMNS : COLUMNS}
          download={{ dataset: dues ? "patients.dues" : "patients" }}
          emptyTitle={dues ? "Nobody owes money" : "No patients match these filters"}
          summary={(d) => (dues ? `${formatCount(d.total)} patients · ${formatMoney(d.totalAmount)} pending` : `${formatCount(d.total)} patients`)}
          controls={!dues && (
            <>
              {tabValue === "custom" && <FilterChip onClear={() => setFilters({ status: "" })}>{SET_NAMES[own.status] || own.status.split(",").map((s) => STATUS_LABELS[s] || s).join(", ")}</FilterChip>}
              <FilterSearch value={own.q} onChange={(q) => setFilters({ q })} />
              <FilterSelect label="Agent" value={own.agentId} options={employeeOptions(options?.employees, "No agent recorded")} onChange={(agentId) => setFilters({ agentId })} />
              <FilterSelect label="Counsellor" value={own.counsellorId} options={employeeOptions(options?.employees, "No counsellor recorded")} onChange={(counsellorId) => setFilters({ counsellorId })} />
              <label className="col-span-2 flex items-center gap-2 text-[13px] text-gray-600 md:col-span-1">
                Owes more than ₹
                <Input type="number" min="0" inputMode="numeric" defaultValue={own.minPending} key={own.minPending} onBlur={(e) => setFilters({ minPending: e.target.value })} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} className="w-28" aria-label="Owes more than, in rupees" />
              </label>
            </>
          )}
        />
      </div>
    </>
  );
}

export default function PatientsPage() {
  return (
    <OwnerPage
      title="Patients"
      description="Every patient's journey from appointment to surgery."
      pageFilters={({ params, setFilters }) => (
        <span className="flex items-center gap-2 text-[13px] text-gray-500">
          List by
          <Segmented label="List by" options={DATE_BASIS} value={params.get("dateField") || "visitDate"} onChange={(v) => setFilters({ dateField: v === "visitDate" ? "" : v })} />
        </span>
      )}
    >
      {(args) => <Patients {...args} />}
    </OwnerPage>
  );
}
