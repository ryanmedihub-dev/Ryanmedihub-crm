import Transactions from "@/models/Transactions";
import { accountsSync, accountEntitySync } from "@/lib/masterData";
import { CUTOVER_DATE, ENTITY, tagUsableBy } from "@/lib/entities";
import {
  balanceScopes,
  buildBalanceMatch,
  buildContraUnionStage,
  buildSuspenseUnionStage,
  buildBorrowingUnionStage,
  buildAdvanceUnionStage,
  getOpeningBalances,
  round2,
  TRANSACTION_TO_MOVEMENT,
} from "@/lib/accountBalances";

export const LOAN_ACCOUNTS = ["Bajaj Loan", "Fibe Loan"];

// entity defaults to "ALL" only here — routes must pass sessionEntity(session) explicitly.
export async function getAccountRollup({ filter = "", from = "", to = "", branch = "", accountsParam = "", entity = "ALL" }) {
  const effectiveTo = to || new Date().toISOString();
  const filterAccounts =
    filter === "loans"
      ? LOAN_ACCOUNTS
      : filter === "cash"
        ? accountsSync().filter((a) => !LOAN_ACCOUNTS.includes(a))
        : accountsSync();
  const scopes = balanceScopes(
    accountsParam ? filterAccounts.filter((a) => accountsParam.split(",").includes(a)) : filterAccounts,
    entity,
  );
  const accounts = scopes.flatMap((s) => s.accounts);

  const openingFrom = from || "1970-01-01";
  const movementsFor = (scope) => movementRowsFor({ ...scope, from: openingFrom, to: effectiveTo, branch });

  const [openings, movementRows, late] = await Promise.all([
    getOpeningBalances(accounts, openingFrom, branch || null, entity),
    Promise.all(scopes.map(movementsFor)).then((r) => r.flat()),
    lateRowAccounts({ accounts, entity, to: effectiveTo, branch }),
  ]);

  const byAccount = new Map(movementRows.map((r) => [r._id, r]));
  const rows = accounts.map((account) => {
    const m = byAccount.get(account);
    const opening = round2(openings[account]?.openingBalance || 0);
    const movement = round2(m?.totalIn || 0);
    const settled = round2(m?.totalOut || 0);
    return {
      key: account,
      label: account,
      opening,
      movement,
      settled,
      closing: round2(opening + movement - settled),
      count: m?.count || 0,
    };
  });
  return entity === ENTITY.ALL ? rows : visibleToEntity(rows, entity, { late, to });
}

// Per-account movement totals ({ _id: account, totalIn, totalOut, count }) of one balanceScopes() group.
function movementRowsFor({ entity, accounts, from, to, branch }) {
  const stages = [buildContraUnionStage, buildSuspenseUnionStage, buildBorrowingUnionStage, buildAdvanceUnionStage]
    .map((build) => build({ from, to, branch, entity }))
    .filter(Boolean);
  return Transactions.aggregate([
    { $match: buildBalanceMatch({ accounts, from, to, branch, entity }) },
    TRANSACTION_TO_MOVEMENT,
    ...stages,
    { $match: { account: { $in: accounts } } },
    { $group: { _id: "$account", totalIn: { $sum: "$in" }, totalOut: { $sum: "$out" }, count: { $sum: 1 } } },
  ]);
}

// Other-books accounts holding rows of `entity` dated on/after the cutover (up to `to`) — the
// mis-routed ones. Before the cutover every account was Ryan's, so Ryan's rows on a La Dolce
// account dated earlier are not mis-routed. null = every row counts (La Dolce has no earlier rows).
export async function lateRowAccounts({ accounts, entity, to, branch = "" }) {
  if (entity !== ENTITY.RYAN) return null;
  const other = accounts.filter((a) => !tagUsableBy(accountEntitySync(a), entity));
  const effectiveTo = to || new Date().toISOString();
  if (!other.length || new Date(effectiveTo) < CUTOVER_DATE) return new Set();
  const rows = (await Promise.all(balanceScopes(other, entity).map((s) =>
    movementRowsFor({ ...s, from: CUTOVER_DATE.toISOString(), to: effectiveTo, branch })))).flat();
  return new Set(rows.filter((r) => r.count).map((r) => r._id));
}

// The books see their own + SHARED accounts. An other-books account stays only while it holds
// rows (or a balance) for these books, flagged `otherBooks`; `misrouted` (the UI tag) only when
// those rows include ones dated on/after the cutover (`late`: lateRowAccounts; null = all).
export function visibleToEntity(rows, entity, {
  key = "key",
  active = (r) => r.count || r.opening || r.movement || r.settled || r.closing,
  late = null,
  to = null,
} = {}) {
  // Before the cutover every account was Ryan's: a Ryan view ending before it lists them all, as before.
  if (entity === ENTITY.RYAN && to && new Date(to).getTime() < CUTOVER_DATE.getTime()) return rows;
  return rows.flatMap((r) => {
    if (tagUsableBy(accountEntitySync(r[key]), entity)) return [r];
    return active(r) ? [{ ...r, otherBooks: true, misrouted: late ? late.has(r[key]) : true }] : [];
  });
}

// Can the books read this account? Own / SHARED → yes; other-books → only while it holds their rows.
export async function accountReadableBy(account, entity) {
  if (!accountsSync().includes(account)) return false;
  if (!entity || entity === ENTITY.ALL || tagUsableBy(accountEntitySync(account), entity)) return true;
  const [row] = await getAccountRollup({ accountsParam: account, entity });
  return !!row?.otherBooks;
}
