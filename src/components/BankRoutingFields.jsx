"use client";

import { useEffect, useRef, useState } from "react";
import useMasterData from "@/lib/useMasterData";
import SmartSelect from "@/components/ui/SmartSelect";

export default function BankRoutingFields({
  costType,
  branch,
  transactionCategory,
  method,
  receiptMode,
  furtherMode,
  onChange,
  forEdit = false,
  collapsible = false,
}) {
  const { accountsFor, receiptModes, getBankRoutingDefaults, getExpenseFurtherModeDefault } =
    useMasterData();
  // Only accounts of the selected branch's books (own + shared) are offered.
  const accounts = accountsFor(branch);
  const isExpense = costType === "Expenses";
  const mounted = useRef(false);
  const [showRouting, setShowRouting] = useState(false);

  useEffect(() => {
    const defaults = isExpense
      ? { receiptMode: "", furtherMode: getExpenseFurtherModeDefault(method) }
      : getBankRoutingDefaults(branch, transactionCategory, method);
    // A default that belongs to the other books (e.g. Ryan's Cash Book for a Mumbai expense) is
    // left blank so the user picks one of their own accounts.
    if (defaults.furtherMode && !accounts.includes(defaults.furtherMode)) defaults.furtherMode = "";
    const firstRun = !mounted.current;
    mounted.current = true;

    if (firstRun && (forEdit || receiptMode || furtherMode)) return;

    
    
    
    if (collapsible && !defaults.furtherMode) setShowRouting(true);

    onChange(
      isExpense
        ? { furtherMode: defaults.furtherMode }
        : { receiptMode: defaults.receiptMode, furtherMode: defaults.furtherMode },
    );
  }, [isExpense, branch, transactionCategory, method]);

  const furtherModeField = (
    <div>
      <label className="block text-[13px] font-medium text-gray-700 mb-1.5">
        {isExpense ? "Paid From Account" : "Received In Account"}
      </label>
      <SmartSelect
        value={furtherMode || ""}
        onChange={(e) =>
          onChange(
            isExpense
              ? { furtherMode: e.target.value }
              : { receiptMode, furtherMode: e.target.value },
          )
        }
        className="w-full px-3 py-2 text-sm text-gray-900 bg-white border border-gray-200 rounded-lg hover:border-gray-300 focus:outline-none focus:border-indigo-500 focus:ring-3 focus:ring-indigo-500/15 transition-[border-color,box-shadow] duration-150"
      >
        <option value="">Select account</option>
        {accounts.map((account) => (
          <option key={account} value={account}>
            {account}
          </option>
        ))}
        {furtherMode && !accounts.includes(furtherMode) && (
          <option value={furtherMode}>{furtherMode}</option>
        )}
      </SmartSelect>
    </div>
  );

  const fields = isExpense ? (
    furtherModeField
  ) : (
    <>
      <div>
        <label className="block text-[13px] font-medium text-gray-700 mb-1.5">Receipt Mode</label>
        <SmartSelect
          value={receiptMode || ""}
          onChange={(e) => onChange({ receiptMode: e.target.value, furtherMode })}
          className="w-full px-3 py-2 text-sm text-gray-900 bg-white border border-gray-200 rounded-lg hover:border-gray-300 focus:outline-none focus:border-indigo-500 focus:ring-3 focus:ring-indigo-500/15 transition-[border-color,box-shadow] duration-150"
        >
          <option value="">Select receipt mode</option>
          {receiptModes.map((mode) => (
            <option key={mode} value={mode}>
              {mode}
            </option>
          ))}
          {receiptMode && !receiptModes.includes(receiptMode) && (
            <option value={receiptMode}>{receiptMode}</option>
          )}
        </SmartSelect>
      </div>
      {furtherModeField}
    </>
  );

  if (!collapsible) return fields;

  return (
    <>
      <div className="md:col-span-2">
        <label className="flex items-center gap-2 text-sm font-medium text-gray-700 cursor-pointer">
          <input
            type="checkbox"
            checked={showRouting}
            onChange={(e) => setShowRouting(e.target.checked)}
            className="rounded border-gray-300 text-indigo-600 focus:ring-indigo-500/30"
          />
          {isExpense
            ? "Set paid-from account manually"
            : "Set receipt mode & account manually"}
        </label>
      </div>
      {showRouting && fields}
    </>
  );
}
