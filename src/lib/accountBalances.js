import AccountPeriod, { periodEntityMatch } from "@/models/AccountPeriod";
import { accountsSync, nonCashMethodsSync } from "@/lib/masterData";
import { ENTITY_DATE_FIELD, NO_ROWS, accountRowsEntity, mergeBranchFilter } from "@/lib/entities";

// Every builder / movement / balance function takes `entity` (RYAN | LADOLCE | ALL). It
// defaults to "ALL" only here — routes must always pass sessionEntity(session) explicitly.
// Single-account balance / ledger functions map `entity` through accountRowsEntity (Bajaj / Fibe:
// every branch for Ryan, none for La Dolce); multi-account callers group with balanceScopes().
export const APPROVAL_EXCLUDED = ["PENDING", "REJECTED"];

// [{ entity, accounts }] — accounts grouped by the branch filter their balance rows use; accounts
// La Dolce doesn't hold (NO_ROWS) are dropped. Run one movement pipeline per group.
export function balanceScopes(accounts, entity) {
  const groups = new Map();
  for (const a of accounts) {
    const e = accountRowsEntity(a, entity);
    if (e !== NO_ROWS) groups.set(e, [...(groups.get(e) || []), a]);
  }
  return [...groups].map(([e, accs]) => ({ entity: e, accounts: accs }));
}

export function buildBalanceMatch({
  account,
  accounts,
  from,
  to,
  transactionCategory,
  method,
  branch,
  entity = "ALL",
} = {}) {
  const match = {
    approvalStatus: { $nin: APPROVAL_EXCLUDED },
    method: { $nin: nonCashMethodsSync() },
  };

  if (account) match.furtherMode = account;
  else match.furtherMode = { $in: accounts || accountsSync() };

  if (from || to) {
    match.date = {};
    if (from) match.date.$gte = new Date(from);
    if (to) match.date.$lte = new Date(to);
  }

  if (transactionCategory) match.transactionCategory = transactionCategory;
  if (method) {
    if (nonCashMethodsSync().includes(method)) {
      match.method = { $in: [], $nin: nonCashMethodsSync() };
    } else {
      match.method = method;
    }
  }
  if (branch) match.branch = branch;

  return mergeBranchFilter(account ? accountRowsEntity(account, entity) : entity, match);
}

export const SIGNED_AMOUNT = {
  $cond: [{ $eq: ["$costType", "Revenue"] }, "$amount", { $multiply: ["$amount", -1] }],
};

export function buildContraMatch({ from, to, branch, entity = "ALL" } = {}) {
  const match = { isCancelled: { $ne: true } };
  if (branch) match.branch = branch;
  if (from || to) {
    match.date = {};
    if (from) match.date.$gte = new Date(from);
    if (to) match.date.$lte = new Date(to);
  }
  return mergeBranchFilter(entity, match);
}

export function buildContraUnionStage({ from, to, branch, entity = "ALL", collectionName = "accounttransfers" } = {}) {
  return {
    $unionWith: {
      coll: collectionName,
      pipeline: [
        { $match: buildContraMatch({ from, to, branch, entity }) },
        {
          $project: {
            rows: [
              { account: "$fromAccount", in: 0, out: "$amount", isContra: true },
              { account: "$toAccount", in: "$amount", out: 0, isContra: true },
            ],
          },
        },
        { $unwind: "$rows" },
        { $replaceRoot: { newRoot: "$rows" } },
      ],
    },
  };
}

// The *LedgerUnionStage builders take one balanceScopes() group: `accounts` plus the group's entity.
// Each row carries its `account`; a contra between two of the accounts gives one row per side.
export function buildContraLedgerUnionStage({
  accounts,
  from,
  to,
  branch,
  entity = "ALL",
  transactionCategory,
  method,
  collectionName = "accounttransfers",
} = {}) {
  if (transactionCategory || method) return null;

  return {
    $unionWith: {
      coll: collectionName,
      pipeline: [
        {
          $match: {
            ...buildContraMatch({ from, to, branch, entity }),
            $or: [{ fromAccount: { $in: accounts } }, { toAccount: { $in: accounts } }],
          },
        },
        { $addFields: { account: ["$fromAccount", "$toAccount"] } },
        { $unwind: "$account" },
        { $match: { account: { $in: accounts } } },
        {
          $project: {
            account: 1,
            date: 1,
            amount: 1,
            reference: 1,
            remarks: 1,
            fromAccount: 1,
            toAccount: 1,
            isContra: { $literal: true },
            sourceKind: { $literal: "CONTRA" },
            signedAmount: {
              $cond: [
                { $eq: ["$toAccount", "$account"] },
                "$amount",
                { $multiply: ["$amount", -1] },
              ],
            },
          },
        },
      ],
    },
  };
}

export function buildSuspenseMatch({ from, to, branch, entity = "ALL" } = {}) {
  const match = { isResolved: { $ne: true }, isCancelled: { $ne: true } };
  if (branch) match.branch = branch;
  if (from || to) {
    match.date = {};
    if (from) match.date.$gte = new Date(from);
    if (to) match.date.$lte = new Date(to);
  }
  return mergeBranchFilter(entity, match);
}

export function buildSuspenseUnionStage({ from, to, branch, entity = "ALL", collectionName = "suspenseentries" } = {}) {
  return {
    $unionWith: {
      coll: collectionName,
      pipeline: [
        { $match: buildSuspenseMatch({ from, to, branch, entity }) },
        {
          $project: {
            account: "$account",
            in: { $cond: [{ $eq: ["$direction", "OUT"] }, 0, "$amount"] },
            out: { $cond: [{ $eq: ["$direction", "OUT"] }, "$amount", 0] },
            isContra: { $literal: false },
            isSuspense: { $literal: true },
          },
        },
      ],
    },
  };
}

export function buildSuspenseLedgerUnionStage({
  accounts,
  from,
  to,
  branch,
  entity = "ALL",
  transactionCategory,
  method,
  collectionName = "suspenseentries",
} = {}) {
  if (transactionCategory || method) return null;

  return {
    $unionWith: {
      coll: collectionName,
      pipeline: [
        { $match: { ...buildSuspenseMatch({ from, to, branch, entity }), account: { $in: accounts } } },
        {
          $project: {
            account: 1,
            date: 1,
            amount: 1,
            reference: 1,
            remarks: 1,
            direction: 1,
            branch: 1,
            isSuspense: { $literal: true },
            isContra: { $literal: false },
            sourceKind: { $literal: "SUSPENSE" },
            signedAmount: {
              $cond: [{ $eq: ["$direction", "OUT"] }, { $multiply: ["$amount", -1] }, "$amount"],
            },
          },
        },
      ],
    },
  };
}

export function buildBorrowingMatch({ from, to, branch, entity = "ALL" } = {}) {
  const match = { isCancelled: { $ne: true } };
  if (branch) match.branch = branch;
  if (from || to) {
    match.date = {};
    if (from) match.date.$gte = new Date(from);
    if (to) match.date.$lte = new Date(to);
  }
  return mergeBranchFilter(entity, match);
}

export function buildBorrowingUnionStage({ from, to, branch, entity = "ALL", collectionName = "borrowings" } = {}) {
  return {
    $unionWith: {
      coll: collectionName,
      pipeline: [
        { $match: buildBorrowingMatch({ from, to, branch, entity }) },
        {
          $project: {
            account: "$account",
            in: { $cond: [{ $eq: ["$direction", "OUT"] }, 0, "$amount"] },
            out: { $cond: [{ $eq: ["$direction", "OUT"] }, "$amount", 0] },
            isContra: { $literal: false },
            isBorrowing: { $literal: true },
          },
        },
      ],
    },
  };
}

export function buildBorrowingLedgerUnionStage({
  accounts,
  from,
  to,
  branch,
  entity = "ALL",
  transactionCategory,
  method,
  collectionName = "borrowings",
} = {}) {
  if (transactionCategory || method) return null;

  return {
    $unionWith: {
      coll: collectionName,
      pipeline: [
        { $match: { ...buildBorrowingMatch({ from, to, branch, entity }), account: { $in: accounts } } },
        {
          $project: {
            account: 1,
            date: 1,
            amount: 1,
            reference: 1,
            remarks: 1,
            direction: 1,
            branch: 1,
            payableId: 1,
            isSuspense: { $literal: false },
            isContra: { $literal: false },
            isBorrowing: { $literal: true },
            sourceKind: { $literal: "BORROWING" },
            signedAmount: {
              $cond: [{ $eq: ["$direction", "OUT"] }, { $multiply: ["$amount", -1] }, "$amount"],
            },
          },
        },
      ],
    },
  };
}

export async function computeBorrowingMovements(account, from, to, session = null, branch = null, entity = "ALL") {
  entity = accountRowsEntity(account, entity);
  const { default: Borrowing } = await import("@/models/Borrowing");

  const [agg] = await Borrowing.aggregate([
    { $match: { ...buildBorrowingMatch({ from, to, branch, entity }), account } },
    {
      $group: {
        _id: null,
        totalIn: { $sum: { $cond: [{ $eq: ["$direction", "OUT"] }, 0, "$amount"] } },
        totalOut: { $sum: { $cond: [{ $eq: ["$direction", "OUT"] }, "$amount", 0] } },
        borrowingCount: { $sum: 1 },
      },
    },
  ]).session(session);

  return {
    totalIn: round2(agg?.totalIn || 0),
    totalOut: round2(agg?.totalOut || 0),
    borrowingCount: agg?.borrowingCount || 0,
  };
}

export function buildAdvanceMatch({ from, to, branch, entity = "ALL" } = {}) {
  const match = { isCancelled: { $ne: true } };
  if (branch) match.branch = branch;
  if (from || to) {
    match.date = {};
    if (from) match.date.$gte = new Date(from);
    if (to) match.date.$lte = new Date(to);
  }
  return mergeBranchFilter(entity, match);
}

export function buildAdvanceUnionStage({ from, to, branch, entity = "ALL", collectionName = "advances" } = {}) {
  return {
    $unionWith: {
      coll: collectionName,
      pipeline: [
        { $match: buildAdvanceMatch({ from, to, branch, entity }) },
        {
          $project: {
            account: "$account",
            in: { $cond: [{ $eq: ["$direction", "OUT"] }, 0, "$amount"] },
            out: { $cond: [{ $eq: ["$direction", "OUT"] }, "$amount", 0] },
            isContra: { $literal: false },
            isAdvance: { $literal: true },
          },
        },
      ],
    },
  };
}

export function buildAdvanceLedgerUnionStage({
  accounts,
  from,
  to,
  branch,
  entity = "ALL",
  transactionCategory,
  method,
  collectionName = "advances",
} = {}) {
  if (transactionCategory || method) return null;

  return {
    $unionWith: {
      coll: collectionName,
      pipeline: [
        { $match: { ...buildAdvanceMatch({ from, to, branch, entity }), account: { $in: accounts } } },
        {
          $project: {
            account: 1,
            date: 1,
            amount: 1,
            reference: 1,
            remarks: 1,
            direction: 1,
            branch: 1,
            receivableId: 1,
            isSuspense: { $literal: false },
            isContra: { $literal: false },
            isAdvance: { $literal: true },
            sourceKind: { $literal: "ADVANCE" },
            signedAmount: {
              $cond: [{ $eq: ["$direction", "OUT"] }, { $multiply: ["$amount", -1] }, "$amount"],
            },
          },
        },
      ],
    },
  };
}

export async function computeAdvanceMovements(account, from, to, session = null, branch = null, entity = "ALL") {
  entity = accountRowsEntity(account, entity);
  const { default: Advance } = await import("@/models/Advance");

  const [agg] = await Advance.aggregate([
    { $match: { ...buildAdvanceMatch({ from, to, branch, entity }), account } },
    {
      $group: {
        _id: null,
        totalIn: { $sum: { $cond: [{ $eq: ["$direction", "OUT"] }, 0, "$amount"] } },
        totalOut: { $sum: { $cond: [{ $eq: ["$direction", "OUT"] }, "$amount", 0] } },
        advanceCount: { $sum: 1 },
      },
    },
  ]).session(session);

  return {
    totalIn: round2(agg?.totalIn || 0),
    totalOut: round2(agg?.totalOut || 0),
    advanceCount: agg?.advanceCount || 0,
  };
}

export async function computeSuspenseMovements(account, from, to, session = null, branch = null, entity = "ALL") {
  entity = accountRowsEntity(account, entity);
  const { default: SuspenseEntry } = await import("@/models/SuspenseEntry");

  const [agg] = await SuspenseEntry.aggregate([
    { $match: { ...buildSuspenseMatch({ from, to, branch, entity }), account } },
    {
      $group: {
        _id: null,
        totalIn: { $sum: { $cond: [{ $eq: ["$direction", "OUT"] }, 0, "$amount"] } },
        totalOut: { $sum: { $cond: [{ $eq: ["$direction", "OUT"] }, "$amount", 0] } },
        suspenseCount: { $sum: 1 },
      },
    },
  ]).session(session);

  return {
    totalIn: round2(agg?.totalIn || 0),
    totalOut: round2(agg?.totalOut || 0),
    suspenseCount: agg?.suspenseCount || 0,
  };
}

export const TRANSACTION_TO_MOVEMENT = {
  $project: {
    account: "$furtherMode",
    in: { $cond: [{ $eq: ["$costType", "Revenue"] }, "$amount", 0] },
    out: { $cond: [{ $eq: ["$costType", "Revenue"] }, 0, "$amount"] },
    isContra: { $literal: false },
  },
};

// Transactions summed per account before any $unionWith (each row carries its count): $match +
// $group runs on MongoDB's fast engine, a per-row $project in front of the unions does not.
export const TRANSACTION_MOVEMENTS_BY_ACCOUNT = [
  { $group: { _id: { account: "$furtherMode", revenue: { $eq: ["$costType", "Revenue"] } }, amount: { $sum: "$amount" }, count: { $sum: 1 } } },
  {
    $project: {
      _id: 0,
      account: "$_id.account",
      count: 1,
      in: { $cond: ["$_id.revenue", "$amount", 0] },
      out: { $cond: ["$_id.revenue", 0, "$amount"] },
    },
  },
];

const isSeedRow = (p) =>
  !!p && new Date(p.periodStart).getTime() === new Date(p.periodEnd).getTime();

async function resolveAnchor(account, asOf, branch, entity = "ALL") {
  if (branch) {
    const prior = await AccountPeriod.findOne({
      account,
      branch,
      isClosed: true,
      periodEnd: { $lte: asOf },
    })
      .sort({ periodEnd: -1 })
      .lean();
    if (!prior) return null;
    return {
      value: prior.closingBalance,
      anchorDate: prior.periodEnd,
      isSeed: isSeedRow(prior),
      source: { periodEnd: prior.periodEnd, id: prior._id },
      derivedFromBranches: false,
    };
  }

  // Company-level closes are per books (AccountPeriod.entity). getOpeningBalance never asks for
  // ALL without a branch — it sums RYAN + LADOLCE instead.
  const closedPeriod = await AccountPeriod.findOne({
    account,
    branch: null,
    ...periodEntityMatch(entity),
    isClosed: true,
    periodEnd: { $lte: asOf },
    $expr: { $ne: ["$periodStart", "$periodEnd"] },
  })
    .sort({ periodEnd: -1 })
    .lean();

  if (closedPeriod) {
    return {
      value: closedPeriod.closingBalance,
      anchorDate: closedPeriod.periodEnd,
      isSeed: false,
      source: { periodEnd: closedPeriod.periodEnd, id: closedPeriod._id },
      derivedFromBranches: false,
    };
  }

  const perBranch = await AccountPeriod.aggregate([
    { $match: mergeBranchFilter(accountRowsEntity(account, entity), { account, branch: { $ne: null }, isClosed: true, periodEnd: { $lte: asOf } }, "branch", ENTITY_DATE_FIELD.AccountPeriod) },
    { $sort: { periodEnd: -1 } },
    {
      $group: {
        _id: "$branch",
        closingBalance: { $first: "$closingBalance" },
        periodStart: { $first: "$periodStart" },
        periodEnd: { $first: "$periodEnd" },
      },
    },
  ]);

  if (perBranch.length > 0) {
    const latest = perBranch.reduce(
      (l, b) => (!l || b.periodEnd > l ? b.periodEnd : l),
      null,
    );
    return {
      value: perBranch.reduce((t, b) => t + (b.closingBalance || 0), 0),
      anchorDate: latest,
      isSeed: true,
      source: {
        periodEnd: latest,
        branches: perBranch.map((b) => ({ branch: b._id, openingBalance: b.closingBalance })),
      },
      derivedFromBranches: true,
    };
  }

  const companySeed = await AccountPeriod.findOne({
    account,
    branch: null,
    ...periodEntityMatch(entity),
    isClosed: true,
    periodEnd: { $lte: asOf },
  })
    .sort({ periodEnd: -1 })
    .lean();

  if (!companySeed) return null;
  return {
    value: companySeed.closingBalance,
    anchorDate: companySeed.periodEnd,
    isSeed: isSeedRow(companySeed),
    source: { periodEnd: companySeed.periodEnd, id: companySeed._id },
    derivedFromBranches: false,
  };
}

export async function computeNetMovement(account, from, to, branch = null, session = null, entity = "ALL") {
  const { default: Transactions } = await import("@/models/Transactions");

  const runTxAgg = () =>
    Transactions.aggregate([
      { $match: buildBalanceMatch({ account, from, to, branch, entity }) },
      { $group: { _id: null, net: { $sum: SIGNED_AMOUNT } } },
    ]).session(session);

  let txAggResult;
  let contra;
  let suspense;
  let borrowing;
  let advance;

  if (session) {
    txAggResult = await runTxAgg();
    contra = await computeContraMovements(account, from, to, session, branch, entity);
    suspense = await computeSuspenseMovements(account, from, to, session, branch, entity);
    borrowing = await computeBorrowingMovements(account, from, to, session, branch, entity);
    advance = await computeAdvanceMovements(account, from, to, session, branch, entity);
  } else {
    [txAggResult, contra, suspense, borrowing, advance] = await Promise.all([
      runTxAgg(),
      computeContraMovements(account, from, to, session, branch, entity),
      computeSuspenseMovements(account, from, to, session, branch, entity),
      computeBorrowingMovements(account, from, to, session, branch, entity),
      computeAdvanceMovements(account, from, to, session, branch, entity),
    ]);
  }

  const txAgg = txAggResult[0];

  return round2(
    (txAgg?.net || 0) +
      (contra.totalIn - contra.totalOut) +
      (suspense.totalIn - suspense.totalOut) +
      (borrowing.totalIn - borrowing.totalOut) +
      (advance.totalIn - advance.totalOut),
  );
}

export async function getOpeningBalance(account, periodStart, branch = null, entity = "ALL") {
  // La Dolce's books hold none of Bajaj / Fibe (entities.js accountRowsEntity).
  if (accountRowsEntity(account, entity) === NO_ROWS) {
    return { ...EMPTY_OPENING };
  }
  // Combined books = Ryan + La Dolce, each anchored on its own closes / seeds.
  if (!branch && entity === "ALL") {
    const [r, l] = await Promise.all([
      getOpeningBalance(account, periodStart, null, "RYAN"),
      getOpeningBalance(account, periodStart, null, "LADOLCE"),
    ]);
    return combineOpenings(r, l);
  }
  const asOf = new Date(periodStart);
  const anchor = await resolveAnchor(account, asOf, branch, entity);
  const { from, to, empty } = carryRange(anchor, asOf);
  return openingFrom(anchor, empty ? 0 : await computeNetMovement(account, from, to, branch, null, entity));
}

const EMPTY_OPENING = { openingBalance: 0, source: null, seeded: false, derivedFromBranches: false, anchorBalance: 0, carriedForward: 0 };

// Movements still to add to the anchor: from just after it (a seed includes its own instant) up to asOf.
function carryRange(anchor, asOf) {
  const from = anchor ? new Date(new Date(anchor.anchorDate).getTime() + (anchor.isSeed ? 0 : 1)) : null;
  const to = new Date(asOf.getTime() - 1);
  return { from, to, empty: !!from && from.getTime() > to.getTime() };
}

function openingFrom(anchor, carried) {
  const base = anchor?.value ?? 0;
  return {
    openingBalance: round2(base + carried),
    source: anchor?.source ?? null,
    seeded: !!anchor,
    derivedFromBranches: anchor?.derivedFromBranches ?? false,
    anchorBalance: round2(base),
    carriedForward: round2(carried),
  };
}

const combineOpenings = (r, l) => ({
  openingBalance: round2(r.openingBalance + l.openingBalance),
  source: r.source || l.source,
  seeded: r.seeded || l.seeded,
  derivedFromBranches: r.derivedFromBranches || l.derivedFromBranches,
  anchorBalance: round2(r.anchorBalance + l.anchorBalance),
  carriedForward: round2(r.carriedForward + l.carriedForward),
});

// { account: getOpeningBalance(account) } in a handful of queries instead of ~5 per account: only
// accounts with a closed period resolve an anchor, and accounts carried over the same range share
// one movement query.
export async function getOpeningBalances(accounts, periodStart, branch = null, entity = "ALL") {
  if (!branch && entity === "ALL") {
    const [r, l] = await Promise.all([
      getOpeningBalances(accounts, periodStart, null, "RYAN"),
      getOpeningBalances(accounts, periodStart, null, "LADOLCE"),
    ]);
    return Object.fromEntries(accounts.map((a) => [a, combineOpenings(r[a], l[a])]));
  }
  const asOf = new Date(periodStart);
  const out = Object.fromEntries(accounts.map((a) => [a, { ...EMPTY_OPENING }]));
  const withPeriods = new Set(await AccountPeriod.distinct("account", { account: { $in: accounts }, isClosed: true, periodEnd: { $lte: asOf } }));

  await Promise.all(balanceScopes(accounts, entity).map(async (scope) => {
    const groups = new Map();
    await Promise.all(scope.accounts.map(async (account) => {
      const anchor = withPeriods.has(account) ? await resolveAnchor(account, asOf, branch, entity) : null;
      const { from, to, empty } = carryRange(anchor, asOf);
      if (empty) return void (out[account] = openingFrom(anchor, 0));
      const key = String(from?.getTime() ?? "");
      if (!groups.has(key)) groups.set(key, { from, to, items: [] });
      groups.get(key).items.push({ account, anchor });
    }));
    await Promise.all([...groups.values()].map(async ({ from, to, items }) => {
      const rows = await movementRowsFor({ entity: scope.entity, accounts: items.map((i) => i.account), from, to, branch, byKind: true });
      // Rounded like computeNetMovement (every kind but transactions before summing), so a batched
      // opening equals the single-account one to the paisa.
      const net = new Map();
      for (const { _id: { account, kind }, totalIn, totalOut } of rows) {
        net.set(account, (net.get(account) || 0) + (kind === "TX" ? totalIn - totalOut : round2(totalIn) - round2(totalOut)));
      }
      for (const { account, anchor } of items) out[account] = openingFrom(anchor, round2(net.get(account)));
    }));
  }));
  return out;
}

// Net (in − out) of each non-transaction movement kind over a set of accounts. A contra between
// two of the accounts nets to 0.
export async function movementNetsByKind({ accounts, from, to, branch, entity }) {
  const { default: Transactions } = await import("@/models/Transactions");
  const net = async (build) => {
    const totals = await Promise.all(balanceScopes(accounts, entity).map(async (scope) => {
      const { coll, pipeline } = build({ from, to, branch, entity: scope.entity }).$unionWith;
      const rows = await Transactions.db.collection(coll).aggregate([
        ...pipeline,
        { $match: { account: { $in: scope.accounts } } },
        { $group: { _id: "$account", totalIn: { $sum: "$in" }, totalOut: { $sum: "$out" } } },
      ]).toArray();
      return rows.reduce((s, r) => s + round2(r.totalIn) - round2(r.totalOut), 0);
    }));
    return round2(totals.reduce((s, n) => s + n, 0));
  };
  const [contraNet, suspenseNet, borrowingNet, advanceNet] = await Promise.all(
    [buildContraUnionStage, buildSuspenseUnionStage, buildBorrowingUnionStage, buildAdvanceUnionStage].map(net),
  );
  return { contraNet, suspenseNet, borrowingNet, advanceNet };
}

// Per-account movement totals ({ _id: account, totalIn, totalOut, count }) of one balanceScopes()
// group: transactions, contras, suspense, borrowings and advances. byKind: _id = { account, kind }.
export async function movementRowsFor({ entity, accounts, from, to, branch, byKind = false }) {
  const { default: Transactions } = await import("@/models/Transactions");
  const stages = [buildContraUnionStage, buildSuspenseUnionStage, buildBorrowingUnionStage, buildAdvanceUnionStage]
    .map((build) => build({ from, to, branch, entity }));
  return Transactions.aggregate([
    { $match: buildBalanceMatch({ accounts, from, to, branch, entity }) },
    ...TRANSACTION_MOVEMENTS_BY_ACCOUNT,
    ...stages,
    { $match: { account: { $in: accounts } } },
    { $group: { _id: byKind ? { account: "$account", kind: KIND_OF_MOVEMENT } : "$account", totalIn: { $sum: "$in" }, totalOut: { $sum: "$out" }, count: { $sum: { $ifNull: ["$count", 1] } } } },
  ]);
}
const KIND_OF_MOVEMENT = {
  $switch: {
    branches: ["isContra", "isSuspense", "isBorrowing", "isAdvance"].map((f) => ({ case: { $eq: [`$${f}`, true] }, then: f })),
    default: "TX",
  },
};

export const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

export async function computeContraMovements(account, from, to, session = null, branch = null, entity = "ALL") {
  entity = accountRowsEntity(account, entity);
  const { default: AccountTransfer } = await import("@/models/AccountTransfer");

  const [agg] = await AccountTransfer.aggregate([
    {
      $match: {
        ...buildContraMatch({ from, to, branch, entity }),
        $or: [{ fromAccount: account }, { toAccount: account }],
      },
    },
    {
      $group: {
        _id: null,
        totalIn: { $sum: { $cond: [{ $eq: ["$toAccount", account] }, "$amount", 0] } },
        totalOut: { $sum: { $cond: [{ $eq: ["$fromAccount", account] }, "$amount", 0] } },
        contraCount: { $sum: 1 },
      },
    },
  ]).session(session);

  return {
    totalIn: round2(agg?.totalIn || 0),
    totalOut: round2(agg?.totalOut || 0),
    contraCount: agg?.contraCount || 0,
  };
}

export async function getAccountBalance(account, asOfDate, branch = null, entity = "ALL") {
  const to = asOfDate ? new Date(asOfDate) : new Date();
  const { openingBalance } = await getOpeningBalance(
    account,
    new Date(to.getTime() + 1),
    branch,
    entity,
  );
  return openingBalance;
}
