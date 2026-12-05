import Transactions from "@/models/Transactions";
import { accountsSync, accountEntitySync } from "@/lib/masterData";
import { ENTITY, tagUsableBy } from "@/lib/entities";
import {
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
  const accounts = accountsParam
    ? filterAccounts.filter((a) => accountsParam.split(",").includes(a))
    : filterAccounts;

  const openingFrom = from || "1970-01-01";
  const contraStage = buildContraUnionStage({ from: openingFrom, to: effectiveTo, branch, entity });
  const suspenseStage = buildSuspenseUnionStage({ from: openingFrom, to: effectiveTo, branch, entity });
  const borrowingStage = buildBorrowingUnionStage({ from: openingFrom, to: effectiveTo, branch, entity });
  const advanceStage = buildAdvanceUnionStage({ from: openingFrom, to: effectiveTo, branch, entity });

  const [openings, movementRows] = await Promise.all([
    getOpeningBalances(accounts, openingFrom, branch || null, entity),
    Transactions.aggregate([
      { $match: buildBalanceMatch({ accounts, from: openingFrom, to: effectiveTo, branch, entity }) },
      TRANSACTION_TO_MOVEMENT,
      ...(contraStage ? [contraStage] : []),
      ...(suspenseStage ? [suspenseStage] : []),
      ...(borrowingStage ? [borrowingStage] : []),
      ...(advanceStage ? [advanceStage] : []),
      { $match: { account: { $in: accounts } } },
      {
        $group: {
          _id: "$account",
          totalIn: { $sum: "$in" },
          totalOut: { $sum: "$out" },
          count: { $sum: 1 },
        },
      },
    ]),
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
  return entity === ENTITY.ALL ? rows : visibleToEntity(rows, entity);
}

// The books see their own + SHARED accounts. An other-books account stays only while it holds
// rows for these books (mis-routed), flagged so the UI can tag it; with no rows it is hidden.
export function visibleToEntity(rows, entity, {
  key = "key",
  active = (r) => r.count || r.opening || r.movement || r.settled || r.closing,
} = {}) {
  return rows.flatMap((r) => {
    if (tagUsableBy(accountEntitySync(r[key]), entity)) return [r];
    return active(r) ? [{ ...r, misrouted: true }] : [];
  });
}

// Can the books read this account? Own / SHARED → yes; other-books → only while it holds their rows.
export async function accountReadableBy(account, entity) {
  if (!accountsSync().includes(account)) return false;
  if (!entity || entity === ENTITY.ALL || tagUsableBy(accountEntitySync(account), entity)) return true;
  const [row] = await getAccountRollup({ accountsParam: account, entity });
  return !!row?.misrouted;
}
