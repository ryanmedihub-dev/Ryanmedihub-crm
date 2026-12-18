"use client";

import Link from "next/link";
import KpiCard, { KpiGrid } from "@/components/owner/KpiCard";
import OwnerPage from "@/components/owner/OwnerPage";
import useOwnerData, { ownerUrl } from "@/components/owner/useOwnerData";
import { LoanBadge, accountHref, rupees } from "@/components/owner/finance/financeUi";
import { MiniTable, linkClass } from "@/components/owner/sales/salesUi";
import { Badge, ErrorState, Panel, Skeleton } from "@/components/ui";
import { formatDate, formatMoney } from "@/lib/owner/format";

function Accounts({ filters }) {
  const { data: d, error, isLoading, refresh } = useOwnerData("/api/owner/finance/accounts", filters);
  if (error) return <ErrorState description={error.message} onRetry={refresh} />;
  if (isLoading || !d) return <Skeleton className="h-96" />;
  const columns = [
    { key: "account", label: "Account", render: (r) => <><Link href={ownerUrl(accountHref(r.account), filters)} className={linkClass}>{r.account}</Link>{r.type === "loan" && <span className="ml-1.5"><LoanBadge /></span>}{r.misrouted && <span className="ml-1.5"><Badge tone="red">Has the other books&apos; entries</Badge></span>}</> },
    { key: "balance", label: "Balance now", format: "money", render: (r) => <span className={r.balance < 0 ? "text-rose-700" : ""}>{formatMoney(r.balance)}</span> },
    { key: "opening", label: "Opening", format: "money" }, { key: "moneyIn", label: "In (period)", format: "money" }, { key: "moneyOut", label: "Out (period)", format: "money" },
    { key: "closingAtTo", label: "Closing (period)", format: "money" }, { key: "entries", label: "Entries", format: "count" },
    { key: "lastClosed", label: "Closed up to", render: (r) => (r.lastClosed ? formatDate(r.lastClosed) : "Never") },
  ];
  const cash = d.rows.filter((r) => r.type === "cash"), loans = d.rows.filter((r) => r.type === "loan");
  return (
    <>
      <KpiGrid className="mb-4 lg:grid-cols-3">
        <KpiCard label="Cash & bank now" info="All cash and bank accounts right now, without Bajaj / Fibe." format="money" value={d.cashTotal} />
        {loans.length > 0 && <KpiCard label="With finance companies now" info="Bajaj / Fibe loan accounts: money held by the finance company for us. Not cash in hand." format="money" value={d.loanTotal} href="/owner/finance/loans" />}
        {d.interCompany && <KpiCard label={d.interCompany.label} format="money" value={d.interCompany.amount} href="/owner/finance/books" />}
      </KpiGrid>
      <Panel flush title="Cash and bank" description="Balance now; opening, in, out and closing for the period" className="mb-4"><MiniTable keyOf={(r) => r.account} rows={cash} columns={columns} empty="No accounts" /></Panel>
      {loans.length > 0 && <Panel flush title="Loan accounts, with the finance company" description={`${rupees(d.loanTotal)} now`}><MiniTable keyOf={(r) => r.account} rows={loans} columns={columns} /></Panel>}
    </>
  );
}

export default function AccountsPage() {
  return <OwnerPage title="Accounts" description="Every account's balance and its ledger.">{(args) => <Accounts {...args} />}</OwnerPage>;
}
