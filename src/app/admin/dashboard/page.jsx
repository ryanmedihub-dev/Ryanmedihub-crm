"use client";

import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { useSession } from "next-auth/react";
import { sessionEntity } from "@/lib/entities";
import {
  RefreshCw, X,
} from "lucide-react";
import AccountMultiSelect from "@/components/finance/AccountMultiSelect";
import MetricDrillPanel from "@/components/finance/MetricDrillPanel";
import { formatCurrency } from "@/lib/financeUI";
import useBooksBranches from "@/lib/useBooksBranches";
import { AGEING_BUCKET_ORDER, iso, periodRange } from "./dashboardMath";
import { AttentionRow, BasisTag, SplitBar, StatementPanel, StatementRow } from "./DashboardCards";
import { buttonClass } from "@/components/ui";
import { useDashboardData } from "./useDashboardData";
import SmartSelect from "@/components/ui/SmartSelect";

const DashboardCharts = dynamic(() => import("@/components/finance/DashboardCharts"), {
  ssr: false,
  loading: () => (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
      {Array.from({ length: 3 }, (_, i) => (
        <div key={i} className="bg-white rounded-xl border border-gray-200 p-5">
          <div className="h-4 w-48 bg-gray-100 rounded animate-pulse mb-4" />
          <div className="h-65 bg-gray-50 rounded animate-pulse" />
        </div>
      ))}
    </div>
  ),
});

export default function AdminDashboard() {
  const booksBranches = useBooksBranches(); // finance filter: active books' branches only
  const { data: session } = useSession();
  // La Dolce's books don't hold Bajaj / Fibe (Ryan's accounts) — no loan line there.
  const ladolceBooks = !!session?.user && sessionEntity(session) === "LADOLCE";
  // Accounts of the active books (own + shared, plus other-books accounts holding mis-routed
  // rows, flagged `misrouted`) — the server filters them; see accountRollup.visibleToEntity.
  const [accountRows, setAccountRows] = useState([]);
  useEffect(() => {
    let cancelled = false;
    fetch("/api/close-book/accounts")
      .then((r) => r.json())
      .then((d) => { if (!cancelled) setAccountRows(d.rows || []); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);
  const accountOptions = accountRows.map((r) => r.key);
  const misroutedAccounts = accountRows.filter((r) => r.misrouted).map((r) => r.key);

  // Account selection: null = every account (no filter).
  const [draftPreset, setDraftPreset] = useState("month");
  const [draftCustomRange, setDraftCustomRange] = useState({ from: "", to: "" });
  const [draftAccounts, setDraftAccounts] = useState(null);
  const [draftBranch, setDraftBranch] = useState("");

  const [appliedPreset, setAppliedPreset] = useState("month");
  const [appliedCustomRange, setAppliedCustomRange] = useState({ from: "", to: "" });
  const [appliedAccounts, setAppliedAccounts] = useState(null);
  const [appliedBranch, setAppliedBranch] = useState("");

  const pickAccounts = (sel) =>
    setDraftAccounts(accountOptions.every((a) => sel.includes(a)) ? null : sel);

  const isDirty =
    draftPreset !== appliedPreset ||
    draftCustomRange.from !== appliedCustomRange.from ||
    draftCustomRange.to !== appliedCustomRange.to ||
    String(draftAccounts) !== String(appliedAccounts) ||
    draftBranch !== appliedBranch;

  const applyFilters = () => {
    setAppliedPreset(draftPreset);
    setAppliedCustomRange(draftCustomRange);
    setAppliedAccounts(draftAccounts);
    setAppliedBranch(draftBranch);
  };

  const resetFilters = () => {
    setDraftPreset("month");
    setDraftCustomRange({ from: "", to: "" });
    setDraftAccounts(null);
    setDraftBranch("");
    setAppliedPreset("month");
    setAppliedCustomRange({ from: "", to: "" });
    setAppliedAccounts(null);
    setAppliedBranch("");
  };

  const customReady = appliedPreset !== "custom" || !!appliedCustomRange.from;
  const { from, to, priorFrom, priorTo } = useMemo(
    () => periodRange(appliedPreset, appliedCustomRange),
    [appliedPreset, appliedCustomRange],
  );

  const {
    assets, liabilities, cashFlow, pnl, priorPnl, grossSales,
    expenseByHead, expenseHeadMeta, monthlyTrend, ageing, attention,
    batchStatus, lastRefreshed, refresh,
  } = useDashboardData({ from, to, priorFrom, priorTo, customReady, appliedAccounts, appliedBranch });


  const [drill, setDrill] = useState(null);

  const accountFilterActive = appliedAccounts !== null;

  const drillFilters = useMemo(
    () => ({
      branch: appliedBranch,
      from: iso(from),
      to: iso(to),
      accounts: accountFilterActive ? appliedAccounts.join(",") : "",
    }),
    [appliedBranch, from, to, accountFilterActive, appliedAccounts],
  );

  const netPosition = assets && liabilities ? assets.total - liabilities.total : null;
  const profit = pnl ? pnl.income - pnl.expense : null;
  const priorProfit = priorPnl ? priorPnl.income - priorPnl.expense : null;
  const growth = (curr, prior) => (prior > 0 ? Math.round(((curr - prior) / prior) * 100) : null);

  const ageingChartData = AGEING_BUCKET_ORDER.map((b) => ({
    bucket: b,
    Payables: ageing.payables[b] || 0,
    Receivables: ageing.receivables[b] || 0,
  }));

  const periodLabel =
    appliedPreset === "month" ? "This Month"
    : appliedPreset === "30" ? "Last 30 Days"
    : appliedPreset === "90" ? "Last 90 Days"
    : appliedCustomRange.from
      ? `${new Date(appliedCustomRange.from).toLocaleDateString("en-IN", { day: "2-digit", month: "short" })} – ${
          appliedCustomRange.to ? new Date(appliedCustomRange.to).toLocaleDateString("en-IN", { day: "2-digit", month: "short" }) : "…"
        }`
      : "Custom Range";

  const openDrill = (metric, label, cardValue, extra = {}) =>
    setDrill({ metric, label, cardValue, ...extra });

  const activeFilterChips = [
    appliedBranch && { key: "branch", label: appliedBranch, clear: () => { setDraftBranch(""); setAppliedBranch(""); } },
    appliedPreset !== "month" && {
      key: "period",
      label: periodLabel,
      clear: () => { setDraftPreset("month"); setAppliedPreset("month"); setDraftCustomRange({ from: "", to: "" }); setAppliedCustomRange({ from: "", to: "" }); },
    },
    accountFilterActive && {
      key: "accounts",
      label: `${appliedAccounts.length} accounts`,
      clear: () => { setDraftAccounts(null); setAppliedAccounts(null); },
    },
  ].filter(Boolean);

  const obligationNote = accountFilterActive
    ? "Has no account of its own — unaffected by the account filter"
    : undefined;

  const selectCls =
    "h-9 pl-3 pr-8 border border-gray-200 rounded-lg text-sm text-gray-800 bg-white hover:border-gray-300 transition-colors focus:outline-none focus:border-indigo-500 focus:ring-3 focus:ring-indigo-500/15";
  const asOfDate = new Date(to).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

  const status = batchStatus;
  const ready = status === "ready";

  return (
    <div className="min-h-screen">
      <main className="min-w-0 px-4 pb-10 sm:px-6 lg:px-8">
        {/* Header + filters. Sticky inside the canvas, so the period stays in view while scrolling. */}
        <div className="lg:sticky top-0 z-30 -mx-4 sm:-mx-6 lg:-mx-8 px-4 sm:px-6 lg:px-8 pt-6 pb-4 bg-(--canvas)">
          <div className="flex flex-col gap-4 min-[1280px]:flex-row min-[1280px]:items-center min-[1280px]:justify-between">
            <div className="min-w-0">
              <h1 className="text-xl font-semibold tracking-tight text-gray-900">Financial dashboard</h1>
              <p className="mt-1 text-sm text-gray-500">
                {periodLabel}
                {appliedBranch ? ` · ${appliedBranch}` : " · All branches"}
                {lastRefreshed && (
                  <span className="text-gray-400 tabular-nums">
                    {" "}· Updated {lastRefreshed.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}
                  </span>
                )}
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap shrink-0">
              <SmartSelect aria-label="Branch" value={draftBranch} onChange={(e) => setDraftBranch(e.target.value)} className={selectCls}>
                <option value="">All branches</option>
                {booksBranches.map((b) => (
                  <option key={b} value={b}>{b}</option>
                ))}
              </SmartSelect>
              <AccountMultiSelect
                options={accountOptions}
                selected={draftAccounts ?? accountOptions}
                onChange={pickAccounts}
                misrouted={misroutedAccounts}
              />
              <SmartSelect aria-label="Period" value={draftPreset} onChange={(e) => setDraftPreset(e.target.value)} className={selectCls}>
                <option value="month">This month</option>
                <option value="30">Last 30 days</option>
                <option value="90">Last 90 days</option>
                <option value="custom">Custom range</option>
              </SmartSelect>
              {draftPreset === "custom" && (
                <>
                  <input
                    type="date"
                    aria-label="From date"
                    value={draftCustomRange.from}
                    onChange={(e) => setDraftCustomRange((c) => ({ ...c, from: e.target.value }))}
                    className={selectCls + " pr-3"}
                  />
                  <input
                    type="date"
                    aria-label="To date"
                    value={draftCustomRange.to}
                    min={draftCustomRange.from}
                    onChange={(e) => setDraftCustomRange((c) => ({ ...c, to: e.target.value }))}
                    className={selectCls + " pr-3"}
                  />
                </>
              )}
              <button onClick={applyFilters} disabled={!isDirty} type="button" className={buttonClass(isDirty ? "primary" : "secondary", "md")}>
                Apply
              </button>
              <button onClick={refresh} type="button" title="Refresh" aria-label="Refresh" className={buttonClass("secondary", "icon")}>
                <RefreshCw className={`w-4 h-4 text-gray-500 ${status === "loading" ? "animate-spin" : ""}`} />
              </button>
            </div>
          </div>
          {activeFilterChips.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {activeFilterChips.map((chip) => (
                <span key={chip.key} className="inline-flex items-center gap-1 h-6 pl-2 pr-1 bg-white text-gray-700 rounded-md text-xs font-medium border border-gray-200">
                  {chip.label}
                  <button type="button" onClick={chip.clear} aria-label={`Clear ${chip.label}`} className="p-0.5 rounded text-gray-400 hover:text-gray-700 hover:bg-gray-100">
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
              <button type="button" onClick={resetFilters} className="text-xs font-medium text-gray-500 hover:text-gray-900">
                Reset all
              </button>
            </div>
          )}
        </div>

        {/* Balance sheet: the net position leads, the statement explains it */}
        <section aria-label="Balance sheet" className="mt-2 bg-white border border-gray-200 rounded-xl overflow-hidden grid grid-cols-1 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <div className="p-6 lg:p-7 flex flex-col border-b lg:border-b-0 lg:border-r border-gray-200">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-gray-900">Balance sheet</h2>
              <span className="text-xs text-gray-400">As of {asOfDate}</span>
            </div>
            <button
              type="button"
              onClick={() => openDrill("net-position", "Net Position", netPosition)}
              className="group mt-6 -mx-2 px-2 py-1.5 rounded-lg text-left transition-colors duration-150 hover:bg-gray-50 active:bg-gray-100"
            >
              <span className="block text-[13px] text-gray-500">Net position</span>
              {ready ? (
                <span className={`block mt-1 text-[34px] leading-10 font-semibold tracking-[-0.025em] tabular-nums whitespace-nowrap ${netPosition < 0 ? "text-rose-700" : "text-gray-900"}`}>
                  {netPosition != null ? formatCurrency(netPosition) : "—"}
                </span>
              ) : status === "error" ? (
                <span className="block mt-2 text-sm text-rose-600">Failed to load</span>
              ) : (
                <span className="block mt-2 h-9 w-56 bg-gray-100 rounded animate-pulse" />
              )}
              <span className="block mt-1 text-xs text-gray-500">Assets minus liabilities</span>
            </button>

            {/* Assets vs liabilities, to scale */}
            <div className="mt-auto pt-8 space-y-3">
              {[
                { label: "Assets", value: assets?.total, color: "var(--chart-in)" },
                { label: "Liabilities", value: liabilities?.total, color: "var(--chart-out)" },
              ].map((r) => {
                const max = Math.max(assets?.total || 0, liabilities?.total || 0, 1);
                return (
                  <div key={r.label}>
                    <div className="flex items-baseline justify-between text-xs">
                      <span className="text-gray-500">{r.label}</span>
                      <span className="tabular-nums font-medium text-gray-700">{ready && r.value != null ? formatCurrency(r.value) : "—"}</span>
                    </div>
                    <div className="mt-1.5 h-1.5 rounded-full bg-gray-100 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-[width] duration-500 ease-(--ease-out)"
                        style={{ width: ready ? `${Math.max(0, ((r.value || 0) / max) * 100)}%` : "0%", background: r.color }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 sm:divide-x divide-gray-100">
            <div className="flex flex-col py-2">
              <p className="px-5 pt-3 pb-1 text-xs font-medium text-gray-500">Assets</p>
              <StatementRow label="Cash & bank" hint={ladolceBooks ? undefined : "Excludes Bajaj / Fibe"} value={assets?.cashTotal} status={status} onDrill={() => openDrill("cash-bank", "Cash & Bank", assets?.cashTotal)} />
              {!ladolceBooks && (
                <StatementRow label="Loan / financing" hint="Bajaj + Fibe balances" value={assets?.loanTotal} tone={assets?.loanTotal < 0 ? "negative" : undefined} status={status} onDrill={() => openDrill("loans", "Loan / financing", assets?.loanTotal)} />
              )}
              {assets?.interCompany && (
                <StatementRow label={assets.interCompany.label} hint="Mumbai money on Ryan's loan accounts" value={assets.interCompany.amount} status={status} onDrill={() => openDrill("inter-company", assets.interCompany.label, assets.interCompany.amount)} />
              )}
              <StatementRow label="Receivables" hint={obligationNote || "Outstanding"} value={assets?.receivablesTotal} status={status} onDrill={() => openDrill("receivables", "Receivables", assets?.receivablesTotal)} />
              <div className="mt-auto">
                <StatementRow total label="Total assets" value={assets?.total} status={status} onDrill={() => openDrill("assets", "Total Assets", assets?.total)} />
              </div>
            </div>
            <div className="flex flex-col py-2 border-t sm:border-t-0 border-gray-100">
              <p className="px-5 pt-3 pb-1 text-xs font-medium text-gray-500">Liabilities</p>
              <StatementRow label="Payables" hint={obligationNote || "Outstanding"} value={liabilities?.payablesTotal} status={status} onDrill={() => openDrill("payables", "Payables", liabilities?.payablesTotal)} />
              <StatementRow label="Suspense" hint="Open entries" value={liabilities?.suspenseTotal} status={status} onDrill={() => openDrill("suspense", "Suspense", liabilities?.suspenseTotal)} />
              {liabilities?.interCompany && (
                <StatementRow label={liabilities.interCompany.label} hint="Mumbai money on Bajaj / Fibe" value={liabilities.interCompany.amount} status={status} onDrill={() => openDrill("inter-company", liabilities.interCompany.label, liabilities.interCompany.amount)} />
              )}
              <div className="mt-auto">
                <StatementRow total label="Total liabilities" value={liabilities?.total} status={status} onDrill={() => openDrill("liabilities", "Total Liabilities", liabilities?.total)} />
              </div>
            </div>
          </div>
        </section>

        {/* P&L + cash flow, side by side */}
        <div className="mt-5 grid grid-cols-1 xl:grid-cols-2 gap-5">
          <StatementPanel
            title={`Profit & loss · ${periodLabel}`}
            basis="Accrual"
            explain={
              <>
                Income = direct sales + receivables raised this period, minus what&apos;s double-counted against them.
                Expense = direct expenses + payables raised this period, minus what&apos;s double-counted against them.
                Gross sales = transplant + service + medicine booked this period (cash + credit). Percentages compare with the previous period of the same length.
                {accountFilterActive && " The account filter narrows the transaction half only; receivables and payables have no account of their own."}
              </>
            }
          >
            <StatementRow label="Gross sales" hint="Booked, cash + credit" value={grossSales?.total} status={status} onDrill={() => openDrill("gross-sales", `Gross Sales — ${periodLabel}`, grossSales?.total)} />
            <StatementRow label="Income" hint={priorPnl ? `Prior ${formatCurrency(priorPnl.income)}` : undefined} value={pnl?.income} delta={growth(pnl?.income, priorPnl?.income)} status={status} onDrill={() => openDrill("pnl-income", `Income — ${periodLabel}`, pnl?.income)} />
            <StatementRow label="Expense" hint={priorPnl ? `Prior ${formatCurrency(priorPnl.expense)}` : undefined} value={pnl?.expense} delta={growth(pnl?.expense, priorPnl?.expense)} deltaGood="down" status={status} onDrill={() => openDrill("pnl-expense", `Expense — ${periodLabel}`, pnl?.expense)} />
            <div className="mt-auto">
              <StatementRow total label="Profit" hint={priorProfit != null ? `Prior ${formatCurrency(priorProfit)}` : undefined} value={profit} tone={profit < 0 ? "negative" : undefined} delta={growth(profit, priorProfit)} status={status} />
              <SplitBar a={pnl?.income} b={pnl?.expense} aLabel="Income" bLabel="Expense" status={status} />
            </div>
          </StatementPanel>

          <StatementPanel
            title={`Cash flow · ${periodLabel}`}
            basis="Cash"
            explain="Every receipt and payment posted to your bank and further-mode accounts, excluding contra transfers between your own accounts. Net is receipts minus payments for the period. It is not the closing Cash & Bank balance, which also carries the opening balance, transfers, suspense and borrowings."
          >
            <StatementRow label="Receipts" hint="Money in" value={cashFlow?.receipts} status={status} onDrill={() => openDrill("receipts", `Receipts — ${periodLabel}`, cashFlow?.receipts)} />
            <StatementRow label="Payments" hint="Money out" value={cashFlow?.payments} status={status} onDrill={() => openDrill("payments", `Payments — ${periodLabel}`, cashFlow?.payments)} />
            <div className="mt-auto">
              <StatementRow total label="Net for period" value={cashFlow?.balanceLeft} tone={cashFlow?.balanceLeft < 0 ? "negative" : undefined} status={status} />
              <SplitBar a={cashFlow?.receipts} b={cashFlow?.payments} aLabel="Receipts" bLabel="Payments" status={status} />
            </div>
          </StatementPanel>
        </div>

        {/* Trends, attention, breakdowns */}
        <div className="mt-5">
          <DashboardCharts
            expenseByHead={expenseByHead}
            expenseHeadMeta={expenseHeadMeta}
            monthlyTrend={monthlyTrend}
            ageingChartData={ageingChartData}
            batchStatus={batchStatus}
            onDrillExpenseHead={(head, value) => openDrill("pnl-expense", `Expense — ${head}`, value, { head })}
            onDrillAgeing={(kind, bucket, value) =>
              openDrill(kind, `${kind === "payables" ? "Payables" : "Receivables"} — ${bucket}`, value, { bucket })
            }
            basisTag={<BasisTag>Accrual</BasisTag>}
            attention={
              <section className="bg-white rounded-xl border border-gray-200 h-full flex flex-col" aria-label="Needs attention">
                <header className="px-5 pt-4 pb-3 border-b border-gray-100">
                  <h2 className="text-sm font-semibold text-gray-900">Needs attention</h2>
                </header>
                <div className="divide-y divide-gray-100 flex-1">
                  <AttentionRow
                    label="Overdue payables"
                    count={attention?.overduePayables?.count}
                    amount={attention?.overduePayables?.amount}
                    onDrill={() => openDrill("overdue-payables", "Overdue payables", attention?.overduePayables?.amount)}
                  />
                  <AttentionRow
                    label="Overdue receivables"
                    count={attention?.overdueReceivables?.count}
                    amount={attention?.overdueReceivables?.amount}
                    onDrill={() => openDrill("overdue-receivables", "Overdue receivables", attention?.overdueReceivables?.amount)}
                  />
                  <AttentionRow
                    label="Unclassified suspense entries"
                    count={attention?.suspenseCount}
                    onDrill={() => openDrill("suspense", "Unreclassified suspense entries", liabilities?.suspenseTotal)}
                  />
                  <AttentionRow
                    label="Transactions without an account (all time)"
                    count={attention?.unattributed?.count}
                    amount={attention?.unattributed?.amount}
                    onDrill={() => openDrill("unattributed", "Transactions missing account attribution", attention?.unattributed?.amount)}
                  />
                  {batchStatus === "loading" && !attention && (
                    <div className="p-5 space-y-3">
                      {[0, 1, 2].map((i) => <div key={i} className="h-9 bg-gray-100 rounded animate-pulse" />)}
                    </div>
                  )}
                  {attention && !attention.overduePayables?.count && !attention.overdueReceivables?.count &&
                    !attention.suspenseCount && !attention.unattributed?.count && (
                      <p className="text-sm text-gray-500 px-5 py-6">Nothing needs attention right now.</p>
                    )}
                </div>
              </section>
            }
          />
        </div>
      </main>

      {drill && (
        <MetricDrillPanel
          metric={drill.metric}
          label={drill.label}
          cardValue={drill.cardValue}
          head={drill.head}
          bucket={drill.bucket}
          filters={drillFilters}
          onClose={() => setDrill(null)}
        />
      )}
    </div>
  );
}
