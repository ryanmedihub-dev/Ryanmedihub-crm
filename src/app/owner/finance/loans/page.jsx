"use client";

import Link from "next/link";
import { useState } from "react";
import KpiCard, { KpiGrid } from "@/components/owner/KpiCard";
import OwnerPage from "@/components/owner/OwnerPage";
import OwnerTable from "@/components/owner/OwnerTable";
import OwnerTabs from "@/components/owner/OwnerTabs";
import { FilterSearch, FilterSelect } from "@/components/owner/TableFilters";
import useOwnerData, { ownerUrl } from "@/components/owner/useOwnerData";
import { DocStatus, Ref, accountHref, payableHref, rupees } from "@/components/owner/finance/financeUi";
import { Facts } from "@/components/owner/marketing/marketingUi";
import { MiniTable, linkClass } from "@/components/owner/sales/salesUi";
import { EmptyState, ErrorState, Modal, Panel, Skeleton } from "@/components/ui";
import { formatCount, formatDate, formatMoney } from "@/lib/owner/format";

const TABS = [{ value: "", label: "Bajaj / Fibe" }, { value: "advances", label: "Advances given" }, { value: "borrowings", label: "Borrowings" }];

function FinanceCompanies({ filters }) {
  const s = useOwnerData("/api/owner/finance/loans", filters);
  if (s.error) return <ErrorState description={s.error.message} onRetry={s.refresh} />;
  if (!s.data) return <Skeleton className="h-64" />;
  const d = s.data;
  if (d.note) return <Panel><EmptyState title={d.note} description={d.interCompany ? `${d.interCompany.label}: ${formatMoney(d.interCompany.amount)}` : undefined} className="py-6" /></Panel>;
  return (
    <>
      <KpiGrid className="mb-4">
        {d.rows.map((r) => <KpiCard key={r.account} label={`${r.account}: with the company now`} info="Money the finance company holds for us (drawn − repaid, all time)." format="money" value={r.balanceNow} href={ownerUrl(accountHref(r.account), filters)} />)}
        {d.interCompany && <KpiCard label={d.interCompany.label} format="money" value={d.interCompany.amount} href="/owner/finance/books" />}
      </KpiGrid>
      <Panel flush title="In the period" description="Drawn: patient money that came in through the finance company. Repaid: what the company paid out to our bank.">
        <MiniTable keyOf={(r) => r.account} rows={d.rows} columns={[
          { key: "account", label: "Account", render: (r) => <Link href={ownerUrl(accountHref(r.account), filters)} className={linkClass}>{r.account}</Link> },
          { key: "opening", label: "Opening", format: "money" }, { key: "drawn", label: "Drawn", format: "money" }, { key: "repaid", label: "Repaid", format: "money" },
          { key: "closing", label: "Closing", format: "money" }, { key: "entries", label: "Entries", format: "count" },
        ]} />
      </Panel>
    </>
  );
}

function Advances({ filters, own, setFilters }) {
  const [open, setOpen] = useState(null);
  return (
    <>
      <OwnerTable id="finance-advances" title="Advances given" description="Staff, vendors and others; still open = amount − settled against payables − recovered" path="/api/owner/finance/advances" filters={filters} extra={{ status: own.status, q: own.q }}
        onRow={setOpen} download={{ dataset: "finance.advances" }} summary={(d) => `${formatCount(d.total)} advances · ${rupees(d.totals.remaining)} still open`}
        totals={(d) => ({ amount: d.totals.amount, remaining: d.totals.remaining })}
        controls={<><FilterSearch value={own.q} onChange={(q) => setFilters({ q })} placeholder="Name, reference or remark" /><FilterSelect label="Status" allLabel="Still open" value={own.status} options={[{ value: "all", label: "All" }]} onChange={(status) => setFilters({ status })} /></>}
        columns={[{ key: "date", label: "Date", format: "date" }, { key: "party", label: "Given to" }, { key: "branch", label: "Branch" }, { key: "account", label: "From account" }, { key: "amount", label: "Amount", format: "money" },
          { key: "settled", label: "Settled", format: "money" }, { key: "recovered", label: "Recovered", format: "money" }, { key: "remaining", label: "Still open", format: "money" }, { key: "remarks", label: "Remarks", hidden: true }]} />
      {open && (
        <Modal title={`Advance to ${open.party}`} description={`${formatDate(open.date)} · ${open.branch}`} onClose={() => setOpen(null)}>
          <Facts items={[["Amount", formatMoney(open.amount)], ["From account", <Ref key="a" href={accountHref(open.account)}>{open.account}</Ref>], ["Settled against payables", formatMoney(open.settled)], ["Recovered in cash", formatMoney(open.recovered)], ["Still open", formatMoney(open.remaining)], ["Reference", open.reference], ["Remarks", open.remarks]]} />
          <h3 className="mb-2 mt-5 text-sm font-medium text-gray-900">Settled against</h3>
          <MiniTable rows={open.settlements} empty="Not settled against any payable" keyOf={(r) => `${r.payableId}-${r.at}`} columns={[{ key: "at", label: "Date", format: "date" }, { key: "payableId", label: "Payable", render: (r) => <Ref href={payableHref(r.payableId)}>Open</Ref> }, { key: "amount", label: "Amount", format: "money" }, { key: "note", label: "Note" }]} />
        </Modal>
      )}
    </>
  );
}

function Borrowings({ filters, own, setFilters }) {
  const [open, setOpen] = useState(null);
  return (
    <>
      <OwnerTable id="finance-borrowings" title="Borrowings" description="Money we borrowed and still have to repay" path="/api/owner/finance/borrowings" filters={filters} extra={{ status: own.status, q: own.q }}
        onRow={setOpen} download={{ dataset: "finance.borrowings" }} summary={(d) => `${formatCount(d.total)} borrowings · ${rupees(d.totals.pending)} to repay`}
        totals={(d) => ({ raised: d.totals.raised, paid: d.totals.done, pending: d.totals.pending })}
        controls={<><FilterSearch value={own.q} onChange={(q) => setFilters({ q })} placeholder="Lender or remark" /><FilterSelect label="Status" allLabel="To repay" value={own.status} options={[{ value: "done", label: "Repaid" }, { value: "all", label: "All" }]} onChange={(status) => setFilters({ status })} /></>}
        columns={[{ key: "createdAt", label: "Raised", format: "date" }, { key: "payee", label: "Lender" }, { key: "subType", label: "Kind" }, { key: "branch", label: "Branch" }, { key: "raised", label: "Amount", format: "money" },
          { key: "paid", label: "Repaid", format: "money" }, { key: "pending", label: "To repay", format: "money" }, { key: "status", label: "Status", render: (r) => <DocStatus status={r.status} /> }]} />
      {open && (
        <Modal title={`Borrowed from ${open.payee}`} description={`${formatDate(open.createdAt)} · ${open.branch}`} onClose={() => setOpen(null)}>
          <Facts items={[["Amount", formatMoney(open.raised)], ["Repaid", formatMoney(open.paid)], ["To repay", formatMoney(open.pending)], ["Kind", open.subType], ["Payable", <Ref key="p" href={payableHref(open.id)}>Open</Ref>]]} />
          <h3 className="mb-2 mt-5 text-sm font-medium text-gray-900">Entries</h3>
          <MiniTable rows={open.entries} empty="No entries" columns={[{ key: "date", label: "Date", format: "date" }, { key: "direction", label: "What", render: (r) => `${r.direction === "IN" ? "Borrowed" : "Repaid"}${r.cancelled ? " (cancelled)" : ""}` }, { key: "account", label: "Account" }, { key: "amount", label: "Amount", format: "money" }, { key: "reference", label: "Reference" }]} />
        </Modal>
      )}
    </>
  );
}

function Loans({ filters, setFilters, params }) {
  const tab = params.get("tab") || "";
  const own = { status: params.get("status") || "", q: params.get("q") || "" };
  return (
    <>
      <OwnerTabs label="Section" tabs={TABS} value={TABS.some((t) => t.value === tab) ? tab : ""} onChange={(t) => setFilters({ tab: t, status: "", q: "" })} className="mb-4" />
      {tab === "advances" ? <Advances filters={filters} own={own} setFilters={setFilters} /> : tab === "borrowings" ? <Borrowings filters={filters} own={own} setFilters={setFilters} /> : <FinanceCompanies filters={filters} />}
    </>
  );
}

export default function LoansPage() {
  return <OwnerPage title="Loans & advances" description="Finance companies (Bajaj, Fibe), advances we gave and money we borrowed.">{(args) => <Loans {...args} />}</OwnerPage>;
}
