"use client";

import Link from "next/link";
import { useState } from "react";
import OwnerTable from "@/components/owner/OwnerTable";
import OwnerTabs from "@/components/owner/OwnerTabs";
import { FilterSearch, FilterSelect } from "@/components/owner/TableFilters";
import useOwnerData from "@/components/owner/useOwnerData";
import { Facts } from "@/components/owner/marketing/marketingUi";
import { MiniTable, linkClass } from "@/components/owner/sales/salesUi";
import { LogList, payableHref, receivableHref, txnHref } from "@/components/owner/finance/financeUi";
import { Badge, ErrorState, Modal, Skeleton } from "@/components/ui";
import { COLLAB_BRANCHES } from "@/lib/branches";
import { formatCount, formatDate, formatMoney } from "@/lib/owner/format";

export const clinicHref = (city) => `/owner/collab/clinics/${encodeURIComponent(city)}`;
export const netText = (n) => (!n ? "Settled up" : n > 0 ? `${formatMoney(Math.round(n))} they owe us` : `${formatMoney(Math.round(-n))} we owe them`);
export const NET_INFO = "Open receivables from the clinics (money they collected for us) minus open payables to them (their share we haven't paid), now. Positive: the clinics owe us; negative: we owe them. Same figures as Collab settlement → Balances.";
export const RESTART_NOTE = "Collab tracking restarted in November 2026; earlier cases are closed. Case and settlement figures before 1 Nov 2026 aren't reliable. Patient and money figures are.";
export const CITY_OPTIONS = COLLAB_BRANCHES.map((c) => ({ value: c, label: c }));
const STATUS_TONE = { OPEN: "amber", SETTLED: "green", CANCELLED: "gray" };
const title = (s) => s.charAt(0) + s.slice(1).toLowerCase();
export const NetCell = ({ n }) => (n ? <span className={n > 0 ? "text-emerald-700" : "text-rose-700"}>{n > 0 ? "+" : "−"}{formatMoney(Math.round(Math.abs(n)))}</span> : <span className="text-gray-400">—</span>);

const CASE_COLUMNS = [
  { key: "createdAt", label: "Created", format: "date" },
  { key: "patientName", label: "Patient", render: (r) => <span className="font-medium text-gray-900">{r.patientName || r.phone}</span> },
  { key: "clinic", label: "City" },
  { key: "procedure", label: "Procedure" },
  { key: "packageAmount", label: "Package", format: "money" },
  { key: "clinicShare", label: "Clinic share", format: "money" },
  { key: "collectedByUs", label: "Collected by us", format: "money" },
  { key: "collectedByClinic", label: "By clinic", format: "money" },
  { key: "net", label: "With clinic", render: (r) => <NetCell n={r.net} /> },
  { key: "status", label: "Status", render: (r) => <Badge tone={STATUS_TONE[r.status]}>{title(r.status)}</Badge> },
  { key: "patientOwes", label: "Patient still owes", format: "money", hidden: true },
  { key: "discount", label: "Discount", format: "money", hidden: true },
  { key: "phone", label: "Phone", hidden: true },
];

function CaseDrawer({ id, onClose }) {
  const { data: c, error, isLoading, refresh } = useOwnerData(`/api/owner/collab/cases/${id}`, {});
  return (
    <Modal title={c ? `${c.patientName || "Patient"} · ${c.clinic}` : "Collab case"} description={c ? `${c.procedure} · created ${formatDate(c.createdAt)} · ${title(c.status)}` : undefined} onClose={onClose} size="lg">
      {error ? <ErrorState description={error.message} onRetry={refresh} /> : isLoading || !c ? <Skeleton className="h-64" /> : (
        <div className="space-y-5">
          <Facts items={[
            ["Package", formatMoney(c.packageAmount)], ["Clinic share", formatMoney(c.clinicShare)], ["Collected by us", formatMoney(c.collectedByUs)], ["Collected by the clinic", formatMoney(c.collectedByClinic)],
            ["Discount", c.discount ? formatMoney(c.discount) : null], ["Patient still owes", formatMoney(c.patientOwes)], ["Balance with the clinic", <NetCell key="n" n={c.net} />],
            ["They owe us (receivable)", c.receivable ? <Link key="r" href={receivableHref(c.receivable.id)} className={linkClass}>{formatMoney(c.receivable.pending ?? 0)} of {formatMoney(c.receivable.total ?? 0)} · {c.receivable.status}</Link> : null],
            ["We owe them (payable)", c.payable ? <Link key="p" href={payableHref(c.payable.id)} className={linkClass}>{formatMoney(c.payable.pending ?? 0)} of {formatMoney(c.payable.total ?? 0)} · {c.payable.status}</Link> : null],
            ["Share settled on", c.shareSettledAt ? formatDate(c.shareSettledAt) : null], ["Patient", c.patientId ? <Link key="pt" href={`/owner/clinic/patients/${c.patientId}`} className={linkClass}>Open patient</Link> : null], ["Remarks", c.remarks],
          ]} />
          <section>
            <h3 className="mb-2 text-sm font-semibold text-gray-900">Collections</h3>
            <MiniTable rows={c.collections} empty="No collections recorded" keyOf={(r, i) => i} columns={[{ key: "date", label: "Date", format: "date" }, { key: "by", label: "By" }, { key: "amount", label: "Amount", format: "money" }, { key: "discount", label: "Discount", format: "money" }, { key: "mode", label: "Mode" }, { key: "recordedBy", label: "Recorded by" }]} />
          </section>
          <section>
            <h3 className="mb-2 text-sm font-semibold text-gray-900">Finance entries</h3>
            <MiniTable rows={c.transactions} empty="No linked entries" columns={[{ key: "date", label: "Date", format: "date" }, { key: "kind", label: "What", render: (r) => <Link href={txnHref(r.id)} className={linkClass}>{r.kind}</Link> }, { key: "amount", label: "Amount", format: "money" }, { key: "method", label: "Method" }, { key: "account", label: "Account" }, { key: "status", label: "Status" }]} />
          </section>
          <section>
            <h3 className="mb-2 text-sm font-semibold text-gray-900">Settlements covering it</h3>
            <MiniTable rows={c.settlements} empty="Not in any settlement yet" columns={[{ key: "date", label: "Date", format: "date" }, { key: "direction", label: "Who paid" }, { key: "amount", label: "Settlement", format: "money" }, { key: "forThisCase", label: "For this case", format: "money" }, { key: "mode", label: "Mode" }]} />
          </section>
          <section>
            <h3 className="mb-2 text-sm font-semibold text-gray-900">History</h3>
            <LogList items={c.log} />
          </section>
        </div>
      )}
    </Modal>
  );
}

// Cases: open now, or created in the period; a row opens the case drawer.
export function CasesTable({ filters, clinic, setFilters, params, compact }) {
  const scope = (params?.get("scope") === "period" ? "period" : "open");
  const q = params?.get("q") || "";
  const city = clinic || params?.get("clinic") || "";
  const [open, setOpen] = useState(null);
  return (
    <>
      <OwnerTable id={compact ? "collab-city-cases" : "collab-cases"} title="Cases" description={scope === "open" ? "Every case open now" : "Cases created in the period"} path="/api/owner/collab/cases"
        filters={filters} extra={{ clinic: city, scope, q }} columns={CASE_COLUMNS} download={{ dataset: "collab.cases", extra: { clinic: city, scope } }} summary={(d) => `${formatCount(d.total)} cases`}
        onRow={(r) => setOpen(r.id)}
        controls={<>
          <OwnerTabs label="Cases" tabs={[{ value: "open", label: "Open now" }, { value: "period", label: "Created in period" }]} value={scope} onChange={(s) => setFilters({ scope: s })} />
          <FilterSearch value={q} onChange={(v) => setFilters({ q: v })} placeholder="Patient name or phone" />
          {!clinic && <FilterSelect label="City" allLabel="All cities" value={city} options={CITY_OPTIONS} onChange={(c) => setFilters({ clinic: c })} />}
        </>} />
      {open && <CaseDrawer id={open} onClose={() => setOpen(null)} />}
    </>
  );
}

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

export function SettlementsTable({ filters, clinic, setFilters, params }) {
  const city = clinic || params?.get("clinic") || "";
  const [open, setOpen] = useState(null);
  return (
    <>
      <OwnerTable id={clinic ? "collab-city-settlements" : "collab-settlements"} title="Settlements" description="Dated in the period" path="/api/owner/collab/settlements" filters={filters} extra={{ clinic: city }}
        columns={SETTLEMENT_COLUMNS} download={{ dataset: "collab.settlements", extra: { clinic: city } }} onRow={setOpen}
        summary={(d) => `${formatCount(d.total)} settlements · ${formatMoney(d.totals.theyPaid)} received · ${formatMoney(d.totals.wePaid)} paid`}
        controls={!clinic && <FilterSelect label="City" allLabel="All cities" value={city} options={CITY_OPTIONS} onChange={(c) => setFilters({ clinic: c })} />} />
      {open && (
        <Modal title={`${open.direction}: ${formatMoney(open.amount)}`} description={`${open.clinic} · ${formatDate(open.date)}`} onClose={() => setOpen(null)} size="lg">
          <Facts items={[["Mode", open.mode], ["Reference", open.reference], ["Remarks", open.remarks], ["Entered by", open.by], ["City", <Link key="c" href={clinicHref(open.clinic)} className={linkClass}>{open.clinic}</Link>]]} />
          <h3 className="mb-2 mt-5 text-sm font-semibold text-gray-900">Cases covered</h3>
          <MiniTable rows={open.covered} empty="No cases listed" keyOf={(r) => r.caseId} columns={[{ key: "patient", label: "Patient", render: (r) => (r.patientId ? <Link href={`/owner/clinic/patients/${r.patientId}`} className={linkClass}>{r.patient || "Patient"}</Link> : r.patient || "—") }, { key: "procedure", label: "Procedure" }, { key: "amount", label: "Amount", format: "money" }]} />
          <h3 className="mb-2 mt-5 text-sm font-semibold text-gray-900">Finance entries it made</h3>
          {open.transactions.length ? <ul className="flex flex-wrap gap-3 text-[13px]">{open.transactions.map((t, i) => <li key={t}><Link href={txnHref(t)} className={linkClass}>Entry {i + 1}</Link></li>)}</ul> : <p className="text-[13px] text-gray-500">None</p>}
        </Modal>
      )}
    </>
  );
}
