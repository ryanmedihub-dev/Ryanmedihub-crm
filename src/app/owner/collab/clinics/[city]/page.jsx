"use client";

import Link from "next/link";
import { use } from "react";
import { Sparkles } from "lucide-react";
import KpiCard, { KpiGrid } from "@/components/owner/KpiCard";
import OwnerFilterBar from "@/components/owner/OwnerFilterBar";
import OwnerTable from "@/components/owner/OwnerTable";
import OwnerTabs from "@/components/owner/OwnerTabs";
import { useOpenAssistant, useRegisterRecord } from "@/components/owner/OwnerNav";
import TrendChart from "@/components/owner/TrendChart";
import Updated from "@/components/owner/Updated";
import RecordAlerts from "@/components/owner/alerts/RecordAlerts";
import useOwnerData, { ownerUrl } from "@/components/owner/useOwnerData";
import useOwnerFilters from "@/components/owner/useOwnerFilters";
import { CasesTable, NetCell, NET_INFO, RESTART_NOTE, SettlementsTable, netText } from "@/components/owner/collab/collabUi";
import { BackLink, payableHref, receivableHref, txnHref } from "@/components/owner/finance/financeUi";
import { MiniTable, linkClass } from "@/components/owner/sales/salesUi";
import { EmptyState, ErrorState, Page, Panel, Skeleton, buttonClass } from "@/components/ui";
import { COLLAB_BRANCHES } from "@/lib/branches";
import { formatCount, formatDate, formatMoney } from "@/lib/owner/format";

const TABS = [{ value: "", label: "Overview" }, { value: "patients", label: "Patients" }, { value: "cases", label: "Cases" }, { value: "settlements", label: "Settlements" }, { value: "statement", label: "Balance statement" }];
const PATIENT_COLUMNS = [
  { key: "visitDate", label: "Visit", format: "date" }, { key: "name", label: "Patient", render: (r) => <span className="font-medium text-gray-900">{r.name}</span> },
  { key: "statusLabel", label: "Status" }, { key: "agent", label: "Agent" }, { key: "counsellor", label: "Counsellor", hidden: true },
  { key: "package", label: "Package", format: "money" }, { key: "received", label: "Received", format: "money" }, { key: "pending", label: "Pending", format: "money" }, { key: "phone", label: "Phone", hidden: true },
];

function Overview({ c, onStatement }) {
  return (
    <div className="grid items-start gap-4 lg:grid-cols-3">
      <div className="min-w-0 space-y-4 lg:col-span-2">
        <Panel title="Money earned" description="In the period, at this city"><TrendChart data={c.trend} group={c.group} height={240} series={[{ key: "revenue", label: "Money earned" }]} /></Panel>
      </div>
      <aside className="space-y-4">
        <Panel title="With the clinic now">
          <dl className="space-y-2 text-[13px]">
            {[["They owe us", formatMoney(c.theyOwe)], ["We owe them", formatMoney(c.weOwe)], ["Balance", <NetCell key="n" n={c.net} />], ["Cases (all time)", formatCount(c.cases)], ["Raised to them, all time", formatMoney(c.raisedWeOwe)], ["Raised from them, all time", formatMoney(c.raisedTheyOwe)],
              ["Last settlement", c.lastSettlement ? `${formatDate(c.lastSettlement.date)} · ${c.lastSettlement.direction} ${formatMoney(c.lastSettlement.amount)}` : "None yet"]].map(([l, v]) => (
              <div key={l} className="flex justify-between gap-3"><dt className="text-gray-500">{l}</dt><dd className="text-right tabular-nums text-gray-900">{v}</dd></div>
            ))}
          </dl>
          <button type="button" onClick={onStatement} className={`mt-3 ${linkClass}`}>Balance statement →</button>
        </Panel>
      </aside>
    </div>
  );
}

function Statement({ city }) {
  const { data, error, isLoading, refresh } = useOwnerData("/api/owner/collab/statement", {}, { clinic: city });
  if (error) return <ErrorState description={error.message} onRetry={refresh} />;
  if (isLoading || !data) return <Skeleton className="h-96" />;
  const doc = (r) => <Link href={r.docType === "receivable" ? receivableHref(r.docId) : payableHref(r.docId)} className={linkClass}>{r.what}</Link>;
  return (
    <Panel flush title="Balance statement" description={`Every amount raised with ${city} and every payment against it, oldest first. + they owe us, − we owe them. Closing: ${netText(data.balance)}.`}>
      <MiniTable keyOf={(r) => `${r.docId}-${r.transactionId || r.what}`} rows={data.rows} empty="Nothing raised with this clinic yet" columns={[
        { key: "date", label: "Date", format: "date" },
        { key: "what", label: "What", render: doc },
        { key: "patient", label: "Case", render: (r) => (r.patientId ? <Link href={`/owner/clinic/patients/${r.patientId}`} className={linkClass}>{r.patient || "Patient"}</Link> : r.patient || "—") },
        { key: "procedure", label: "Procedure" },
        { key: "transactionId", label: "Entry", render: (r) => (r.transactionId ? <Link href={txnHref(r.transactionId)} className={linkClass}>Open</Link> : "") },
        { key: "amount", label: "Amount", render: (r) => <NetCell n={r.amount} /> },
        { key: "balance", label: "Balance", render: (r) => <span className="font-medium"><NetCell n={r.balance} /></span> },
      ]} />
    </Panel>
  );
}

export default function ClinicPage({ params }) {
  const { city: raw } = use(params);
  const city = decodeURIComponent(raw);
  const [filters, setFilters, { ready, params: q }] = useOwnerFilters("thisMonth");
  const known = COLLAB_BRANCHES.includes(city);
  const { data: c, meta, error, isLoading, refreshing, refresh } = useOwnerData(ready && known ? "/api/owner/collab/clinic" : null, filters, { clinic: city });
  const openAssistant = useOpenAssistant();
  useRegisterRecord(known && { type: "collabClinic", id: city, label: city });
  const tab = TABS.some((t) => t.value === q.get("tab")) ? q.get("tab") : "";
  const back = <BackLink href={ownerUrl("/owner/collab/clinics", filters)}>Collab clinics</BackLink>;
  if (!known) return <Page>{back}<EmptyState title="Not a collab city" /></Page>;
  if (error) return <Page>{back}<ErrorState description={error.message} onRetry={refresh} /></Page>;
  const prev = c?.previous || {};
  return (
    <Page>
      {back}
      <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div><h1 className="text-xl font-semibold tracking-tight text-gray-900">{city}</h1><p className="mt-1 text-sm text-gray-600">Collab clinic</p></div>
        <div className="flex items-center gap-3">
          <button type="button" onClick={openAssistant} className={buttonClass("secondary", "sm")}><Sparkles className="h-4 w-4" aria-hidden />Ask AI</button>
          <Updated meta={meta} onRefresh={refresh} busy={refreshing} />
        </div>
      </header>
      <OwnerFilterBar filters={filters} setFilters={setFilters} compare={false} branch={false} />
      <p className="mb-4 text-[13px] text-gray-500">{RESTART_NOTE}</p>
      <RecordAlerts id={city} />
      <KpiGrid className="mb-4 xl:grid-cols-6">
        <KpiCard label="Patients" value={c?.appointments} previous={prev.appointments} loading={isLoading} note={c ? `${c.consulted} came` : undefined} />
        <KpiCard label="Converted" value={c?.converted} previous={prev.converted} loading={isLoading} />
        <KpiCard label="Money earned" format="money" value={c?.revenue} previous={prev.revenue} loading={isLoading} />
        <KpiCard label="Open cases" value={c?.openCases} loading={isLoading} />
        <KpiCard label="Balance with clinic" info={NET_INFO} format="money" value={c ? Math.abs(c.net) : undefined} loading={isLoading} note={c ? <span className={c.net > 0 ? "text-emerald-700" : c.net < 0 ? "text-rose-700" : undefined}>{netText(c.net)}</span> : undefined} />
        <KpiCard label="Settled in period" format="money" value={c ? c.settlements.theyPaid + c.settlements.wePaid : undefined} loading={isLoading} note={c ? `${formatMoney(c.settlements.theyPaid)} in · ${formatMoney(c.settlements.wePaid)} out` : undefined} />
      </KpiGrid>
      <OwnerTabs label="Section" tabs={TABS} value={tab} onChange={(t) => setFilters({ tab: t })} className="mb-4 max-w-full overflow-x-auto" />
      {tab === "" && (c ? <Overview c={c} onStatement={() => setFilters({ tab: "statement" })} /> : <Skeleton className="h-64" />)}
      {tab === "patients" && (
        <OwnerTable id="collab-city-patients" title="Patients" description="Visit date in the period, at this city" path="/api/owner/patients/list" filters={{ ...filters, branch: city }} extra={{ dateField: "visitDate" }}
          columns={PATIENT_COLUMNS} rowHref={(r) => `/owner/clinic/patients/${r.id}`} summary={(d) => `${formatCount(d.total)} patients`} />
      )}
      {tab === "cases" && <CasesTable filters={filters} clinic={city} setFilters={setFilters} params={q} />}
      {tab === "settlements" && <SettlementsTable filters={filters} clinic={city} />}
      {tab === "statement" && <Statement city={city} />}
    </Page>
  );
}
