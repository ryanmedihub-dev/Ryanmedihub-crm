"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { formatCurrency } from "@/lib/financeUI";
import { ENTITY_HEADER } from "@/lib/entities";

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

const TILE_TONES = {
  gray: "text-gray-900",
  emerald: "text-emerald-700",
  rose: "text-rose-700",
  sky: "text-sky-700",
  amber: "text-amber-700",
  violet: "text-indigo-700",
  teal: "text-teal-700",
};

function Tile({ label, value, tone = "gray" }) {
  return (
    <div className="flex-1 min-w-[132px] bg-white px-4 py-3">
      <p className="text-xs text-gray-500 truncate">{label}</p>
      <p className={`mt-1 text-sm font-semibold tabular-nums whitespace-nowrap ${value < 0 ? "text-rose-700" : "text-gray-900"}`}>{formatCurrency(value)}</p>
    </div>
  );
}

// entity: read that company's books (ENTITY_HEADER) instead of the books switcher's.
export default function CashReconciliation({ from, to, branch, entity, onResult }) {
  const [recon, setRecon] = useState(null);
  const [receiptsTotal, setReceiptsTotal] = useState(null);
  const [paymentsTotal, setPaymentsTotal] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    const reconP = new URLSearchParams({ from, to });
    const groupedP = new URLSearchParams({ level: "1", from, to });
    if (branch) {
      reconP.set("branch", branch);
      groupedP.set("branch", branch);
    }
    const init = entity ? { headers: { [ENTITY_HEADER]: entity } } : undefined;
    Promise.all([
      fetch(`/api/receipts-payments/reconciliation?${reconP}`, init).then((r) => r.json()),
      fetch(`/api/receipts/grouped?${groupedP}`, init).then((r) => r.json()),
      fetch(`/api/payments/grouped?${groupedP}`, init).then((r) => r.json()),
    ])
      .then(([r, receipts, payments]) => {
        setRecon(r.success ? r : null);
        setReceiptsTotal((receipts.rows || []).reduce((s, x) => s + (x.movement || 0), 0));
        setPaymentsTotal((payments.rows || []).reduce((s, x) => s + (x.movement || 0), 0));
      })
      .catch(() => setRecon(null))
      .finally(() => setLoading(false));
  }, [from, to, branch, entity]);

  // Receipts / payments include Bajaj / Fibe; opening / closing are cash accounts only.
  const loanNet = recon ? round2((recon.loanReceipts || 0) - (recon.loanPayments || 0)) : 0;
  const expected =
    recon && receiptsTotal !== null && paymentsTotal !== null
      ? (
          recon.opening +
            receiptsTotal -
            paymentsTotal +
            recon.contraNet +
            recon.suspenseNet +
            (recon.borrowingNet || 0) +
            (recon.advanceNet || 0) -
            loanNet,
        )
      : null;
  // Compare before rounding: a few stored amounts carry sub-paisa fractions, and rounding
  // `expected` first turned a 0.005 difference into "Off by ₹0.01".
  const rawDelta = recon && expected !== null ? expected - recon.closing : 0;
  const delta = round2(rawDelta);
  const matches = recon && Math.abs(rawDelta) < 0.01;
  useEffect(() => {
    if (!loading) onResult?.(Boolean(matches));
  }, [loading, matches, onResult]);

  return (
    <div className="bg-white rounded-xl border border-gray-200 p-5 space-y-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <span className="text-xs font-medium text-gray-400">Cash Reconciliation</span>
        {!loading && recon && (
          matches ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-semibold">
              <CheckCircle2 className="w-3.5 h-3.5" /> Matches Close Book
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-50 text-amber-700 text-xs font-semibold">
              <AlertTriangle className="w-3.5 h-3.5" /> Off by {formatCurrency(Math.abs(delta))}
            </span>
          )
        )}
      </div>

      {loading ? (
        <div className="flex flex-wrap gap-2">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="flex-1 min-w-[126px] h-14 bg-gray-50 rounded-xl animate-pulse" />
          ))}
        </div>
      ) : recon ? (
        <>
          <div className="flex flex-wrap gap-px bg-gray-200 border border-gray-200 rounded-lg overflow-hidden">
            <Tile label="Opening" value={recon.opening} />
            <Tile label="+ Receipts" value={receiptsTotal} tone="emerald" />
            <Tile label="− Payments" value={paymentsTotal} tone="rose" />
            {recon.contraNet !== 0 && <Tile label="± Contra" value={recon.contraNet} tone="sky" />}
            {recon.suspenseNet !== 0 && <Tile label="± Suspense" value={recon.suspenseNet} tone="amber" />}
            {recon.borrowingNet !== 0 && <Tile label="± Borrowing" value={recon.borrowingNet} tone="violet" />}
            {recon.advanceNet !== 0 && <Tile label="± Advance" value={recon.advanceNet} tone="teal" />}
            {loanNet !== 0 && (
              <Tile label={recon.loanIsInterCompany ? "± Due from Ryan (Bajaj / Fibe)" : "± Loan a/c (Bajaj / Fibe)"} value={-loanNet} tone="violet" />
            )}
            <Tile label="= Closing" value={recon.closing} />
          </div>
          {!matches && (
            <Link
              href="/admin/transactions?furtherMode=__UNTRACKED__"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 hover:text-amber-800"
            >
              <AlertTriangle className="w-3.5 h-3.5" /> Review untracked transactions
            </Link>
          )}
        </>
      ) : (
        <p className="text-sm text-gray-400">Reconciliation unavailable.</p>
      )}
    </div>
  );
}
