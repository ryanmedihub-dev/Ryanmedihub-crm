"use client";

import { useEffect, useState } from "react";
import { CalendarCheck, Mail, Loader2 } from "lucide-react";
import CashReconciliation from "@/components/finance/CashReconciliation";
import { useToast } from "@/components/Toast";
import { exportLedgerPage } from "@/lib/finance/ledgerExport";
import { toISTDateKey } from "@/lib/owner/dates";
import DrillDownTable from "@/components/finance/DrillDownTable";
import AccountMultiSelect from "@/components/finance/AccountMultiSelect";
import LedgerScopeBar from "@/components/finance/LedgerScopeBar";
import LedgerExportButton from "@/components/finance/LedgerExportButton";
import LedgerMetrics from "@/components/finance/LedgerMetrics";
import { useLedgerScope } from "@/components/finance/LedgerScopeProvider";

export default function CashBookPage() {
  const { scope, setScope, scopeQS } = useLedgerScope();
  const [accounts, setAccounts] = useState([]);
  const [picked, setPicked] = useState([]);
  const [metrics, setMetrics] = useState(null);
  const [loading, setLoading] = useState(true);
  const toast = useToast();
  const [checkDay, setCheckDay] = useState(""); // IST day being checked; "" = check not run
  const [matched, setMatched] = useState(false);
  const [sending, setSending] = useState(false);

  const checkYesterday = () => {
    setMatched(false);
    setCheckDay(toISTDateKey(Date.now() - 24 * 60 * 60 * 1000));
  };

  const sendReport = async () => {
    setSending(true);
    try {
      const daily = { branch: scope.branch, dateFrom: checkDay, dateTo: checkDay };
      const file = await exportLedgerPage({ pageKey: "cash-book", scope: daily, asBase64: true });
      const res = await fetch("/api/cash-book/email-report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...file, date: checkDay }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Failed to send email");
      toast.success(`Report sent to ${json.to}`);
    } catch (err) {
      toast.error(err.message || "Failed to send email");
    } finally {
      setSending(false);
    }
  };

  const accountsParam = picked.length && picked.length !== accounts.length ? picked.join(",") : "";
  const extraParams = accountsParam ? { accounts: accountsParam } : undefined;

  useEffect(() => {
    const ctrl = new AbortController();
    setLoading(true);
    fetch(`/api/close-book/accounts?filter=cash&${scopeQS(extraParams || {})}`, { signal: ctrl.signal })
      .then((r) => r.json())
      .then((json) => {
        const rows = json.rows || [];
        if (!accounts.length) setAccounts(rows.map((r) => r.label));
        setMetrics({
          opening: rows.reduce((s, r) => s + (r.opening || 0), 0),
          movement: rows.reduce((s, r) => s + (r.movement || 0), 0),
          settled: rows.reduce((s, r) => s + (r.settled || 0), 0),
          closing: rows.reduce((s, r) => s + (r.closing || 0), 0),
        });
      })
      .catch((e) => e.name !== "AbortError" && console.error(e))
      .finally(() => setLoading(false));
    return () => ctrl.abort();
  }, [scopeQS, accountsParam]); 

  return (
    <div className="space-y-4">
      <LedgerScopeBar
        actions={
          <>
            <button
              onClick={checkYesterday}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-gray-200 rounded-xl text-sm font-semibold text-gray-700 shadow-sm hover:bg-gray-50"
            >
              <CalendarCheck className="w-3.5 h-3.5" /> Check Yesterday
            </button>
            {checkDay && matched && (
              <button
                onClick={sendReport}
                disabled={sending}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 rounded-xl text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
              >
                {sending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Mail className="w-3.5 h-3.5" />}
                Send Report
              </button>
            )}
            <LedgerExportButton pageKey="cash-book" extraParams={extraParams} />
          </>
        }
      />
      {checkDay && (
        <div className="space-y-1">
          <p className="text-xs text-gray-500">Yesterday ({checkDay}){scope.branch ? ` · ${scope.branch}` : ""}</p>
          <CashReconciliation from={checkDay} to={checkDay} branch={scope.branch} onResult={setMatched} />
        </div>
      )}
      <LedgerMetrics
        loading={loading}
        items={[
          { label: "Opening", value: metrics?.opening ?? 0 },
          { label: "Money In", value: metrics?.movement ?? 0, tone: "text-emerald-600" },
          { label: "Money Out", value: metrics?.settled ?? 0, tone: "text-rose-600" },
          { label: "Closing", value: metrics?.closing ?? 0 },
        ]}
      />
      {accounts.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <AccountMultiSelect options={accounts} selected={picked} onChange={setPicked} label="Accounts" />
        </div>
      )}
      <DrillDownTable
        levels={2}
        sectionConfig={{
          key: "cash-bank",
          apiBase: "/api/close-book/accounts",
          title: "Cash & Bank",
          columnLabels: {
            opening: "Opening balance",
            movement: "Money in",
            settled: "Money out",
            closing: "Balance",
          },
        }}
        scope={scope}
        onScopeChange={setScope}
        extraParams={extraParams}
      />
    </div>
  );
}
