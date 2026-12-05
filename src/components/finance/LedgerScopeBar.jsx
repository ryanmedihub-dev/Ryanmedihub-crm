"use client";

import useBooksBranches from "@/lib/useBooksBranches";
import DebouncedDateInput from "@/components/finance/DebouncedDateInput";
import { useLedgerScope } from "@/components/finance/LedgerScopeProvider";
import SmartSelect from "@/components/ui/SmartSelect";

export default function LedgerScopeBar({ actions = null }) {
  const { scope, setScope, asOfLabel } = useLedgerScope();
  const booksBranches = useBooksBranches(); // finance filter: active books' branches only
  const dirty = scope.branch || scope.dateFrom || scope.dateTo;

  return (
    <div className="sticky top-0 z-10 -mx-4 sm:-mx-6 lg:-mx-8 px-4 sm:px-6 lg:px-8 py-3 bg-gray-50 border-b border-gray-200">
      <div className="flex flex-wrap items-center gap-2">
        <SmartSelect
          value={scope.branch}
          onChange={(e) => setScope({ branch: e.target.value })}
          className="h-9 px-3 border border-gray-200 rounded-lg text-sm bg-white hover:border-gray-300 transition-colors"
        >
          <option value="">All branches</option>
          {booksBranches.map((b) => (
            <option key={b} value={b}>{b}</option>
          ))}
        </SmartSelect>
        <DebouncedDateInput
          value={scope.dateFrom}
          onCommit={(v) => setScope({ dateFrom: v })}
          className="h-9 px-3 border border-gray-200 rounded-lg text-sm bg-white hover:border-gray-300 transition-colors"
        />
        <span className="text-xs text-gray-400">to</span>
        <DebouncedDateInput
          value={scope.dateTo}
          onCommit={(v) => setScope({ dateTo: v })}
          className="h-9 px-3 border border-gray-200 rounded-lg text-sm bg-white hover:border-gray-300 transition-colors"
        />
        {dirty ? (
          <button
            onClick={() => setScope({ branch: "", dateFrom: "", dateTo: "" })}
            className="text-xs font-medium text-indigo-700 hover:text-indigo-800"
          >
            Clear filters
          </button>
        ) : null}
        <span className="text-xs text-gray-400 hidden sm:inline">{asOfLabel}</span>
        {actions ? <div className="ml-auto flex items-center gap-2">{actions}</div> : null}
      </div>
    </div>
  );
}
