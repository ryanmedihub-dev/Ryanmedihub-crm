// Inter-company balance from Bajaj / Fibe (LADOLCE_USABLE_RYAN_ACCOUNTS): Ryan's accounts that
// also take Mumbai (La Dolce) money. Computed, never stored: every Mumbai-branch row posted to
// them, receipts minus payments, all time up to the as-of date.
//   La Dolce books → asset "Due from Ryan (Bajaj/Fibe)"
//   Ryan books     → liability "Due to La Dolce (Bajaj/Fibe)", same amount
//   Combined       → the two net to 0, so no line.
import Transactions from "@/models/Transactions";
import {
  buildAdvanceMatch, buildBalanceMatch, buildBorrowingMatch, buildContraMatch, buildSuspenseMatch, round2,
} from "@/lib/accountBalances";
import { ENTITY, LADOLCE_BRANCHES, LADOLCE_USABLE_RYAN_ACCOUNTS as LOANS } from "@/lib/entities";

export const INTER_COMPANY = {
  LADOLCE: { side: "asset", label: "Due from Ryan (Bajaj/Fibe)" },
  RYAN: { side: "liability", label: "Due to La Dolce (Bajaj/Fibe)" },
};

// One row per Mumbai movement on Bajaj / Fibe: { date, account, amount (+ in / − out), kind, … }.
// Match builders (not the single-account ones) so the La Dolce filter applies as-is. `to` is read
// like the balance functions read it (new Date(to)), so the due matches the balances beside it.
function rowsPipeline(to) {
  const range = { to: to || new Date().toISOString(), entity: ENTITY.LADOLCE };
  const signed = (inExpr) => ({ $cond: [inExpr, "$amount", { $multiply: ["$amount", -1] }] });
  const union = (coll, match, project) => ({ $unionWith: { coll, pipeline: [{ $match: match }, ...project] } });
  const directional = (coll, match, kind) =>
    union(coll, { ...match, account: { $in: LOANS } }, [
      { $project: { date: 1, branch: 1, account: 1, narration: { $ifNull: ["$remarks", "$reference"] }, kind: { $literal: kind }, amount: signed({ $ne: ["$direction", "OUT"] }) } },
    ]);
  return [
    { $match: buildBalanceMatch({ accounts: LOANS, ...range }) },
    {
      $project: {
        date: 1, branch: 1, account: "$furtherMode", method: 1, kind: { $literal: "TX" },
        narration: { $ifNull: ["$remarks", { $ifNull: ["$patientName", { $ifNull: ["$expense", "$transactionCategory"] }] }] },
        amount: signed({ $eq: ["$costType", "Revenue"] }),
      },
    },
    // Contra: one row per leg that touches Bajaj / Fibe.
    union("accounttransfers", { ...buildContraMatch(range), $or: [{ fromAccount: { $in: LOANS } }, { toAccount: { $in: LOANS } }] }, [
      { $project: { date: 1, branch: 1, remarks: 1, legs: [{ account: "$fromAccount", amount: { $multiply: ["$amount", -1] } }, { account: "$toAccount", amount: "$amount" }] } },
      { $unwind: "$legs" },
      { $match: { "legs.account": { $in: LOANS } } },
      { $project: { date: 1, branch: 1, account: "$legs.account", amount: "$legs.amount", narration: "$remarks", kind: { $literal: "CONTRA" } } },
    ]),
    directional("suspenseentries", buildSuspenseMatch(range), "SUSPENSE"),
    directional("borrowings", buildBorrowingMatch(range), "BORROWING"),
    directional("advances", buildAdvanceMatch(range), "ADVANCE"),
  ];
}

// Branch filter: the due exists only for La Dolce's branches (none when a Ryan branch is picked).
const noneFor = (branch) => !!branch && !LADOLCE_BRANCHES.includes(branch);

export async function getInterCompanyDue({ to, branch } = {}) {
  if (noneFor(branch)) return { amount: 0, count: 0 };
  const [agg] = await Transactions.aggregate([...rowsPipeline(to), { $group: { _id: null, amount: { $sum: "$amount" }, count: { $sum: 1 } } }]);
  return { amount: round2(agg?.amount || 0), count: agg?.count || 0 };
}

export async function listInterCompanyRows({ to, branch, skip = 0, limit = 50 } = {}) {
  if (noneFor(branch)) return { rows: [], count: 0, total: 0 };
  const [res] = await Transactions.aggregate([
    ...rowsPipeline(to),
    {
      $facet: {
        rows: [{ $sort: { date: -1, _id: -1 } }, { $skip: skip }, { $limit: limit }],
        totals: [{ $group: { _id: null, total: { $sum: "$amount" }, count: { $sum: 1 } } }],
      },
    },
  ]);
  return { rows: res?.rows || [], count: res?.totals?.[0]?.count || 0, total: round2(res?.totals?.[0]?.total || 0) };
}

// The line a set of books shows (null for Combined, where it nets out).
export function interCompanyLine(entity, due) {
  const def = INTER_COMPANY[entity];
  return def ? { ...def, amount: due.amount, count: due.count } : null;
}
