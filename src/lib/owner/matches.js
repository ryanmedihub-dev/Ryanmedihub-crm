// The queries behind definitions.js. Server only. Every owner metric filters through these, so a
// figure can't be counted two ways.
import { ENTITY_DATE_FIELD, mergeBranchFilter } from "@/lib/entities";
import { expenseMatch, revenueMatch } from "@/lib/transactionFilters";
import { branchMatch } from "@/lib/owner/filters";
import { dateMatch } from "@/lib/owner/periods";

export const revenueTxnMatch = () => revenueMatch();
export const expenseTxnMatch = () => expenseMatch();
export const NOT_CONSULTED_STATUSES = ["NEW", "NOT_VISITED"];
export const CONVERTED_STATUSES = ["BOOKING_DONE", "SURGERY_BOOKED", "CLOSED"];
export const CONSULTED_STATUS_MATCH = { "ops.status": { $nin: NOT_CONSULTED_STATUSES } };
export const CONVERTED_STATUS_MATCH = { "ops.status": { $in: CONVERTED_STATUSES } };
export const ACTIVE_EMPLOYEE_MATCH = { isactive: true, mergedInto: null };
export { branchMatch };

// Narrows a filter to the active books (RYAN / LADOLCE / ALL).
export const withBooks = (entity, filter, field, collectionKey) =>
  mergeBranchFilter(entity, filter, field, ENTITY_DATE_FIELD[collectionKey]);

// Transactions of a period, branch and books. base: revenueTxnMatch() / expenseTxnMatch().
export const txnMatch = (base, { from, to, branch }, entity) =>
  withBooks(entity, { ...base, ...branchMatch(branch, "branch"), date: dateMatch({ from, to }) }, "branch", "Transactions");
