"use client";

import OwnerPage from "@/components/owner/OwnerPage";
import useOwnerData from "@/components/owner/useOwnerData";
import { Ref, rupees, txnHref } from "@/components/owner/finance/financeUi";
import { MiniTable } from "@/components/owner/sales/salesUi";
import { EmptyState, ErrorState, Panel, Skeleton } from "@/components/ui";
import { formatCount, formatMoney, formatPercent } from "@/lib/owner/format";

const ROWS = [["Income (books)", "income"], ["Expenses (books)", "expenses"], ["Profit (books)", "profit"], ["Margin", "margin", "percent"], ["Money earned", "revenue"], ["Cash collected", "cashCollected"], ["Through Bajaj / Fibe", "throughFinance"],
  ["Cash profit", (d) => d.cash.cashProfit], ["Cash & bank now", "cashBank"], ["Owed to us", "receivablesPending"], ["We owe", "payablesPending"]];

function Books({ filters }) {
  const { data: c, error, isLoading, refresh } = useOwnerData("/api/owner/finance/books", filters);
  if (error) return <ErrorState description={error.message} onRetry={refresh} />;
  if (isLoading || !c) return <Skeleton className="h-96" />;
  if (c.note) return <Panel><EmptyState title={c.note} description="Use the books switcher at the top to pick Combined." className="py-8" /></Panel>;
  const v = (d, key) => (typeof key === "function" ? key(d) : d[key]);
  return (
    <div className="space-y-4">
      <Panel flush title="Side by side" description="La Dolce = Mumbai from 1 Dec 2026">
        <MiniTable keyOf={(r) => r.label} rows={ROWS.map(([label, key, f]) => ({ label, ryan: v(c.RYAN, key), ladolce: v(c.LADOLCE, key), f }))} columns={[
          { key: "label", label: "" }, { key: "ryan", label: "Ryan Medihub", format: "money", render: (r) => (r.f === "percent" ? formatPercent(r.ryan) : formatMoney(r.ryan)) },
          { key: "ladolce", label: "La Dolce", format: "money", render: (r) => (r.f === "percent" ? formatPercent(r.ladolce) : formatMoney(r.ladolce)) },
        ]} />
      </Panel>
      <Panel flush title="P&L expense by head" description="Payments not tied to a bill + bills raised, per books">
        <MiniTable keyOf={(r) => r.key} rows={c.heads} empty="No expenses in the period" columns={[{ key: "key", label: "Head" }, { key: "ryan", label: "Ryan Medihub", format: "money" }, { key: "ladolce", label: "La Dolce", format: "money" }]} />
      </Panel>
      <Panel flush title="Inter-company due" description={`${formatMoney(c.interCompanyDue.amount)} of Mumbai money sits on Ryan's Bajaj / Fibe accounts (${formatCount(c.interCompanyDue.count)} entries): Ryan owes it to La Dolce. Latest 50 below.`}>
        <MiniTable rows={c.interCompanyRows} empty="No inter-company entries" columns={[
          { key: "date", label: "Date", format: "date" }, { key: "party", label: "Patient / payee", render: (r) => <Ref href={txnHref(r.id)}>{r.party || "Entry"}</Ref> }, { key: "category", label: "Category" },
          { key: "account", label: "Account" }, { key: "branch", label: "Branch" }, { key: "amount", label: "Amount", format: "money", render: (r) => `${r.costType === "Revenue" ? "" : "−"}${rupees(r.amount)}` },
        ]} />
      </Panel>
    </div>
  );
}

export default function BooksPage() {
  return <OwnerPage title="Ryan vs La Dolce" description="The two books side by side, and what one owes the other." filterBar={{ branch: false, compare: false }}>{(args) => <Books {...args} />}</OwnerPage>;
}
