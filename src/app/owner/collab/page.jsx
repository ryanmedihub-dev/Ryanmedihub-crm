"use client";

import { Info } from "lucide-react";
import { useState } from "react";
import BreakdownBars from "@/components/owner/BreakdownBars";
import DownloadButton from "@/components/owner/DownloadButton";
import KpiCard, { KpiGrid } from "@/components/owner/KpiCard";
import OwnerPage from "@/components/owner/OwnerPage";
import OwnerTable from "@/components/owner/OwnerTable";
import OwnerTabs from "@/components/owner/OwnerTabs";
import { FilterSearch, FilterSelect } from "@/components/owner/TableFilters";
import Updated from "@/components/owner/Updated";
import useOwnerData from "@/components/owner/useOwnerData";
import { Badge, ErrorState, Modal, Panel, Skeleton, table } from "@/components/ui";
import { COLLAB_BRANCHES } from "@/lib/branches";
import { formatCount, formatMoney } from "@/lib/owner/format";

const CITY_OPTIONS = COLLAB_BRANCHES.map((c) => ({ value: c, label: c }));
const STATUS_TONE = { OPEN: "amber", SETTLED: "green", CANCELLED: "gray" };
const netText = (n) => (!n ? "Settled up" : n > 0 ? `${formatMoney(Math.round(n))} they owe us` : `${formatMoney(Math.round(-n))} we owe them`);
const NET_INFO = "Open receivables from the clinics (money they collected for us) minus open payables to them (their share we haven't paid), now. Positive: the clinics owe us; negative: we owe them. Same figures as Collab settlement → Balances.";

const CASE_COLUMNS = [
  { key: "createdAt", label: "Created", format: "date" },
  { key: "patientName", label: "Patient", render: (r) => <span className="font-medium text-gray-900">{r.patientName || r.phone}</span> },
  { key: "clinic", label: "City" },
  { key: "procedure", label: "Procedure" },
  { key: "packageAmount", label: "Package", format: "money" },
  { key: "collectedByUs", label: "Collected by us", format: "money" },
  { key: "collectedByClinic", label: "By clinic", format: "money" },
  { key: "net", label: "With clinic", render: (r) => (r.net ? <span className={r.net > 0 ? "text-emerald-700" : "text-rose-700"}>{netText(r.net)}</span> : "—") },
  { key: "status", label: "Status", render: (r) => <Badge tone={STATUS_TONE[r.status]}>{r.status.charAt(0) + r.status.slice(1).toLowerCase()}</Badge> },
  { key: "clinicShare", label: "Clinic share", format: "money", hidden: true },
  { key: "patientOwes", label: "Patient still owes", format: "money", hidden: true },
  { key: "discount", label: "Discount", format: "money", hidden: true },
  { key: "phone", label: "Phone", hidden: true },
];
const SETTLEMENT_COLUMNS = [
  { key: "date", label: "Date", format: "date" },
  { key: "clinic", label: "City" },
  { key: "direction", label: "Who paid", render: (r) => <Badge tone={r.direction.startsWith("They") ? "green" : "blue"}>{r.direction}</Badge> },
  { key: "amount", label: "Amount", format: "money" },
  { key: "mode", label: "Mode" },
  { key: "cases", label: "Cases", format: "count" },
  { key: "reference", label: "Reference", hidden: true },
  { key: "remarks", label: "Remarks", hidden: true },
  { key: "by", label: "Entered by", hidden: true },
];
const CITY_COLUMNS = [
  ["label", "City"], ["appointments", "Appointments"], ["converted", "Converted"], ["revenue", "Money earned", "money"], ["cases", "Cases"],
  ["collectedByUs", "Collected by us", "money"], ["collectedByClinic", "By clinic", "money"], ["openCases", "Open now"], ["net", "Balance now", "net"],
];

function Kpis({ filters, clinic }) {
  const { data: k, meta, error, isLoading, refreshing, refresh } = useOwnerData("/api/owner/collab/kpis", filters, { clinic });
  const prev = k?.previous || {};
  return (
    <>
      <div className="mb-3 flex justify-end"><Updated meta={meta} onRefresh={refresh} busy={refreshing} /></div>
      {error && <ErrorState className="mb-4" description={error.message} onRetry={refresh} />}
      <KpiGrid className="mb-4 xl:grid-cols-6">
        <KpiCard label="Patients" info="Appointments in the collab cities: patients with a visit date in the period." value={k?.appointments} previous={prev.appointments} loading={isLoading} note={k ? `${formatCount(k.consulted)} came` : undefined} />
        <KpiCard label="Converted" info="Of those patients, the ones now booked, surgery booked or closed." value={k?.converted} previous={prev.converted} loading={isLoading} />
        <KpiCard label="Money earned" info="Payments received in the period at the collab cities (same as Sales & Revenue for these cities), including money the clinic collected." format="money" value={k?.revenue} previous={prev.revenue} loading={isLoading} />
        <KpiCard label="Open cases" info="Collab cases open now, whatever the period." value={k?.openCases} loading={isLoading} href="#cases" />
        <KpiCard label="Balance with clinics" info={NET_INFO} format="money" value={k ? Math.abs(k.net) : undefined} loading={isLoading} note={k ? netText(k.net) : undefined} />
        <KpiCard label="Settled in period" info="Settlements dated in the period: what the clinics paid us and what we paid them." format="money" value={k ? k.settlements.theyPaid + k.settlements.wePaid : undefined} loading={isLoading}
          note={k ? `${formatMoney(k.settlements.theyPaid)} in · ${formatMoney(k.settlements.wePaid)} out` : undefined} href="#settlements" />
      </KpiGrid>
    </>
  );
}

function Cases({ filters, clinic, compact }) {
  const [scope, setScope] = useState("open");
  const [q, setQ] = useState("");
  return (
    <OwnerTable id={compact ? "collab-city-cases" : "collab-cases"} title="Cases" description={scope === "open" ? "Every case open now" : "Cases created in the period"} path="/api/owner/collab/cases"
      filters={filters} extra={{ clinic, scope, q }} columns={CASE_COLUMNS} download={{ dataset: "collab.cases", extra: { clinic, scope } }} summary={(d) => `${formatCount(d.total)} cases`}
      rowHref={(r) => (r.patientId ? `/owner/clinic/patients/${r.patientId}` : null)} pageSize={compact ? 10 : 25}
      controls={<>
        <OwnerTabs label="Cases" tabs={[{ value: "open", label: "Open now" }, { value: "period", label: "Created in period" }]} value={scope} onChange={setScope} />
        <FilterSearch value={q} onChange={setQ} placeholder="Patient name or phone" />
      </>} />
  );
}

const Settlements = ({ filters, clinic, compact }) => (
  <OwnerTable id={compact ? "collab-city-settlements" : "collab-settlements"} title="Settlements" description="Dated in the period" path="/api/owner/collab/settlements" filters={filters} extra={{ clinic }}
    columns={SETTLEMENT_COLUMNS} download={{ dataset: "collab.settlements", extra: { clinic } }} pageSize={compact ? 10 : 25}
    summary={(d) => `${formatCount(d.total)} settlements · ${formatMoney(d.totals.theyPaid)} received · ${formatMoney(d.totals.wePaid)} paid`} />
);

function CityTable({ filters, onOpen }) {
  const { data, error, isLoading, refresh } = useOwnerData("/api/owner/collab/by-clinic", filters);
  const [sort, setSort] = useState({ key: "revenue", dir: -1 });
  const rows = [...(data?.rows || [])].sort((a, b) => (sort.key === "label" ? a.label.localeCompare(b.label) * -sort.dir : (a[sort.key] - b[sort.key]) * sort.dir));
  const total = (k) => (data?.rows || []).reduce((s, r) => s + r[k], 0);
  const cell = (r, [k, , f]) => (f === "money" ? formatMoney(Math.round(r[k])) : f === "net" ? <span className={r.net > 0 ? "text-emerald-700" : r.net < 0 ? "text-rose-700" : "text-gray-400"}>{r.net ? `${r.net > 0 ? "+" : "−"}${formatMoney(Math.round(Math.abs(r.net)))}` : "—"}</span> : formatCount(r[k]));
  return (
    <Panel title="Cities" description="Click a city for its cases and settlements. Balance: + they owe us, − we owe them." flush actions={<DownloadButton dataset="collab.byClinic" filters={filters} />}>
      {error ? <ErrorState description={error.message} onRetry={refresh} /> : isLoading ? <Skeleton className="m-4 h-64" /> : (
        <div className={table.wrap}>
          <table className={table.table}>
            <thead className={table.thead}>
              <tr>
                {CITY_COLUMNS.map(([k, label], i) => (
                  <th key={k} scope="col" className={i ? table.thNum : table.th} aria-sort={sort.key === k ? (sort.dir > 0 ? "ascending" : "descending") : undefined}>
                    <button type="button" className="hover:text-gray-900" onClick={() => setSort((s) => ({ key: k, dir: s.key === k ? -s.dir : -1 }))}>{label}{sort.key === k ? (sort.dir > 0 ? " ↑" : " ↓") : ""}</button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className={table.tbody}>
              {rows.map((r) => (
                <tr key={r.key} className={`${table.tr} cursor-pointer hover:bg-gray-50`} onClick={() => onOpen(r.key)}>
                  {CITY_COLUMNS.map((c, i) => (
                    <td key={c[0]} className={i ? table.tdNum : table.td}>
                      {i ? cell(r, c) : <button type="button" className="font-medium text-gray-900 hover:underline" onClick={(e) => { e.stopPropagation(); onOpen(r.key); }}>{r.label}</button>}
                    </td>
                  ))}
                </tr>
              ))}
              <tr className="bg-gray-50 font-semibold">
                {CITY_COLUMNS.map((c, i) => <td key={c[0]} className={i ? table.tdNum : table.td}>{i ? cell(Object.fromEntries(CITY_COLUMNS.slice(1).map(([k]) => [k, total(k)])), c) : "All cities"}</td>)}
              </tr>
            </tbody>
          </table>
        </div>
      )}
      {data && (
        <div className="border-t border-gray-100 p-4">
          <h3 className="mb-2 text-sm font-semibold text-gray-900">Money earned by city</h3>
          <BreakdownBars top={10} rows={data.rows.filter((r) => r.revenue).map((r) => ({ key: r.key, label: r.label, value: r.revenue }))} onSelect={onOpen} />
        </div>
      )}
    </Panel>
  );
}

function Collab({ filters, setFilters, params }) {
  const clinic = params.get("clinic") || "";
  const [open, setOpen] = useState(null);
  return (
    <>
      <p className="mb-4 flex items-start gap-2 rounded-lg bg-blue-50 px-4 py-2.5 text-[13px] text-blue-900">
        <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        <span>Collab tracking restarted in November 2026; earlier cases are closed. Case and settlement figures before 1 Nov 2026 aren&apos;t reliable. Patient and money figures are.</span>
      </p>
      <Kpis filters={filters} clinic={clinic} />
      {!clinic && <div className="mb-4"><CityTable filters={filters} onOpen={setOpen} /></div>}
      <div id="cases" className="mb-4 scroll-mt-20"><Cases filters={filters} clinic={clinic} /></div>
      <div id="settlements" className="scroll-mt-20"><Settlements filters={filters} clinic={clinic} /></div>
      {open && (
        <Modal title={open} description="Collab city: the period chosen above" onClose={() => setOpen(null)} size="xl">
          <div className="space-y-4">
            <Kpis filters={filters} clinic={open} />
            <Cases filters={filters} clinic={open} compact />
            <Settlements filters={filters} clinic={open} compact />
            <button type="button" className="text-sm font-medium text-blue-700 hover:underline" onClick={() => { setFilters({ clinic: open }); setOpen(null); }}>Show only {open} on this page</button>
          </div>
        </Modal>
      )}
    </>
  );
}

export default function CollabPage() {
  return (
    <OwnerPage title="Collab Clinics" description={`${COLLAB_BRANCHES.length} partner cities: patients, money and settlements.`} filterBar={{ branch: false }}
      pageFilters={({ params, setFilters }) => <FilterSelect label="City" allLabel="All collab cities" value={params.get("clinic") || ""} options={CITY_OPTIONS} onChange={(clinic) => setFilters({ clinic })} className="md:w-48" />}>
      {(args) => <Collab {...args} />}
    </OwnerPage>
  );
}
