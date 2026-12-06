import { buildAgeingStages } from "@/lib/ageing";
import { settledAgainstPayableExpr } from "@/lib/advanceSettlements";
import { mergeBranchFilter, ENTITY_DATE_FIELD } from "@/lib/entities";

/*
 * Advance money settled against each payable, as one-element "advanceSettlementAgg" ([{ paid, paymentCount }]).
 * Two indexed equality lookups (settlements.payableId, legacy settlesPayableId) instead of one $expr
 * lookup that mapped every advance's settlements for every payable (about 5s on 2.3k payables).
 * An advance matched by both keeps only its settlements match, so nothing is counted twice.
 * Equivalence with the old stage was checked payable by payable (2026-11-29: 2,307 payables, 0 differences).
 */
function advanceSettlementLookups(advancesCollectionName) {
  const live = [{ $eq: ["$direction", "OUT"] }, { $ne: ["$isCancelled", true] }];
  const inSettlements = { $in: ["$$payableId", { $map: { input: { $ifNull: ["$settlements", []] }, as: "s", in: "$$s.payableId" } }] };
  const sum = { $group: { _id: null, paid: { $sum: settledAgainstPayableExpr("$$payableId") }, paymentCount: { $sum: 1 } } };
  const first = (arr, k) => ({ $ifNull: [{ $arrayElemAt: ["$" + arr + "." + k, 0] }, 0] });
  return [
    { $lookup: { from: advancesCollectionName, localField: "_id", foreignField: "settlements.payableId", let: { payableId: "$_id" },
      pipeline: [{ $match: { $expr: { $and: live } } }, sum], as: "_advBySettlement" } },
    { $lookup: { from: advancesCollectionName, localField: "_id", foreignField: "settlesPayableId", let: { payableId: "$_id" },
      pipeline: [{ $match: { $expr: { $and: [...live, { $not: [inSettlements] }] } } }, sum], as: "_advLegacy" } },
    { $addFields: { advanceSettlementAgg: [{
      paid: { $add: [first("_advBySettlement", "paid"), first("_advLegacy", "paid")] },
      paymentCount: { $add: [first("_advBySettlement", "paymentCount"), first("_advLegacy", "paymentCount")] },
    }] } },
    { $project: { _advBySettlement: 0, _advLegacy: 0 } },
  ];
}

// Same two indexed lookups, but returning one { amount, date } row per advance (grouped reports).
function advancePaymentRowLookups(advancesCollectionName, toDate) {
  const live = [{ $eq: ["$direction", "OUT"] }, { $ne: ["$isCancelled", true] }];
  const inSettlements = { $in: ["$$payableId", { $map: { input: { $ifNull: ["$settlements", []] }, as: "s", in: "$$s.payableId" } }] };
  const head = toDate ? [{ $match: { date: { $lte: toDate } } }] : [];
  const row = { $project: { amount: settledAgainstPayableExpr("$$payableId"), date: 1 } };
  return [
    { $lookup: { from: advancesCollectionName, localField: "_id", foreignField: "settlements.payableId", let: { payableId: "$_id" },
      pipeline: [...head, { $match: { $expr: { $and: live } } }, row], as: "_advRowsA" } },
    { $lookup: { from: advancesCollectionName, localField: "_id", foreignField: "settlesPayableId", let: { payableId: "$_id" },
      pipeline: [...head, { $match: { $expr: { $and: [...live, { $not: [inSettlements] }] } } }, row], as: "_advRowsB" } },
    { $addFields: { advancePayments: { $concatArrays: ["$_advRowsA", "$_advRowsB"] } } },
    { $project: { _advRowsA: 0, _advRowsB: 0 } },
  ];
}

export function buildPayableAggregationStages(
  txCollectionName,
  borrowingsCollectionName = "borrowings",
  advancesCollectionName = "advances",
) {
  return [
    {
      $lookup: {
        from: txCollectionName,
        let: { payableId: "$_id" },
        pipeline: [
          {
            $match: {
              $expr: {
                $and: [
                  { $eq: ["$payableId", "$$payableId"] },
                  { $eq: ["$approvalStatus", "APPROVED"] },
                  
                  
                  
                  
                  
                  
                  
                  
                  
                  
                  
                  
                  
                ],
              },
            },
          },
          { $group: { _id: null, paid: { $sum: "$amount" }, paymentCount: { $sum: 1 } } },
        ],
        as: "paymentAgg",
      },
    },
    {
      $lookup: {
        from: borrowingsCollectionName,
        let: { payableId: "$_id" },
        pipeline: [
          {
            $match: {
              $expr: {
                $and: [
                  { $eq: ["$payableId", "$$payableId"] },
                  { $eq: ["$direction", "OUT"] },
                  { $ne: ["$isCancelled", true] },
                ],
              },
            },
          },
          { $group: { _id: null, paid: { $sum: "$amount" }, paymentCount: { $sum: 1 } } },
        ],
        as: "borrowingAgg",
      },
    },
    ...advanceSettlementLookups(advancesCollectionName),
    {
      $addFields: {
        paid: {
          $add: [
            { $ifNull: [{ $arrayElemAt: ["$paymentAgg.paid", 0] }, 0] },
            { $ifNull: [{ $arrayElemAt: ["$borrowingAgg.paid", 0] }, 0] },
            { $ifNull: [{ $arrayElemAt: ["$advanceSettlementAgg.paid", 0] }, 0] },
          ],
        },
        paymentCount: {
          $add: [
            { $ifNull: [{ $arrayElemAt: ["$paymentAgg.paymentCount", 0] }, 0] },
            { $ifNull: [{ $arrayElemAt: ["$borrowingAgg.paymentCount", 0] }, 0] },
            { $ifNull: [{ $arrayElemAt: ["$advanceSettlementAgg.paymentCount", 0] }, 0] },
          ],
        },
      },
    },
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
    { $project: { paymentAgg: 0, borrowingAgg: 0, advanceSettlementAgg: 0 } },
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
    {
      $lookup: {
        from: txCollectionName,
        let: { payableId: "$_id" },
        pipeline: [
          ...(toDate ? [{ $match: { date: { $lte: toDate } } }] : []),
          {
            
            
            
            $match: {
              $expr: {
                $and: [
                  { $eq: ["$payableId", "$$payableId"] },
                  { $eq: ["$approvalStatus", "APPROVED"] },
                ],
              },
            },
          },
          { $project: { amount: 1, date: 1 } },
        ],
        as: "payments",
      },
    },
    {
      $lookup: {
        from: borrowingsCollectionName,
        let: { payableId: "$_id" },
        pipeline: [
          ...(toDate ? [{ $match: { date: { $lte: toDate } } }] : []),
          {
            $match: {
              $expr: {
                $and: [
                  { $eq: ["$payableId", "$$payableId"] },
                  { $eq: ["$direction", "OUT"] },
                  { $ne: ["$isCancelled", true] },
                ],
              },
            },
          },
          { $project: { amount: 1, date: 1 } },
        ],
        as: "borrowingPayments",
      },
    },
    ...advancePaymentRowLookups(advancesCollectionName, toDate),
    {
      $addFields: {
        payments: { $concatArrays: ["$payments", "$borrowingPayments", "$advancePayments"] },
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
        ...(isVendor ? { label: { $first: "$payee.label" } } : {}),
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
