"use client";

import { ChevronRight } from "lucide-react";
import OwnerPage from "@/components/owner/OwnerPage";
import OwnerTable from "@/components/owner/OwnerTable";
import { FilterSelect } from "@/components/owner/TableFilters";
import TrendChart from "@/components/owner/TrendChart";
import useOwnerData from "@/components/owner/useOwnerData";
import { rupees, txnHref } from "@/components/owner/finance/financeUi";
import { ErrorState, Panel, Skeleton, table } from "@/components/ui";
import { METHOD_LABELS } from "@/constants/paymentMethods";
import { changePercent, formatCount, formatDate, formatMoney, formatPercent } from "@/lib/owner/format";

const KEYS = ["head", "subType", "vendor", "method", "account"];
const METHODS = Object.entries(METHOD_LABELS).map(([value, label]) => ({ value, label }));

function Change({ now, before }) {
  const c = changePercent(now, before);
  if (c === null || c === undefined) return <span className="text-gray-400">{before ? "" : "new"}</span>;
  return <span className={c > 0 ? "text-rose-700" : "text-emerald-700"}>{c > 0 ? "+" : ""}{formatPercent(c)}</span>;
}

// One level of the tree: rows with a bar for their share, the previous period and the change.
function Level({ rows, total, onPick, pickLabel }) {
  const top = Math.max(...rows.map((r) => r.amount), 1);
  return (
    <div className={table.wrap}>
      <table className={table.table}>
        <thead className={table.thead}><tr><th scope="col" className={table.th}>{pickLabel}</th><th scope="col" className={`${table.th} hidden w-1/3 sm:table-cell`}><span className="sr-only">Share</span></th><th scope="col" className={table.thNum}>Paid</th><th scope="col" className={table.thNum}>Payments</th><th scope="col" className={table.thNum}>Period before</th><th scope="col" className={table.thNum}>Change</th></tr></thead>
        <tbody className={table.tbody}>
          {rows.map((r) => (
            <tr key={r.key} onClick={() => onPick(r.key)} className={`${table.tr} cursor-pointer`}>
              <td className={table.td}><span className="inline-flex items-center gap-1 font-medium text-gray-900">{r.key}<ChevronRight className="h-3.5 w-3.5 text-gray-400" aria-hidden /></span></td>
              <td className={`${table.td} hidden sm:table-cell`}><span className="block h-2 rounded-full bg-gray-100"><span className="block h-2 rounded-full bg-indigo-500" style={{ width: `${(r.amount / top) * 100}%` }} /></span><span className="text-xs text-gray-500">{total ? formatPercent(Math.round((r.amount / total) * 1000) / 10) : ""}</span></td>
              <td className={table.tdNum}>{formatMoney(r.amount)}</td><td className={table.tdNum}>{formatCount(r.count)}</td><td className={table.tdNum}>{r.previous ? rupees(r.previous) : ""}</td>
              <td className={table.tdNum}><Change now={r.amount} before={r.previous} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Expenses({ filters, setFilters, params }) {
  const own = Object.fromEntries(KEYS.map((k) => [k, params.get(k) || ""]));
  const s = useOwnerData("/api/owner/finance/expense-tree", filters, own);
  const d = s.data;
  const head = d?.heads.find((h) => h.key === own.head);
  const crumbs = [{ label: "All heads", set: { head: "", subType: "" } }, ...(own.head ? [{ label: own.head, set: { subType: "" } }] : []), ...(own.subType ? [{ label: own.subType }] : [])];
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <FilterSelect label="Payee" value={own.vendor} options={d?.vendors || []} onChange={(vendor) => setFilters({ vendor })} className="md:w-56" />
        <FilterSelect label="Method" value={own.method} options={METHODS} onChange={(method) => setFilters({ method })} className="md:w-48" />
        <FilterSelect label="Account" value={own.account} options={d?.accounts || []} onChange={(account) => setFilters({ account })} className="md:w-48" />
      </div>
      <nav aria-label="Breadcrumb" className="mb-3 flex flex-wrap items-center gap-1 text-sm">
        {crumbs.map((c, i) => (
          <span key={c.label} className="inline-flex items-center gap-1">
            {i > 0 && <ChevronRight className="h-3.5 w-3.5 text-gray-400" aria-hidden />}
            {c.set && i < crumbs.length - 1 ? <button type="button" onClick={() => setFilters(c.set)} className="text-indigo-700 hover:underline">{c.label}</button> : <span className="font-medium text-gray-900">{c.label}</span>}
          </span>
        ))}
      </nav>
      {s.error ? <ErrorState description={s.error.message} onRetry={s.refresh} /> : !d ? <Skeleton className="h-96" /> : (
        <div className="grid items-start gap-4 lg:grid-cols-3">
          <div className="min-w-0 lg:col-span-2">
            {!own.head ? (
              <Panel flush title="By head" description={`${rupees(d.total)} paid out · ${rupees(d.previousTotal)} in ${formatDate(d.previousPeriod.from)} – ${formatDate(d.previousPeriod.to)}`}>
                <Level rows={d.heads} total={d.total} pickLabel="Head" onPick={(h) => setFilters({ head: h, subType: "" })} />
              </Panel>
            ) : !own.subType ? (
              <Panel flush title={own.head} description={head ? `${rupees(head.amount)} paid out, by sub-type` : "Nothing paid under this head in the period"}>
                {head && <Level rows={head.subTypes} total={head.amount} pickLabel="Sub-type" onPick={(st) => setFilters({ subType: st })} />}
              </Panel>
            ) : (
              <OwnerTable id="finance-expense-leaf" title={`${own.head} · ${own.subType}`} path="/api/owner/finance/expense-list" filters={filters} extra={own} defaultSort={{ key: "date", dir: "desc" }}
                rowHref={(r) => txnHref(r.id)} download={{ dataset: "finance.expenseTransactions" }} summary={(x) => `${formatCount(x.total)} payments · ${rupees(x.amount)}`}
                columns={[{ key: "date", label: "Date", format: "date", sort: true }, { key: "payee", label: "Paid to" }, { key: "branch", label: "Branch" }, { key: "amount", label: "Amount", format: "money", sort: true },
                  { key: "method", label: "Method", hidden: true }, { key: "account", label: "Account" }, { key: "enteredBy", label: "Entered by", hidden: true }, { key: "remarks", label: "Remarks" }]} />
            )}
          </div>
          <Panel title="Last six months" description={[own.head, own.subType].filter(Boolean).join(" · ") || "All payments"}>
            <TrendChart data={d.trend.map((r) => ({ bucket: r.key, amount: r.amount }))} group="month" label="Paid out" height={220} series={[{ key: "amount", label: "Paid out" }]} />
          </Panel>
        </div>
      )}
    </>
  );
}

export default function ExpensesPage() {
  return <OwnerPage title="Expenses" description="Money paid out: head, then sub-type, then every payment, against the period before.">{(args) => <Expenses {...args} />}</OwnerPage>;
}
