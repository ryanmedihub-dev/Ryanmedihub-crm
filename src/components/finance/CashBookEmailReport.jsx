"use client";

import { useState } from "react";
import { useSession } from "next-auth/react";
import { Segmented } from "@/components/reports/FilterBar";
import { ENTITIES, entityOfBranch, isMultiEntityUser, parseEntity } from "@/lib/entities";
import { CalendarCheck, Mail, Loader2 } from "lucide-react";
import CashReconciliation from "@/components/finance/CashReconciliation";
import { useToast } from "@/components/Toast";
import { exportLedgerPage } from "@/lib/finance/ledgerExport";
import { toISTDateKey } from "@/lib/owner/dates";

const COMPANIES = [
  { value: "RYAN", label: ENTITIES.RYAN.label },
  { value: "LADOLCE", label: ENTITIES.LADOLCE.label },
];

// "Check Yesterday" runs the cash reconciliation for the previous IST day on the chosen company's
// books; once it matches, "Send Report" mails that day's Cash Book Excel (/api/cash-book/email-report).
export default function CashBookEmailReport({ branch: pageBranch = "" }) {
  const toast = useToast();
  const { data: session } = useSession();
  const canPick = isMultiEntityUser(session?.user);
  const [picked, setPicked] = useState("RYAN");
  // Fixed-entity users only ever get their own books (the server ignores the header for them).
  const company = canPick ? picked : parseEntity(session?.user?.entity) || "RYAN";
  // A branch filter from the other company would leave the report empty: drop it.
  const branch = pageBranch && entityOfBranch(pageBranch) === company ? pageBranch : "";
  const [checkDay, setCheckDay] = useState(""); // "" = check not run
  const [matched, setMatched] = useState(false);
  const [sending, setSending] = useState(false);

  const pickCompany = (next) => {
    setPicked(next);
    setCheckDay("");
    setMatched(false);
  };

  const checkYesterday = () => {
    setMatched(false);
    setCheckDay(toISTDateKey(Date.now() - 24 * 60 * 60 * 1000));
  };

  const sendReport = async () => {
    setSending(true);
    try {
      const scope = { branch, dateFrom: checkDay, dateTo: checkDay };
      const file = await exportLedgerPage({ pageKey: "cash-book", scope, asBase64: true, entity: company });
      const res = await fetch("/api/cash-book/email-report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...file, date: checkDay, company: ENTITIES[company].label }),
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
        {canPick && <Segmented label="Company" options={COMPANIES} value={picked} onChange={pickCompany} />}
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
            {ENTITIES[company].label} · Yesterday ({checkDay}){branch ? ` · ${branch}` : " · All branches"}
          </span>
        )}
      </div>
      {checkDay && <CashReconciliation from={checkDay} to={checkDay} branch={branch} entity={company} onResult={setMatched} />}
    </div>
  );
}
