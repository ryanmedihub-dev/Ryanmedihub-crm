// Request-level checks that run before an entryCore writer: back-date guard, branch, books
// (entity) of the entry and its account, period lock, and the received-in account. Used by the
// transactions/*/create routes and by runGuards — one copy, so they can't drift apart.
// Each returns null when allowed, else { error, status, periodLocked?, body? }. `body` is set
// only by the back-date guard, whose JSON is sent as it is.
import { ALL_BRANCHES } from "@/lib/branches";
import { backDateGuard } from "@/lib/backDateGuard";
import { accountDenied, writeDenied } from "@/lib/entityContext";
import { checkPeriodLock } from "@/lib/periodLock";
import { nonCashMethodsSync } from "@/lib/masterData";

export function backDateDenied(session, date) {
  const guard = backDateGuard(session.user.role, date);
  return guard ? { error: guard.body.error, status: guard.status, body: guard.body } : null;
}

export function branchDenied(branch) {
  return branch && ALL_BRANCHES.includes(branch) ? null : { error: "Branch is required", status: 400 };
}

// row: { branch, date, payableId?, receivableId? } — its books (entities.js entityOfRow).
export function booksDenied(session, row, ...accounts) {
  const entityError = writeDenied(session, row);
  if (entityError) return { error: entityError, status: 403 };
  const accountError = accounts.map((a) => accountDenied(a, row)).find(Boolean);
  return accountError ? { error: accountError, status: 400 } : null;
}

export async function periodDenied({ furtherMode, date, branch }) {
  const error = await checkPeriodLock({ furtherMode, date: date || new Date(), branch });
  return error ? { error, status: 423, periodLocked: true } : null;
}

export function accountMissing({ furtherMode, method }) {
  if (furtherMode || nonCashMethodsSync().includes(method)) return null;
  return { error: "Account (received-in account) is required", status: 400 };
}

export async function preflightRevenue({ session, payload }) {
  const { date, furtherMode, method } = payload;
  const branch = payload.branch || session.user.branch;
  return (
    backDateDenied(session, date) ||
    branchDenied(branch) ||
    booksDenied(session, { branch, date: date ? new Date(date) : new Date() }, furtherMode) ||
    (await periodDenied({ furtherMode, date, branch })) ||
    accountMissing({ furtherMode, method })
  );
}

export async function preflightExpense({ session, payload }) {
  const { date, furtherMode, payableId } = payload;
  const branch = payload.branch || session.user.branch;
  return (
    backDateDenied(session, date) ||
    // payableId: a payment against a legacy (pre-cutover) Mumbai payable is Ryan's (entities.js).
    booksDenied(session, { branch, date: date ? new Date(date) : new Date(), payableId }, furtherMode) ||
    (await periodDenied({ furtherMode, date, branch }))
  );
}
