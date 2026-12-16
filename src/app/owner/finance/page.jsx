"use client";

import { useState } from "react";
import BreakdownBars from "@/components/owner/BreakdownBars";
import DownloadButton from "@/components/owner/DownloadButton";
import InfoTip from "@/components/owner/InfoTip";
import KpiCard, { KpiGrid } from "@/components/owner/KpiCard";
import OwnerPage from "@/components/owner/OwnerPage";
import OwnerTable from "@/components/owner/OwnerTable";
import OwnerTabs from "@/components/owner/OwnerTabs";
import { FilterChip, FilterSearch } from "@/components/owner/TableFilters";
import TrendChart from "@/components/owner/TrendChart";
import Updated from "@/components/owner/Updated";
import useOwnerData from "@/components/owner/useOwnerData";
import { Badge, EmptyState, ErrorState, Panel, Skeleton, table } from "@/components/ui";
import { AGEING_BUCKETS } from "@/lib/ageing";
import { SINGLE_DAY_NOTE } from "@/lib/owner/definitions";
import { formatCount, formatDate, formatMoney, formatPercent } from "@/lib/owner/format";
import { autoGroup } from "@/lib/owner/periods";

const TABS = [
  { value: "", label: "Summary" }, { value: "pnl", label: "Profit & Loss" }, { value: "cash", label: "Cash & Bank" }, { value: "expenses", label: "Expenses" },
  { value: "receive", label: "Money to receive" }, { value: "pay", label: "Money to pay" }, { value: "advances", label: "Advances & Loans" }, { value: "compare", label: "Ryan vs La Dolce", combined: true },
];
const EXPENSE_TABS = [{ value: "head", label: "By head" }, { value: "branch", label: "By branch" }, { value: "vendor", label: "By payee" }, { value: "method", label: "By method" }, { value: "month", label: "By month" }];
const rupees = (n) => formatMoney(Math.round(n || 0));
const ageRows = (rows) => AGEING_BUCKETS.map((b) => { const r = (rows || []).find((x) => x._id === b.value); return { key: b.value, label: b.label, value: r?.totalPending || 0, note: r ? `${formatCount(r.count)} entries` : undefined, muted: b.value === "current" }; }).filter((r) => r.value > 0);

function Loading({ state, children, h = "h-48" }) {
  if (state.error) return <Panel><ErrorState description={state.error.message} onRetry={state.refresh} /></Panel>;
  if (state.isLoading || !state.data) return <Skeleton className={h} />;
  return children(state.data);
}
function Simple({ head, rows, empty = "Nothing to show" }) {
  if (!rows.length) return <EmptyState title={empty} className="py-6" />;
  return (
    <div className={table.wrap}>
      <table className={table.table}>
        <thead className={table.thead}><tr>{head.map(([h, num]) => <th key={h} scope="col" className={num ? table.thNum : table.th}>{h}</th>)}</tr></thead>
        <tbody className={table.tbody}>{rows.map((cells, i) => <tr key={i} className={table.tr}>{cells.map((c, j) => <td key={j} className={head[j][1] ? table.tdNum : table.td}>{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

function Summary({ filters, go }) {
  const k = useOwnerData("/api/owner/finance/kpis", filters);
  const group = autoGroup(filters);
  const trend = useOwnerData("/api/owner/finance/trend", filters, { bucket: group });
  const branches = useOwnerData("/api/owner/finance/branch-profit", filters);
  const att = useOwnerData("/api/owner/finance/attention", filters);
  const d = k.data, prev = filters.compare !== false ? d?.previous : undefined;
  return (
    <>
      <div className="mb-3 flex justify-end"><Updated meta={k.meta} onRefresh={k.refresh} busy={k.refreshing} /></div>
      {k.error && <ErrorState className="mb-4" description={k.error.message} onRetry={k.refresh} />}
      <KpiGrid className="mb-3">
        <KpiCard definitionId="income" format="money" value={d?.income} previous={prev?.income} loading={k.isLoading} />
        <KpiCard definitionId="expensesBooks" format="money" goodWhen="down" value={d?.expenses} previous={prev?.expenses} loading={k.isLoading} />
        <KpiCard definitionId="profit" format="money" value={d?.profit} previous={prev?.profit} loading={k.isLoading} note={filters.from === filters.to ? SINGLE_DAY_NOTE : undefined} />
        <KpiCard definitionId="margin" format="percent" value={d?.margin} previous={prev?.margin} loading={k.isLoading} />
      </KpiGrid>
      <h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-gray-500">Cash in hand view</h3>
      <div className="mb-4 grid grid-cols-3 gap-3 sm:gap-4">
        <KpiCard small definitionId="moneyIn" format="money" value={d?.cash.moneyIn} previous={prev?.cash.moneyIn} loading={k.isLoading} note={d?.throughFinance ? `+ ${rupees(d.throughFinance)} through Bajaj/Fibe` : undefined} />
        <KpiCard small definitionId="moneyOut" format="money" goodWhen="down" value={d?.cash.moneyOut} previous={prev?.cash.moneyOut} loading={k.isLoading} />
        <KpiCard small definitionId="cashProfit" format="money" value={d?.cash.cashProfit} previous={prev?.cash.cashProfit} loading={k.isLoading} />
      </div>
      <KpiGrid className="mb-4 lg:grid-cols-3">
        <KpiCard label="Cash & bank now" info="Balance of all cash and bank accounts right now. Bajaj / Fibe loan accounts are not included." format="money" value={d?.cashBank} loading={k.isLoading} />
        <KpiCard label="Owed to us" info="Receivables: amounts patients, collab clinics or others still owe us, now." format="money" value={d?.receivablesPending} loading={k.isLoading} />
        <KpiCard label="We owe" info="Payables: salaries, rent, vendors and others we still have to pay, now." format="money" goodWhen="down" value={d?.payablesPending} loading={k.isLoading} />
      </KpiGrid>
      <div className="mb-4 grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Panel title={`Money in and out per ${group}`} description="Bars: in and out. Line: the difference">
            <Loading state={trend} h="h-64">
              {(t) => <TrendChart data={t.rows.map((r) => ({ bucket: r.key, receipts: r.receipts, payments: r.payments, net: r.net }))} group={group} label="Money in and out"
                series={[{ key: "receipts", label: "Money in" }, { key: "payments", label: "Money out" }, { key: "net", label: "Difference", type: "line", color: "var(--color-gray-700)" }]} />}
            </Loading>
          </Panel>
        </div>
        <Panel title="Needs attention">
          <Loading state={att}>
            {(a) => !a.items.length ? <EmptyState title="Nothing needs attention" className="py-6" /> : (
              <ul className="-mx-2 space-y-1">
                {a.items.map((i) => (
                  <li key={i.key}>
                    <button type="button" onClick={() => go(i.tab)} className="flex w-full items-baseline justify-between gap-3 rounded-lg px-2 py-2 text-left text-[13px] hover:bg-gray-50">
                      <span className="text-gray-700">{i.label}<span className="block text-xs text-gray-500">{formatCount(i.count)}{i.accounts ? `: ${i.accounts.join(", ")}` : ""}</span></span>
                      {i.amount !== null && <span className="shrink-0 font-medium tabular-nums text-gray-900">{rupees(i.amount)}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Loading>
        </Panel>
      </div>
      <Panel title="Profit by branch" description="Money in − money out per branch, all settled entries (includes entries with no account, so the total can differ slightly from above)">
        <Loading state={branches}>
          {(b) => <Simple head={[["Branch"], ["Money in", 1], ["Money out", 1], ["Profit", 1]]} rows={[...b.rows.map((r) => [r.branch, rupees(r.revenue), rupees(r.expense), <span key="p" className={r.profit < 0 ? "text-rose-700" : ""}>{rupees(r.profit)}</span>]), [<b key="t">Total</b>, rupees(b.totals.revenue), rupees(b.totals.expense), <b key="p">{rupees(b.totals.profit)}</b>]]} />}
        </Loading>
      </Panel>
    </>
  );
}

function Pnl({ filters }) {
  const s = useOwnerData("/api/owner/finance/pnl", filters);
  return (
    <Panel title="Profit & Loss" description="As in Close book: income = payments received not tied to a bill + bills raised to others; expense = payments not tied to a bill + bills raised to us (salaries, rent, vendors…)"
      actions={<DownloadButton dataset="finance.pnl" filters={filters} />}>
      <Loading state={s}>
        {(p) => (
          <dl className="max-w-2xl text-sm">
            <div className="flex justify-between border-b border-gray-100 py-2.5 font-semibold text-gray-900"><dt>Income</dt><dd className="tabular-nums">{formatMoney(p.income)}</dd></div>
            <div className="pt-3 font-semibold text-gray-900">Expense by head</div>
            {p.heads.map((h) => (
              <div key={h.key} className="flex justify-between py-1.5 pl-4 text-gray-700">
                <dt>{h.label}<span className="ml-2 text-xs text-gray-400">{h.payable ? `${rupees(h.payable)} raised as bills` : ""}</span></dt><dd className="tabular-nums">{formatMoney(h.amount)}</dd>
              </div>
            ))}
            <div className="flex justify-between border-y border-gray-100 py-2.5 font-semibold text-gray-900"><dt>Total expense</dt><dd className="tabular-nums">{formatMoney(p.expense)}</dd></div>
            <div className={`flex justify-between py-3 text-base font-semibold ${p.profit < 0 ? "text-rose-700" : "text-gray-900"}`}><dt>Profit {p.margin !== null && <span className="text-sm font-normal text-gray-500">({formatPercent(p.margin)} of income)</span>}</dt><dd className="tabular-nums">{formatMoney(p.profit)}</dd></div>
          </dl>
        )}
      </Loading>
    </Panel>
  );
}

function Cash({ filters }) {
  const s = useOwnerData("/api/owner/finance/cash-bank", filters);
  return (
    <Loading state={s}>
      {(c) => (
        <>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-gray-700">Cash & bank now: <b className="text-gray-900">{formatMoney(c.cashTotal)}</b>{c.interCompany && <span className="ml-3 text-gray-500">{c.interCompany.label}: {formatMoney(c.interCompany.amount)}</span>}</p>
            <DownloadButton dataset="finance.cashBank" filters={filters} />
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {c.rows.map((r) => (
              <div key={r.account} className="rounded-xl border border-gray-200 bg-white px-4 py-3">
                <p className="flex items-center gap-2 text-[13px] text-gray-600">{r.account}{r.type === "loan" && <Badge tone="amber">Loan</Badge>}{r.misrouted && <Badge tone="red">Other books</Badge>}</p>
                <p className={`mt-1 text-lg font-semibold tabular-nums ${r.balance < 0 ? "text-rose-700" : "text-gray-900"}`}>{formatMoney(r.balance)}</p>
                <p className="text-xs text-gray-500">{r.lastClosed ? `Closed up to ${formatDate(r.lastClosed)}` : "Never closed"}</p>
              </div>
            ))}
          </div>
          {c.rows.some((r) => r.type === "loan") && <p className="mt-3 text-xs text-gray-500">Bajaj / Fibe balances are money held by the loan company for us, not cash in hand. They are not in the cash & bank total.</p>}
        </>
      )}
    </Loading>
  );
}

function Expenses({ filters, own, setFilters }) {
  const [by, setBy] = useState("head");
  const g = useOwnerData("/api/owner/finance/expenses", filters, { groupBy: by });
  return (
    <>
      <Panel title="Money spent" description={g.data ? `${rupees(g.data.total)} paid out in the period` : "Payments made in the period"} className="mb-4">
        <OwnerTabs label="Split by" tabs={EXPENSE_TABS} value={by} onChange={setBy} className="mb-4" />
        <Loading state={g}>
          {(d) => by === "month"
            ? <Simple head={[["Month"], ["Paid out", 1], ["Payments", 1]]} rows={d.rows.map((r) => [r.label, rupees(r.amount), formatCount(r.count)])} />
            : <BreakdownBars rows={d.rows.map((r) => ({ key: r.key, label: r.label, value: r.amount, note: `${formatCount(r.count)} payments` }))} top={10}
                onSelect={by === "head" ? (key) => setFilters({ head: key }) : undefined} />}
        </Loading>
      </Panel>
      <OwnerTable id="finance-expenses" title="Payments made" path="/api/owner/finance/expense-list" filters={filters} extra={{ head: own.head, q: own.q }} defaultSort={{ key: "date", dir: "desc" }}
        download={{ dataset: "finance.expenseTransactions" }} summary={(d) => `${formatCount(d.total)} payments · ${rupees(d.amount)}`}
        controls={<>
          <FilterSearch value={own.q} onChange={(q) => setFilters({ q })} placeholder="Payee, head or remark" />
          {own.head && <FilterChip onClear={() => setFilters({ head: "" })}>Head: {own.head}</FilterChip>}
        </>}
        columns={[
          { key: "date", label: "Date", format: "date", sort: true }, { key: "head", label: "Head" }, { key: "subType", label: "Sub-type" }, { key: "payee", label: "Paid to" },
          { key: "branch", label: "Branch" }, { key: "amount", label: "Amount", format: "money", sort: true }, { key: "method", label: "Method", hidden: true }, { key: "account", label: "Account" },
          { key: "enteredBy", label: "Entered by", hidden: true }, { key: "remarks", label: "Remarks", hidden: true },
        ]} />
    </>
  );
}

function Receive({ filters }) {
  const s = useOwnerData("/api/owner/finance/receivables", filters);
  return (
    <Loading state={s}>
      {(r) => (
        <>
          <KpiGrid className="mb-4">
            <KpiCard label="Owed to us" info="Receivables pending now." format="money" value={r.overall.totalPending} note={`${formatCount(r.overall.count)} bills`} />
            <KpiCard label="Billed" format="money" value={r.overall.totalReceivable} />
            <KpiCard label="Received against bills" format="money" value={r.overall.totalReceived} />
            <KpiCard label="Over 90 days old" format="money" goodWhen="down" value={r.older90} />
          </KpiGrid>
          <div className="mb-4 grid gap-4 lg:grid-cols-2">
            <Panel title="By purpose"><BreakdownBars rows={(r.byPurpose || []).filter((p) => p.totalPending > 0).map((p) => ({ key: p._id || "none", label: p._id || "Not set", value: p.totalPending, note: `${formatCount(p.count)} bills` }))} /></Panel>
            <Panel title="How old" description="Days past the due date"><BreakdownBars rows={ageRows(r.ageing)} emptyText="Nothing pending" /></Panel>
          </div>
          <Panel flush title="Who owes us most" description="Top 50" actions={<DownloadButton dataset="finance.receivables" filters={filters} />}>
            <Simple head={[["Owed by"], ["Bills", 1], ["Billed", 1], ["Received", 1], ["Pending", 1]]} rows={r.parties.map((p) => [p.party, formatCount(p.count), rupees(p.raised), rupees(p.received), rupees(p.pending)])} empty="Nobody owes us" />
          </Panel>
        </>
      )}
    </Loading>
  );
}

function Pay({ filters }) {
  const s = useOwnerData("/api/owner/finance/payables", filters);
  const docs = (rows) => rows.map((r) => [r.payee, r.head || r.purpose, r.branch, r.dueDate ? formatDate(r.dueDate) : "—", rupees(r.pending), r.daysOverdue ? `${formatCount(r.daysOverdue)} days` : ""]);
  const head = [["Owed to"], ["For"], ["Branch"], ["Due"], ["Pending", 1], ["Late", 1]];
  return (
    <Loading state={s}>
      {(p) => (
        <>
          <KpiGrid className="mb-4">
            {p.groups.map((g) => <KpiCard key={g.key} label={g.label} format="money" goodWhen="down" value={g.amount} note={`${formatCount(g.count)} bills`} />)}
            <KpiCard label="Overdue" info="Past the due date and not fully paid." format="money" goodWhen="down" value={p.overdueAmount} />
          </KpiGrid>
          <div className="mb-4 grid gap-4 lg:grid-cols-2">
            <Panel title="How old" description="Days past the due date"><BreakdownBars rows={ageRows(p.ageing)} emptyText="Nothing pending" /></Panel>
            <Panel flush title={`Due in the next ${p.dueWithinDays} days`}><Simple head={head} rows={docs(p.dueSoon)} empty="Nothing falls due" /></Panel>
          </div>
          <Panel flush title="Overdue" description="Up to 50, oldest due date first" actions={<DownloadButton dataset="finance.payables" filters={filters} />}>
            <Simple head={head} rows={docs(p.overdue)} empty="Nothing overdue" />
          </Panel>
        </>
      )}
    </Loading>
  );
}

function Advances({ filters }) {
  const s = useOwnerData("/api/owner/finance/advances-loans", filters);
  const card = (label, info, v, dataset) => v && (
    <Panel key={label}>
      <p className="flex items-center gap-1 text-[13px] text-gray-600">{label}<InfoTip text={info} /></p>
      <p className="mt-1 text-xl font-semibold tabular-nums text-gray-900">{formatMoney(v.amount)}</p>
      <p className="mb-3 text-xs text-gray-500">{formatCount(v.count)} open</p>
      {dataset && <DownloadButton dataset={dataset} filters={filters} />}
    </Panel>
  );
  return (
    <>
      <Loading state={s}>
        {(a) => (
          <div className="mb-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {card("Advances given", "Money given in advance (staff, vendors…) not yet recovered or settled.", a.advances, "finance.advances")}
            {card("Borrowings", "Money we borrowed and still have to repay.", a.borrowings, "finance.borrowings")}
            {card("Suspense", "Money in or out of an account not yet matched to what it was for.", a.suspense, "finance.suspense")}
            {card("Loan accounts", "Bajaj / Fibe: money held by the loan company.", a.loanAccounts, "finance.cashBank")}
          </div>
        )}
      </Loading>
      <Panel title="Transfers between our accounts" description="Contras in the period" actions={<DownloadButton dataset="finance.contras" filters={filters} />}>
        <p className="text-sm text-gray-600">Download the list of money moved between our own accounts in the period.</p>
      </Panel>
    </>
  );
}

function Compare({ filters }) {
  const s = useOwnerData("/api/owner/finance/books-compare", filters);
  const ROWS = [["Income (books)", "income"], ["Expenses (books)", "expenses"], ["Profit (books)", "profit"], ["Margin", "margin", "percent"], ["Money earned", "revenue"], ["Cash profit", (d) => d.cash.cashProfit], ["Cash & bank now", "cashBank"], ["Owed to us", "receivablesPending"], ["We owe", "payablesPending"]];
  return (
    <Loading state={s}>
      {(c) => c.note ? <Panel><EmptyState title={c.note} className="py-6" /></Panel> : (
        <>
          <Panel flush title="Side by side">
            <Simple head={[[""], ["Ryan Medihub", 1], ["La Dolce", 1]]} rows={ROWS.map(([label, key, f]) => {
              const v = (d) => (typeof key === "function" ? key(d) : d[key]);
              const show = (n) => (f === "percent" ? formatPercent(n) : rupees(n));
              return [label, show(v(c.RYAN)), show(v(c.LADOLCE))];
            })} />
          </Panel>
          <p className="mt-3 text-sm text-gray-700">Inter-company: <b>{formatMoney(c.interCompanyDue.amount)}</b> of Mumbai money sits on Ryan&apos;s Bajaj / Fibe accounts ({formatCount(c.interCompanyDue.count)} entries): Ryan owes it to La Dolce.</p>
        </>
      )}
    </Loading>
  );
}

function Finance({ filters, setFilters, params }) {
  const tab = params.get("tab") || "";
  const own = { head: params.get("head") || "", q: params.get("q") || "" };
  const probe = useOwnerData("/api/owner/finance/books-compare", filters); // tells us the books in use
  const combined = probe.meta?.entity === "ALL";
  const tabs = TABS.filter((t) => !t.combined || combined);
  const go = (t) => setFilters({ tab: t });
  return (
    <>
      <OwnerTabs label="Section" tabs={tabs} value={tabs.some((t) => t.value === tab) ? tab : ""} onChange={go} className="mb-4 max-w-full overflow-x-auto" />
      {tab === "pnl" ? <Pnl filters={filters} />
        : tab === "cash" ? <Cash filters={filters} />
        : tab === "expenses" ? <Expenses filters={filters} own={own} setFilters={setFilters} />
        : tab === "receive" ? <Receive filters={filters} />
        : tab === "pay" ? <Pay filters={filters} />
        : tab === "advances" ? <Advances filters={filters} />
        : tab === "compare" && combined ? <Compare filters={filters} />
        : <Summary filters={filters} go={go} />}
    </>
  );
}

export default function FinancePage() {
  return (
    <OwnerPage title="Finance" description="Profit, cash, who owes us and whom we owe — the same figures as the books.">
      {(args) => <Finance {...args} />}
    </OwnerPage>
  );
}
