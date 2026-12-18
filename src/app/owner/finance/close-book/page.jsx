"use client";

import Link from "next/link";
import { Fragment, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import DownloadButton from "@/components/owner/DownloadButton";
import KpiCard, { KpiGrid } from "@/components/owner/KpiCard";
import OwnerPage from "@/components/owner/OwnerPage";
import OwnerTabs from "@/components/owner/OwnerTabs";
import TrendChart from "@/components/owner/TrendChart";
import useOwnerData, { ownerUrl } from "@/components/owner/useOwnerData";
import { AdminLink, LoanBadge, accountHref, rupees } from "@/components/owner/finance/financeUi";
import { MiniTable, linkClass } from "@/components/owner/sales/salesUi";
import { Badge, ErrorState, Panel, Skeleton, table } from "@/components/ui";
import { formatCount, formatDate, formatDateTime, formatMoney, formatPercent } from "@/lib/owner/format";

const TABS = [{ value: "", label: "Overview" }, { value: "pnl", label: "Profit & Loss" }, { value: "sheet", label: "Balance sheet" }, { value: "cash", label: "Cash flow" }, { value: "periods", label: "Period status" }, { value: "recon", label: "Reconciliation" }];

function Loading({ state, children, h = "h-48" }) {
  if (state.error) return <Panel><ErrorState description={state.error.message} onRetry={state.refresh} /></Panel>;
  if (state.isLoading || !state.data) return <Skeleton className={h} />;
  return children(state.data);
}
const Row = ({ label, value, href, strong, sub }) => (
  <div className={`flex justify-between gap-3 py-2 ${strong ? "font-semibold text-gray-900" : "text-gray-700"} ${sub ? "pl-4" : ""}`}>
    <dt>{href ? <Link href={href} className="hover:underline">{label}</Link> : label}</dt><dd className="tabular-nums">{formatMoney(value)}</dd>
  </div>
);

function Overview({ filters, go }) {
  const s = useOwnerData("/api/owner/finance/close-book", filters);
  return (
    <Loading state={s} h="h-96">
      {(d) => (
        <>
          <KpiGrid className="mb-4">
            <KpiCard definitionId="income" format="money" value={d.pnl.income} href={ownerUrl("/owner/finance/close-book", filters, { tab: "pnl" })} />
            <KpiCard definitionId="expensesBooks" format="money" goodWhen="down" value={d.pnl.expense} href={ownerUrl("/owner/finance/close-book", filters, { tab: "pnl" })} />
            <KpiCard definitionId="profit" format="money" value={d.pnl.profit} />
            <KpiCard definitionId="margin" format="percent" value={d.pnl.margin} />
          </KpiGrid>
          <div className="grid gap-4 lg:grid-cols-3">
            <Panel title="Cash flow" description="Through all accounts" actions={<button type="button" onClick={() => go("cash")} className="text-[13px] font-medium text-indigo-700 hover:underline">Open</button>}>
              <dl className="text-sm"><Row label="Receipts" value={d.cash.receipts} /><Row label="Payments" value={d.cash.payments} /><Row label="Balance left" value={d.cash.balanceLeft} strong /></dl>
            </Panel>
            <Panel title="Balance sheet" description="All accounts in the period" actions={<button type="button" onClick={() => go("sheet")} className="text-[13px] font-medium text-indigo-700 hover:underline">Open</button>}>
              <dl className="text-sm"><Row label="Opening" value={d.sheet.openingBalance} /><Row label="Money in" value={d.sheet.totalIn} /><Row label="Money out" value={d.sheet.totalOut} /><Row label="Closing" value={d.sheet.closingBalance} strong /></dl>
              {d.sheet.unattributed.count > 0 && <p className="mt-2 text-xs text-amber-700">{formatCount(d.sheet.unattributed.count)} entries ({rupees(d.sheet.unattributed.amount)}) have no account.</p>}
              {d.sheet.interCompany && <p className="mt-2 text-xs text-gray-500">{d.sheet.interCompany.label}: {formatMoney(d.sheet.interCompany.amount)}</p>}
            </Panel>
            <Panel title="At the end of the period">
              <dl className="text-sm">
                <Row label="Assets" value={d.assets.total} strong />
                {d.assets.sections.map((x) => <Row key={x.key} label={x.label} value={x.amount} href={x.href} sub />)}
                <Row label="Liabilities" value={d.liabilities.total} strong />
                {d.liabilities.sections.map((x) => <Row key={x.key} label={x.label} value={x.amount} href={x.href} sub />)}
              </dl>
            </Panel>
          </div>
        </>
      )}
    </Loading>
  );
}

function HeadRows({ filters, head }) {
  const s = useOwnerData("/api/owner/finance/close-book/pnl-head", filters, { head: head.key });
  if (s.isLoading || !s.data) return <tr><td colSpan={4} className={table.td}><Skeleton className="h-6" /></td></tr>;
  return s.data.rows.map((r) => (
    <tr key={r.key} className="text-[13px] text-gray-600">
      <td className={`${table.td} pl-10`}><Link href={ownerUrl("/owner/finance/transactions", filters, { category: "EXPENSE", head: head.key, subType: r.key })} className="hover:underline">{r.label}</Link></td>
      <td className={table.tdNum}>{r.direct ? rupees(r.direct) : ""}</td><td className={table.tdNum}>{r.payable ? rupees(r.payable) : ""}</td><td className={table.tdNum}>{formatMoney(r.amount)}</td>
    </tr>
  ));
}
function Pnl({ filters }) {
  const s = useOwnerData("/api/owner/finance/pnl", filters);
  const [open, setOpen] = useState({});
  return (
    <Panel flush title="Profit & Loss" description="As the admin close book: income = payments not tied to a bill + bills raised to others; expense = payments not tied to a bill + bills raised to us. Click a head for its sub-types."
      actions={<DownloadButton dataset="finance.pnl" filters={filters} />}>
      <Loading state={s}>
        {(p) => (
          <div className={table.wrap}>
            <table className={table.table}>
              <thead className={table.thead}><tr><th scope="col" className={table.th}>Line</th><th scope="col" className={table.thNum}>Paid directly</th><th scope="col" className={table.thNum}>Bills raised</th><th scope="col" className={table.thNum}>Amount</th></tr></thead>
              <tbody className={table.tbody}>
                <tr className="font-semibold text-gray-900"><td className={table.td}>Income</td><td /><td /><td className={table.tdNum}>{formatMoney(p.income)}</td></tr>
                {p.heads.map((h) => (
                  <Fragment key={h.key}>
                    <tr className={table.tr}>
                      <td className={table.td}>
                        <button type="button" onClick={() => setOpen((o) => ({ ...o, [h.key]: !o[h.key] }))} aria-expanded={!!open[h.key]} className="inline-flex items-center gap-1 pl-2 text-left text-gray-800 hover:underline">
                          {open[h.key] ? <ChevronDown className="h-4 w-4" aria-hidden /> : <ChevronRight className="h-4 w-4" aria-hidden />}{h.label}
                        </button>
                      </td>
                      <td className={table.tdNum}>{h.direct ? <Link href={ownerUrl("/owner/finance/transactions", filters, { category: "EXPENSE", head: h.key })} className="hover:underline">{rupees(h.direct)}</Link> : ""}</td>
                      <td className={table.tdNum}>{h.payable ? <Link href={`/owner/finance/payables?status=all&category=${encodeURIComponent(h.key)}`} className="hover:underline">{rupees(h.payable)}</Link> : ""}</td>
                      <td className={table.tdNum}>{formatMoney(h.amount)}</td>
                    </tr>
                    {open[h.key] && <HeadRows filters={filters} head={h} />}
                  </Fragment>
                ))}
                <tr className="font-semibold text-gray-900"><td className={table.td}>Total expense</td><td /><td /><td className={table.tdNum}>{formatMoney(p.expense)}</td></tr>
                <tr className={`text-base font-semibold ${p.profit < 0 ? "text-rose-700" : "text-gray-900"}`}><td className={table.td}>Profit {p.margin !== null && <span className="text-sm font-normal text-gray-500">({formatPercent(p.margin)} of income)</span>}</td><td /><td /><td className={table.tdNum}>{formatMoney(p.profit)}</td></tr>
              </tbody>
            </table>
          </div>
        )}
      </Loading>
    </Panel>
  );
}

function Sheet({ filters }) {
  const s = useOwnerData("/api/owner/finance/close-book/balance-sheet", filters);
  return (
    <Panel flush title="Balance sheet" description="Per account: opening at the start of the period, money in and out (transfers and suspense included), closing" actions={<DownloadButton dataset="finance.balanceSheet" filters={filters} />}>
      <Loading state={s}>
        {(b) => (
          <>
            <MiniTable keyOf={(r) => r.account} rows={[...b.rows, { account: "Total", ...b.grandTotal, total: true }]} empty="No accounts" columns={[
              { key: "account", label: "Account", render: (r) => (r.total ? <b>Total</b> : <><Link href={ownerUrl(accountHref(r.account), filters)} className={linkClass}>{r.account}</Link>{r.loan && <span className="ml-1.5"><LoanBadge /></span>}{r.openingBalanceSeeded === false && <span className="ml-1.5"><Badge tone="amber">No opening entered</Badge></span>}</>) },
              { key: "openingBalance", label: "Opening", format: "money" }, { key: "totalIn", label: "Money in", format: "money" }, { key: "totalOut", label: "Money out", format: "money" },
              { key: "closingBalance", label: "Closing", format: "money" }, { key: "transactionCount", label: "Entries", format: "count" }, { key: "contraCount", label: "Transfers", format: "count" },
            ]} />
            {(b.unattributed.count > 0 || b.interCompany) && (
              <div className="space-y-1 px-5 py-3 text-[13px] text-gray-600">
                {b.unattributed.count > 0 && <p><Link href={ownerUrl("/owner/finance/transactions", filters, { account: "none" })} className="text-amber-700 hover:underline">{formatCount(b.unattributed.count)} entries ({rupees(b.unattributed.amount)}) have no account</Link> and are not in any balance.</p>}
                {b.interCompany && <p>{b.interCompany.label}: {formatMoney(b.interCompany.amount)} ({formatCount(b.interCompany.count)} entries).</p>}
              </div>
            )}
          </>
        )}
      </Loading>
    </Panel>
  );
}

function Cash({ filters }) {
  const s = useOwnerData("/api/owner/finance/close-book/cash-flow", filters);
  return (
    <Loading state={s} h="h-80">
      {(c) => (
        <>
          <KpiGrid className="mb-4 lg:grid-cols-3">
            <KpiCard label="Receipts" info="Money received into all accounts (Bajaj / Fibe included) in the period, approved entries." format="money" value={c.receipts} href={ownerUrl("/owner/finance/transactions", filters, { costType: "Revenue" })} />
            <KpiCard label="Payments" info="Money paid out of all accounts in the period, approved entries." format="money" goodWhen="down" value={c.payments} href={ownerUrl("/owner/finance/expenses", filters)} />
            <KpiCard label="Balance left" info="Receipts − payments." format="money" value={c.balanceLeft} />
          </KpiGrid>
          <Panel title={`Receipts and payments per ${c.bucket}`} actions={<DownloadButton dataset="finance.cashFlow" filters={filters} />}>
            <TrendChart data={c.trend.map((r) => ({ bucket: r.key, receipts: r.receipts, payments: r.payments, net: r.net }))} group={c.bucket} label="Cash flow"
              series={[{ key: "receipts", label: "Receipts" }, { key: "payments", label: "Payments" }, { key: "net", label: "Difference", type: "line", color: "var(--color-gray-700)" }]} />
          </Panel>
        </>
      )}
    </Loading>
  );
}

function Periods({ filters }) {
  const s = useOwnerData("/api/owner/finance/close-book/period-status", filters);
  return (
    <Panel flush title="Period status" description={s.data ? `Accounts not closed up to ${formatDate(s.data.dueBy)} are marked` : undefined} actions={<><DownloadButton dataset="finance.periodStatus" filters={filters} /><AdminLink href="/admin/close-book">Close book in admin</AdminLink></>}>
      <Loading state={s}>
        {(p) => (
          <MiniTable keyOf={(r) => r.account} rows={p.rows} empty="No accounts" columns={[
            { key: "account", label: "Account", render: (r) => <><Link href={ownerUrl(accountHref(r.account), filters)} className={linkClass}>{r.account}</Link>{r.behind && <span className="ml-1.5"><Badge tone="red">Not closed for last month</Badge></span>}</> },
            { key: "last", label: "Last closed", render: (r) => (r.lastClosed ? `${formatDate(r.lastClosed.from)} – ${formatDate(r.lastClosed.to)}` : r.closeLabel) },
            { key: "by", label: "Closed by", render: (r) => (r.lastClosed ? `${r.lastClosed.by || "—"}, ${formatDateTime(r.lastClosed.at)}` : "") },
            { key: "openingUsed", label: "Opening used", format: "money", render: (r) => (r.lastClosed ? formatMoney(r.lastClosed.opening) : "") },
            { key: "seed", label: "Opening balance entered", render: (r) => (r.opening ? `${formatMoney(r.opening.amount)} on ${formatDate(r.opening.asOf)}` : "None") },
            { key: "reopens", label: "Reopened", render: (r) => (r.reopens.length ? <span title={r.reopens.map((x) => `${x.period}: ${x.by}, ${formatDateTime(x.at)}${x.reason ? ` (${x.reason})` : ""}`).join("\n")}>{formatCount(r.reopens.length)} times</span> : "") },
          ]} />
        )}
      </Loading>
    </Panel>
  );
}

function Recon({ filters }) {
  const s = useOwnerData("/api/owner/finance/close-book/reconciliation", filters);
  return (
    <Loading state={s}>
      {(r) => {
        // The admin card's check: opening + receipts − payments ± the rest = closing.
        const loanNet = (r.loanReceipts || 0) - (r.loanPayments || 0);
        const expected = r.opening + r.receipts - r.payments + r.contraNet + r.suspenseNet + (r.borrowingNet || 0) + (r.advanceNet || 0) - loanNet;
        const delta = expected - r.closing;
        const lines = [["Opening (cash accounts)", r.opening], ["+ Receipts", r.receipts], ["− Payments", r.payments], ["± Transfers (contra)", r.contraNet], ["± Suspense", r.suspenseNet], ["± Borrowing", r.borrowingNet], ["± Advance", r.advanceNet],
          [r.loanIsInterCompany ? "± Due from Ryan (Bajaj / Fibe)" : "± Loan accounts (Bajaj / Fibe)", -loanNet], ["= Closing (cash accounts)", r.closing]];
        return (
          <Panel title="Cash reconciliation" description="As the admin receipts / payments card" actions={Math.abs(delta) < 0.01 ? <Badge tone="green">Matches the close book</Badge> : <Badge tone="amber">Off by {formatMoney(Math.abs(delta))}</Badge>}>
            <dl className="max-w-xl text-sm">{lines.map(([l, v], i) => <Row key={l} label={l} value={v} strong={i === 0 || i === lines.length - 1} />)}</dl>
            {Math.abs(delta) >= 0.01 && <p className="mt-3 text-[13px] text-amber-700"><Link href={ownerUrl("/owner/finance/transactions", filters, { account: "none" })} className="hover:underline">Entries with no account</Link> are the usual reason.</p>}
          </Panel>
        );
      }}
    </Loading>
  );
}

function CloseBook({ filters, setFilters, params }) {
  const tab = params.get("tab") || "";
  const go = (t) => setFilters({ tab: t });
  return (
    <>
      <OwnerTabs label="Section" tabs={TABS} value={TABS.some((t) => t.value === tab) ? tab : ""} onChange={go} className="mb-4 max-w-full overflow-x-auto" />
      {tab === "pnl" ? <Pnl filters={filters} /> : tab === "sheet" ? <Sheet filters={filters} /> : tab === "cash" ? <Cash filters={filters} />
        : tab === "periods" ? <Periods filters={filters} /> : tab === "recon" ? <Recon filters={filters} /> : <Overview filters={filters} go={go} />}
    </>
  );
}

export default function CloseBookPage() {
  return <OwnerPage title="Close book" description="Profit and loss, balance sheet, cash flow and period closes, from the books.">{(args) => <CloseBook {...args} />}</OwnerPage>;
}
