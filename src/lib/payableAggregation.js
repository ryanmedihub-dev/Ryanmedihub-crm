import { buildAgeingStages } from "@/lib/ageing";
import { settledAgainstPayableExpr } from "@/lib/advanceSettlements";
import { joinRows, liveRows } from "@/lib/joinRows";
import { mergeBranchFilter, ENTITY_DATE_FIELD } from "@/lib/entities";

/*
 * Every live row that pays a payable: _tx (approved transactions), _bor (loan repayments) and
 * _adv (advances settled against it, matched by settlements.payableId or the legacy
 * settlesPayableId; an advance matched by both keeps only its settlements match, so nothing is
 * counted twice).
 */
function paymentJoins(tx, borrowings, advances, toDate = null) {
  return [
    ...joinRows([
      { from: tx, foreignField: "payableId", as: "_tx", conds: [{ $eq: ["$$this.approvalStatus", "APPROVED"] }] },
      { from: borrowings, foreignField: "payableId", as: "_bor", conds: liveRows("OUT") },
      { from: advances, foreignField: "settlements.payableId", as: "_adv", conds: liveRows("OUT") },
      {
        from: advances, foreignField: "settlesPayableId", as: "_advLegacy",
        conds: [...liveRows("OUT"), { $not: [{ $in: ["$_id", { $ifNull: ["$$this.settlements.payableId", []] }] }] }],
      },
    ], { toDate }),
    { $addFields: { _adv: { $concatArrays: ["$_adv", "$_advLegacy"] } } },
  ];
}

export function buildPayableAggregationStages(
  txCollectionName,
  borrowingsCollectionName = "borrowings",
  advancesCollectionName = "advances",
) {
  return [
    ...paymentJoins(txCollectionName, borrowingsCollectionName, advancesCollectionName),
    {
      $addFields: {
        paid: {
          $add: [
            { $sum: "$_tx.amount" },
            { $sum: "$_bor.amount" },
            { $sum: { $map: { input: "$_adv", as: "a", in: settledAgainstPayableExpr("$_id", "$$a.") } } },
          ],
        },
        paymentCount: { $add: [{ $size: "$_tx" }, { $size: "$_bor" }, { $size: "$_adv" }] },
      },
    },
    { $project: { _tx: 0, _bor: 0, _adv: 0, _advLegacy: 0 } },
    {
      $addFields: {
        pending: { $max: [{ $subtract: ["$totalAmount", "$paid"] }, 0] },
        netPending: { $subtract: ["$totalAmount", "$paid"] },
        advanceInHand: { $max: [{ $subtract: ["$paid", "$totalAmount"] }, 0] },
        status: {
          $switch: {
            branches: [
              { case: { $lte: ["$totalAmount", "$paid"] }, then: "Paid" },
              {
                case: {
                  $and: [
                    { $ne: [{ $ifNull: ["$dueDate", null] }, null] },
                    { $lt: ["$dueDate", "$$NOW"] },
                    { $lt: ["$paid", "$totalAmount"] },
                  ],
                },
                then: "Overdue",
              },
              { case: { $gt: ["$paid", 0] }, then: "Partially Paid" },
            ],
            default: "Pending",
          },
        },
      },
    },
    ...buildAgeingStages(),
  ];
}

// entity defaults to "ALL" only here — routes must pass sessionEntity(session) explicitly.
export function buildPayableGroupedStages(txCollectionName, { level, category, subType, branch, entity = "ALL", from, to, groupBy = "category", subGroupBy, purpose, payeeKind, party, borrowingsCollectionName = "borrowings", advancesCollectionName = "advances" } = {}) {
  const isVendor = groupBy === "vendor";
  
  
  const isParty = groupBy === "party";
  
  
  
  
  const isSubParty = level === 2 && subGroupBy === "party";
  
  
  const match = { isCancelled: { $ne: true } };
  if (isVendor) match["payee.kind"] = "VENDOR";
  else if (payeeKind) match["payee.kind"] = payeeKind;
  if (purpose) match.purpose = Array.isArray(purpose) ? { $in: purpose } : purpose;
  if (branch) match.branch = branch;
  Object.assign(match, mergeBranchFilter(entity, match, "branch", ENTITY_DATE_FIELD.Payable));
  
  
  
  if (party && !isVendor && !isParty) match["payee.label"] = { $regex: party, $options: "i" };
  if (!isVendor && !isParty) {
    if (level !== 1 && category) match.expenseCategory = category;
    if (level === 2 && subType && !isSubParty) match.expenseSubType = subType;
  }

  const fromDate = from ? new Date(from) : null;
  const toDate = to ? new Date(to) : null;
  const inRange = (field) => ({
    $and: [
      fromDate ? { $gte: [field, fromDate] } : { $literal: true },
      toDate ? { $lte: [field, toDate] } : { $literal: true },
    ],
  });
  const beforeRange = (field) => (fromDate ? { $lt: [field, fromDate] } : { $literal: false });

  const groupId = isVendor
    ? { bucket: "$payee.refId" }
    : isParty || isSubParty
      ? { bucket: { $ifNull: ["$payee.label", "Unknown"] } }
      : level === 1
        ? { bucket: { $ifNull: ["$expenseCategory", "Uncategorised"] } }
        : { bucket: { $ifNull: ["$expenseSubType", "Uncategorised"] } };

  return [
    { $match: match },
    ...paymentJoins(txCollectionName, borrowingsCollectionName, advancesCollectionName, toDate),
    {
      $project: {
        payee: 1, expenseCategory: 1, expenseSubType: 1, totalAmount: 1, createdAt: 1,
        payments: {
          $concatArrays: [
            "$_tx",
            "$_bor",
            { $map: { input: "$_adv", as: "a", in: { date: "$$a.date", amount: settledAgainstPayableExpr("$_id", "$$a.") } } },
          ],
        },
      },
    },
    {
      $addFields: {
        paidBeforeRange: {
          $sum: {
            $map: {
              input: { $filter: { input: "$payments", cond: beforeRange("$$this.date") } },
              as: "p",
              in: "$$p.amount",
            },
          },
        },
        paidInRange: {
          $sum: {
            $map: {
              input: { $filter: { input: "$payments", cond: inRange("$$this.date") } },
              as: "p",
              in: "$$p.amount",
            },
          },
        },
        raisedBeforeRange: { $cond: [beforeRange("$createdAt"), "$totalAmount", 0] },
        raisedInRange: { $cond: [inRange("$createdAt"), "$totalAmount", 0] },
      },
    },
    {
      $addFields: {
        openingRow: { $max: [{ $subtract: ["$raisedBeforeRange", "$paidBeforeRange"] }, 0] },
      },
    },
    {
      $group: {
        _id: groupId,
        ...(isVendor ? { label: { $min: "$payee.label" } } : {}),
        opening: { $sum: "$openingRow" },
        movement: { $sum: "$raisedInRange" },
        settled: { $sum: "$paidInRange" },
        count: { $sum: 1 },
      },
    },
    {
      $project: {
        _id: 0,
        key: isVendor ? { $toString: "$_id.bucket" } : "$_id.bucket",
        label: isVendor ? "$label" : "$_id.bucket",
        opening: 1,
        movement: 1,
        settled: 1,
        closing: { $add: ["$opening", { $subtract: ["$movement", "$settled"] }] },
        count: 1,
      },
    },
    { $sort: isVendor ? { closing: -1 } : { key: 1 } },
  ];
}
