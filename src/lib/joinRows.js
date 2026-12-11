// Joins as plain equality $lookups + $filter, never let / $expr / a sub-pipeline, and with every
// $lookup of a set before the first $addFields: MongoDB only runs an unbroken leading run of plain
// $lookups on its fast engine; anything else is executed once per document (2.8k payables ×
// transactions: ~580ms the old way, ~80ms this way — 2026-12-11).
//
// joins: [{ from, foreignField, as, conds = [], localField = "_id" }] — conds are expressions on "$$this".
// toDate: only rows dated up to it; like a { date: { $lte } } match, undated rows are left out.
export function joinRows(joins, { toDate = null } = {}) {
  const upTo = toDate ? [{ $gt: ["$$this.date", null] }, { $lte: ["$$this.date", toDate] }] : [];
  return [
    ...joins.map(({ from, foreignField, as, localField = "_id" }) => ({ $lookup: { from, localField, foreignField, as } })),
    {
      $addFields: Object.fromEntries(joins.map(({ as, conds = [] }) => [
        as,
        { $filter: { input: `$${as}`, cond: { $and: [...conds, ...upTo] } } },
      ])),
    },
  ];
}

// isCancelled / direction conditions shared by the advance and borrowing joins.
export const liveRows = (direction) => [{ $eq: ["$$this.direction", direction] }, { $ne: ["$$this.isCancelled", true] }];
