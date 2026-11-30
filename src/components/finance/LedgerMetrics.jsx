"use client";

import { formatCurrency } from "@/lib/financeUI";
import { useLedgerScope } from "@/components/finance/LedgerScopeProvider";

export default function LedgerMetrics({ items, loading = false }) {
  const { asOfLabel } = useLedgerScope();
  return (
    <div>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-px bg-gray-200 border border-gray-200 rounded-xl overflow-hidden">
        {items.map((it) => (
          <div key={it.label} className="bg-white px-5 py-4">
            <p className="text-[13px] text-gray-500">{it.label}</p>
            {loading ? (
              <div className="h-6 w-20 bg-gray-100 rounded animate-pulse mt-1.5" />
            ) : (
              <p className={`text-xl font-semibold mt-1.5 ${it.tone?.includes("rose") || it.tone?.includes("red") ? it.tone : "text-gray-900"} tracking-tight tabular-nums`}>
                {typeof it.value === "number" ? formatCurrency(it.value) : it.value}
              </p>
            )}
          </div>
        ))}
      </div>
      <p className="text-xs text-gray-400 mt-2">{asOfLabel}</p>
    </div>
  );
}
