"use client";

import { use } from "react";
import Link from "next/link";
import { useRegisterRecord } from "@/components/owner/OwnerNav";
import KpiCard, { KpiGrid } from "@/components/owner/KpiCard";
import OwnerFilterBar from "@/components/owner/OwnerFilterBar";
import OwnerTable from "@/components/owner/OwnerTable";
import { FilterSelect } from "@/components/owner/TableFilters";
import TrendChart from "@/components/owner/TrendChart";
import Updated from "@/components/owner/Updated";
import useOwnerData, { ownerUrl } from "@/components/owner/useOwnerData";
import useOwnerFilters from "@/components/owner/useOwnerFilters";
import { AdminLink, BackLink, LoanBadge, patientHref, txnHref } from "@/components/owner/finance/financeUi";
import { linkClass } from "@/components/owner/sales/salesUi";
import { EmptyState, ErrorState, Page, Panel, Skeleton } from "@/components/ui";
import { METHOD_LABELS } from "@/constants/paymentMethods";
import { describeLedgerRow, ledgerType } from "@/lib/owner/financeText";
import { formatCount, formatDate, formatMoney } from "@/lib/owner/format";

const CATEGORIES = [{ value: "TRANSPLANT", label: "Transplant" }, { value: "SERVICE", label: "PRP / GFC & services" }, { value: "MEDICINE", label: "Medicine" }, { value: "EXPENSE", label: "Expense" }];
const COLUMNS = [
  { key: "date", label: "Date", format: "date" },
  { key: "type", label: "Type", render: (r) => ledgerType(r) },
  { key: "party", label: "Party", render: (r) => (r.patient ? <Link href={patientHref(r.patient)} onClick={(e) => e.stopPropagation()} className={linkClass}>{r.patientName || "Patient"}</Link> : r.isContra ? (r.toAccount === r.account ? r.fromAccount : r.toAccount) : r.patientName || "") },
  { key: "description", label: "Description", render: (r) => describeLedgerRow(r) },
  { key: "reference", label: "Ref", hidden: true, render: (r) => r.reference || r.paymentId || "" },
  { key: "method", label: "Method", hidden: true, render: (r) => (r.method || "").replace(/_/g, " ") },
  { key: "branch", label: "Branch", hidden: true },
  { key: "in", label: "In", format: "money", render: (r) => (r.signedAmount > 0 ? formatMoney(r.signedAmount) : "") },
  { key: "out", label: "Out", format: "money", render: (r) => (r.signedAmount < 0 ? formatMoney(-r.signedAmount) : "") },
  { key: "runningBalance", label: "Balance", format: "money" },
];
const METHODS = Object.entries(METHOD_LABELS).map(([value, label]) => ({ value, label }));

function Ledger({ filters, setFilters, params, account }) {
  const own = { category: params.get("category") || "", method: params.get("method") || "" };
  const extra = { account, ...own };
  const head = useOwnerData("/api/owner/finance/ledger", filters, { ...extra, pageSize: 1 });
  const series = useOwnerData("/api/owner/finance/ledger/series", filters, { account });
  useRegisterRecord({ type: "account", id: account, label: account });
  if (head.error) return head.error.status === 404 ? <EmptyState title="Account not found in these books" /> : <ErrorState description={head.error.message} onRetry={head.refresh} />;
  const h = head.data;
  return (
    <>
      <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2"><h1 className="text-xl font-semibold tracking-tight text-gray-900">{account}</h1>{h?.loan && <LoanBadge />}</div>
          <p className="mt-1 text-sm text-gray-600">{h ? (h.lastClosed ? `Closed up to ${formatDate(h.lastClosed)}` : "Never closed") : ""}</p>
        </div>
        <div className="flex flex-col items-end gap-2"><Updated meta={head.meta} onRefresh={head.refresh} busy={head.refreshing} /><AdminLink href="/admin/close-book">Close book in admin</AdminLink></div>
      </header>
      <OwnerFilterBar filters={filters} setFilters={setFilters} compare={false} />
      <KpiGrid className="mb-4">
        <KpiCard label="Opening" info="Balance at the start of the period (the opening entered, carried forward)." format="money" value={h?.openingBalance} loading={!h} />
        <KpiCard label="Money in" format="money" value={h?.totalIn} loading={!h} />
        <KpiCard label="Money out" format="money" goodWhen="down" value={h?.totalOut} loading={!h} />
        <KpiCard label="Closing" info="Opening + in − out." format="money" value={h?.closingBalance} loading={!h} />
      </KpiGrid>
      <Panel title="Balance at the end of each day" className="mb-4">
        {series.isLoading || !series.data ? <Skeleton className="h-56" /> : <TrendChart data={series.data.rows.map((r) => ({ bucket: r.key, balance: r.balance }))} group="day" label="Balance" height={220} series={[{ key: "balance", label: "Balance", type: "line" }]} />}
      </Panel>
      <OwnerTable id="finance-ledger" title="Ledger" description={h ? `${formatCount(h.movementCount)} entries: ${formatCount(h.transactionCount)} transactions, ${formatCount(h.contraCount)} transfers${h.suspenseCount ? `, ${formatCount(h.suspenseCount)} suspense` : ""}${h.borrowingCount ? `, ${formatCount(h.borrowingCount)} borrowings` : ""}${h.advanceCount ? `, ${formatCount(h.advanceCount)} advances` : ""}` : undefined}
        path="/api/owner/finance/ledger" filters={filters} extra={extra} columns={COLUMNS} pageSize={50}
        rowHref={(r) => (r.sourceKind === "TRANSACTION" ? txnHref(r._id) : null)} download={{ dataset: "finance.accountLedger", extra }}
        emptyTitle="No entries in this period"
        controls={<>
          <FilterSelect label="Category" value={own.category} options={CATEGORIES} onChange={(category) => setFilters({ category })} />
          <FilterSelect label="Method" value={own.method} options={METHODS} onChange={(method) => setFilters({ method })} />
        </>} />
      {(own.category || own.method) && <p className="mt-2 text-[13px] text-gray-500">With a category or method picked, transfers between accounts are left out, as in the admin close book.</p>}
    </>
  );
}

export default function AccountPage({ params }) {
  const account = decodeURIComponent(use(params).account);
  const [filters, setFilters, { ready, params: q }] = useOwnerFilters("thisMonth");
  return (
    <Page>
      <BackLink href={ownerUrl("/owner/finance/accounts", filters)}>Accounts</BackLink>
      {ready ? <Ledger filters={filters} setFilters={setFilters} params={q} account={account} /> : <Skeleton className="h-96" />}
    </Page>
  );
}
