"use client";

import Link from "next/link";
import BreakdownBars from "@/components/owner/BreakdownBars";
import KpiCard, { KpiGrid } from "@/components/owner/KpiCard";
import OwnerPage from "@/components/owner/OwnerPage";
import TrendChart from "@/components/owner/TrendChart";
import Updated from "@/components/owner/Updated";
import useOwnerData from "@/components/owner/useOwnerData";
import { payableHref, rupees } from "@/components/owner/finance/financeUi";
import { MiniTable, linkClass, moreClass } from "@/components/owner/sales/salesUi";
import { EmptyState, ErrorState, Panel, Skeleton } from "@/components/ui";
import { SINGLE_DAY_NOTE } from "@/lib/owner/definitions";
import { formatCount } from "@/lib/owner/format";

const ATTENTION_HREF = { overduePayables: "/owner/finance/payables?status=overdue", oldReceivables: "/owner/finance/receivables?ageing=90%2B", suspense: "/owner/finance/suspense", unclosed: "/owner/finance/close-book?tab=periods" };
const BRANCH_COLUMNS = [
  { key: "branch", label: "Branch", render: (r) => <Link href={`/owner/branches/${encodeURIComponent(r.branch)}`} className={linkClass}>{r.branch}</Link> },
  { key: "revenue", label: "Money in", format: "money" }, { key: "expense", label: "Money out", format: "money" },
  { key: "profit", label: "Difference", format: "money", render: (r) => <span className={r.profit < 0 ? "text-rose-700" : ""}>{rupees(r.profit)}</span> },
];

function Overview({ filters }) {
  // Two calls (Fixes 02, 5.7): the summary figures first, the charts and lists after.
  const top = useOwnerData("/api/owner/finance/overview", filters, { part: "critical" });
  const rest = useOwnerData("/api/owner/finance/overview", filters, { part: "secondary" });
  const { meta, refreshing } = top, error = top.error || rest.error, kLoading = top.isLoading;
  const d = rest.data, isLoading = rest.isLoading;
  const refresh = () => Promise.all([top.refresh(), rest.refresh()]);
  const k = top.data?.kpis, prev = filters.compare !== false ? k?.previous : undefined;
  return (
    <>
      <div className="mb-3 flex justify-end"><Updated meta={meta} onRefresh={refresh} busy={refreshing} /></div>
      {error && <ErrorState className="mb-4" description={error.message} onRetry={refresh} />}
      <KpiGrid className="mb-3">
        <KpiCard definitionId="income" format="money" value={k?.income} previous={prev?.income} loading={kLoading} href="/owner/finance/close-book?tab=pnl" />
        <KpiCard definitionId="expensesBooks" format="money" goodWhen="down" value={k?.expenses} previous={prev?.expenses} loading={kLoading} href="/owner/finance/close-book?tab=pnl" />
        <KpiCard definitionId="profit" format="money" value={k?.profit} previous={prev?.profit} loading={kLoading} note={filters.from === filters.to ? SINGLE_DAY_NOTE : undefined} href="/owner/finance/close-book?tab=pnl" />
        <KpiCard definitionId="margin" format="percent" value={k?.margin} previous={prev?.margin} loading={kLoading} />
      </KpiGrid>
      <h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-gray-500">Cash in hand view</h3>
      <div className="mb-4 grid grid-cols-3 gap-3 sm:gap-4">
        <KpiCard small definitionId="moneyIn" format="money" value={k?.cash.moneyIn} previous={prev?.cash.moneyIn} loading={kLoading} note={k?.throughFinance ? `+ ${rupees(k.throughFinance)} through Bajaj/Fibe` : undefined} />
        <KpiCard small definitionId="moneyOut" format="money" goodWhen="down" value={k?.cash.moneyOut} previous={prev?.cash.moneyOut} loading={kLoading} href="/owner/finance/expenses" />
        <KpiCard small definitionId="cashProfit" format="money" value={k?.cash.cashProfit} previous={prev?.cash.cashProfit} loading={kLoading} />
      </div>
      <KpiGrid className="mb-4 lg:grid-cols-3">
        <KpiCard label="Cash & bank now" info="Balance of all cash and bank accounts right now. Bajaj / Fibe loan accounts are not included." format="money" value={k?.cashBank} loading={kLoading} href="/owner/finance/accounts" />
        <KpiCard label="Owed to us" info="Receivables: amounts patients, collab clinics or others still owe us, now." format="money" value={k?.receivablesPending} loading={kLoading} href="/owner/finance/receivables" />
        <KpiCard label="We owe" info="Payables: salaries, rent, vendors and others we still have to pay, now." format="money" goodWhen="down" value={k?.payablesPending} loading={kLoading} href="/owner/finance/payables" />
      </KpiGrid>
      <div className="mb-4 grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Panel title={`Money in and out per ${d?.bucket || "day"}`} description="Bars: receipts and payments through the accounts. Line: the difference" actions={<Link href="/owner/finance/close-book?tab=cash" className={moreClass}>Cash flow</Link>}>
            {isLoading || !d ? <Skeleton className="h-64" /> : (
              <TrendChart data={d.trend.map((r) => ({ bucket: r.key, receipts: r.receipts, payments: r.payments, net: r.net }))} group={d.bucket} label="Money in and out"
                series={[{ key: "receipts", label: "Money in" }, { key: "payments", label: "Money out" }, { key: "net", label: "Difference", type: "line", color: "var(--color-gray-700)" }]} />
            )}
          </Panel>
        </div>
        <Panel title="Needs attention">
          {isLoading || !d ? <Skeleton className="h-48" /> : !d.attention.length ? <EmptyState title="Nothing needs attention" className="py-6" /> : (
            <ul className="-mx-2 space-y-1">
              {d.attention.map((i) => (
                <li key={i.key}>
                  <Link href={ATTENTION_HREF[i.key] || "/owner/finance"} className="flex items-baseline justify-between gap-3 rounded-lg px-2 py-2 text-[13px] hover:bg-gray-50">
                    <span className="text-gray-700">{i.label}<span className="block text-xs text-gray-500">{formatCount(i.count)}{i.accounts ? `: ${i.accounts.join(", ")}` : ""}</span></span>
                    {i.amount !== null && <span className="shrink-0 font-medium tabular-nums text-gray-900">{rupees(i.amount)}</span>}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel flush title="Branches by profit" description="Money in − money out per branch, settled entries (best, then worst)">
          {isLoading || !d ? <Skeleton className="m-5 h-40" /> : <MiniTable columns={BRANCH_COLUMNS} rows={[...d.branches.top, ...d.branches.bottom]} keyOf={(r) => r.branch} empty="No branch figures" />}
        </Panel>
        <Panel flush title="Payables due in the next 7 days" description={d ? `${formatCount(d.dueSoonCount)} payables` : undefined} actions={<Link href="/owner/finance/payables?sort=dueDate" className={moreClass}>All payables</Link>}>
          {isLoading || !d ? <Skeleton className="m-5 h-40" /> : (
            <MiniTable rows={d.dueSoon} empty="Nothing falls due" columns={[
              { key: "payee", label: "Owed to", render: (r) => <Link href={payableHref(r.id)} className={linkClass}>{r.payee || r.purpose}</Link> }, { key: "head", label: "For" },
              { key: "dueDate", label: "Due", format: "date" }, { key: "pending", label: "Pending", format: "money" },
            ]} />
          )}
        </Panel>
        <Panel title="Biggest expense heads" description={d ? `${rupees(d.headsTotal)} paid out in the period` : "Payments made in the period"} actions={<Link href="/owner/finance/expenses" className={moreClass}>Expenses</Link>} className="lg:col-span-2">
          {isLoading || !d ? <Skeleton className="h-40" /> : (
            <BreakdownBars rows={d.heads.map((r) => ({ key: r.key, label: r.label, value: r.amount, note: `${formatCount(r.count)} payments`, href: `/owner/finance/expenses?head=${encodeURIComponent(r.key)}` }))} total={d.headsTotal} top={6} />
          )}
        </Panel>
      </div>
    </>
  );
}

export default function FinancePage() {
  return (
    <OwnerPage title="Finance" description="Profit, cash, who owes us and whom we owe: the same figures as the books.">
      {(args) => <Overview {...args} />}
    </OwnerPage>
  );
}
