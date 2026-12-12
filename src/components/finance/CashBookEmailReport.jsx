"use client";

import { useState } from "react";
import { CalendarCheck, Mail, Loader2 } from "lucide-react";
import CashReconciliation from "@/components/finance/CashReconciliation";
import { useToast } from "@/components/Toast";
import { exportLedgerPage } from "@/lib/finance/ledgerExport";
import { toISTDateKey } from "@/lib/owner/dates";

// "Check Yesterday" runs the cash reconciliation for the previous IST day; once it matches,
// "Send Report" mails that day's Cash Book Excel (see /api/cash-book/email-report).
export default function CashBookEmailReport({ branch = "" }) {
  const toast = useToast();
  const [checkDay, setCheckDay] = useState(""); // "" = check not run
  const [matched, setMatched] = useState(false);
  const [sending, setSending] = useState(false);

  const checkYesterday = () => {
    setMatched(false);
    setCheckDay(toISTDateKey(Date.now() - 24 * 60 * 60 * 1000));
  };

  const sendReport = async () => {
    setSending(true);
    try {
      const scope = { branch, dateFrom: checkDay, dateTo: checkDay };
      const file = await exportLedgerPage({ pageKey: "cash-book", scope, asBase64: true });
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

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <button
          onClick={checkYesterday}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-gray-200 rounded-xl text-sm font-semibold text-gray-700 shadow-sm hover:bg-gray-50"
        >
          <CalendarCheck className="w-3.5 h-3.5" /> Check Yesterday&apos;s Cash Book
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
        {checkDay && (
          <span className="text-xs text-gray-500">
            Yesterday ({checkDay}){branch ? ` · ${branch}` : " · All branches"}
          </span>
        )}
      </div>
      {checkDay && <CashReconciliation from={checkDay} to={checkDay} branch={branch} onResult={setMatched} />}
    </div>
  );
}
