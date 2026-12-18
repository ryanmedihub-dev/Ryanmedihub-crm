"use client";

import KpiCard, { KpiGrid } from "@/components/owner/KpiCard";
import OwnerPage from "@/components/owner/OwnerPage";
import OwnerTable from "@/components/owner/OwnerTable";
import { FilterSearch, FilterSelect } from "@/components/owner/TableFilters";
import useOwnerData from "@/components/owner/useOwnerData";
import { Ref, accountHref, txnHref } from "@/components/owner/finance/financeUi";
import { Badge } from "@/components/ui";
import { formatCount, formatDate } from "@/lib/owner/format";

function Suspense({ filters, setFilters, params }) {
  const own = { status: params.get("status") || "", q: params.get("q") || "" };
  const extra = { ...own, status: own.status || "open" };
  const s = useOwnerData("/api/owner/finance/suspense", filters, { ...extra, pageSize: 1 });
  const d = s.data;
  return (
    <>
      <KpiGrid className="mb-4">
        <KpiCard label="Open" info="Suspense entries not matched to what they were for yet." format="money" value={d?.open.all.amount} loading={!d} note={d ? `${formatCount(d.open.all.count)} entries` : undefined} />
        <KpiCard label="Open money in" format="money" value={d?.open.in.amount} loading={!d} note={d ? `${formatCount(d.open.in.count)} entries` : undefined} />
        <KpiCard label="Open money out" format="money" value={d?.open.out.amount} loading={!d} note={d ? `${formatCount(d.open.out.count)} entries` : undefined} />
        <KpiCard label="Resolved" format="money" value={d?.resolved.amount} loading={!d} note={d ? `${formatCount(d.resolved.count)} entries` : undefined} />
      </KpiGrid>
      <OwnerTable id="finance-suspense" title="Suspense entries" description="Open first, newest first" path="/api/owner/finance/suspense" filters={filters} extra={extra} download={{ dataset: "finance.suspense" }}
        summary={(x) => `${formatCount(x.total)} entries`} emptyTitle="No suspense entries"
        controls={<><FilterSearch value={own.q} onChange={(q) => setFilters({ q })} placeholder="Reference, remark or account" /><FilterSelect label="Status" allLabel="Open" value={own.status} options={[{ value: "resolved", label: "Resolved" }, { value: "all", label: "All" }]} onChange={(status) => setFilters({ status })} /></>}
        columns={[
          { key: "date", label: "Date", format: "date" }, { key: "account", label: "Account", render: (r) => <Ref href={accountHref(r.account)}>{r.account}</Ref> }, { key: "direction", label: "In / out" },
          { key: "amount", label: "Amount", format: "money" }, { key: "branch", label: "Branch" }, { key: "reference", label: "Reference" }, { key: "remarks", label: "Remarks", hidden: true },
          { key: "resolved", label: "Status", render: (r) => (r.resolved ? <Badge tone="green">Resolved</Badge> : <Badge tone="amber">Open</Badge>) },
          { key: "resolvedBy", label: "Resolved", render: (r) => (r.resolved ? <>{formatDate(r.resolvedAt)}{r.resolvedBy ? ` by ${r.resolvedBy}` : ""}{r.resolvedTransactionId && <> · <Ref href={txnHref(r.resolvedTransactionId)}>entry</Ref></>}</> : "") },
          { key: "by", label: "Entered by", hidden: true },
        ]} />
      <p className="mt-2 text-[13px] text-gray-500">The download lists open entries only.</p>
    </>
  );
}

export default function SuspensePage() {
  return <OwnerPage title="Suspense" description="Money in or out of an account not yet matched to what it was for." filterBar={{ period: false, compare: false }}>{(args) => <Suspense {...args} />}</OwnerPage>;
}
