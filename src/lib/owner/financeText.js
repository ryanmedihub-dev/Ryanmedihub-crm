// Words for ledger rows, shared by the owner ledger page and its download. Same as the admin close
// book (describeRow and the Type column of its ledger download).
export const ledgerType = (r) => (r.isSuspense ? "Suspense" : r.isContra ? "Contra" : r.isBorrowing ? "Borrowing" : r.isAdvance ? "Advance" : r.costType === "Revenue" ? "Revenue" : "Expense");

export function describeLedgerRow(r) {
  if (r.isSuspense) return [r.direction === "OUT" ? "Unexplained debit" : "Unexplained credit", r.reference, r.remarks].filter(Boolean).join(" · ");
  if (r.isContra) return [r.toAccount === r.account ? `Transfer in from ${r.fromAccount}` : `Transfer out to ${r.toAccount}`, r.reference, r.remarks].filter(Boolean).join(" · ");
  const head = r.costType === "Revenue"
    ? [r.transactionCategory || "Revenue", r.procedure, r.patientName].filter(Boolean).join(" · ")
    : [r.expense || "Expense", r.expenseType].filter(Boolean).join(" · ");
  return [head, r.remarks].filter(Boolean).join(" · ");
}
