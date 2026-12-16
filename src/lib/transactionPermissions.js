// Who may create, edit or delete a transaction. The API routes are the real guard; the list pages
// use the same function to hide buttons. Client-safe: no mongoose, next-auth or next/headers.
// Books (Ryan / La Dolce), the period lock and the back-date guard are separate checks.
import { branchInScope } from "./branches.js";

export { branchInScope };

export const TXN_WRITE_ROLES = {
  full: ["admin", "super-admin"],
  scoped: ["sales", "reception", "collab", "stock"],
};

const SCOPED_GIVER_TYPES = ["VENDOR", "MANUAL"];

// action: "create" | "update" | "delete". row: the stored row (create: the new one).
// next: the edited values (update). Returns null when allowed, else the reason.
export function canWriteTransaction(user, action, row, next = {}) {
  if (TXN_WRITE_ROLES.full.includes(user?.role)) return null;
  if (!TXN_WRITE_ROLES.scoped.includes(user?.role)) return `Your role can't ${action} transactions.`;

  // A new row without a branch falls back to the user's own (preflight.js validates it).
  const branches = action === "create" && !row?.branch ? [] : [row?.branch];
  if (next?.branch) branches.push(next.branch);
  if (branches.some((branch) => !branchInScope(user, branch))) {
    return `You can only ${action} transactions of your own branch.`;
  }

  if (row?.payableId || row?.isSettlement || next?.payableId || next?.isSettlement) {
    return "Only an admin can record, edit or delete a settlement of a payable or receivable.";
  }
  if (row?.reversalOf || row?.isReversed) {
    return "Only an admin can edit or delete a reversed transaction or its reversal.";
  }
  if (action === "create" && row?.transactionCategory === "EXPENSE" && !SCOPED_GIVER_TYPES.includes(row.expenseGiver?.type)) {
    return "Your role can only record expenses paid to a vendor or a payee entered by hand.";
  }
  return null;
}

// 403 body. The routes answer with either `error` or `message`, so it carries both.
export const writeForbidden = (reason) => ({ success: false, error: reason, message: reason });
