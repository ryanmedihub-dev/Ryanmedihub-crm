import { buildAgeingStages } from "@/lib/ageing";
import { unsettledMethodsSync } from "@/lib/masterData";
import { settledTotalExprOf } from "@/lib/advanceSettlements";
import { joinRows, liveRows } from "@/lib/joinRows";
import { mergeBranchFilter, ENTITY_DATE_FIELD } from "@/lib/entities";

// Every row that settles a receivable:
//   directOnly / allocReceipts — approved revenue transactions linked by receivableId (with no
//     allocations) / split across receivables by receivableAllocations;
//   _advIn — cash recovered on an advance raised as this receivable; _advOut — that advance itself,
//     whose settlements against payables also recover it; _bor — borrowings set off against it.
function receiptJoins(tx, advances, borrowings, toDate = null) {
  const approvedRevenue = [
    { $eq: ["$$this.costType", "Revenue"] },
    { $eq: ["$$this.approvalStatus", "APPROVED"] },
    { $not: [{ $in: ["$$this.method", unsettledMethodsSync()] }] },
  ];
  const unallocated = { $eq: [{ $size: { $ifNull: ["$$this.receivableAllocations", []] } }, 0] };
  return [
    ...joinRows([
      { from: tx, foreignField: "receivableId", as: "directOnly", conds: [...approvedRevenue, unallocated] },
      { from: tx, foreignField: "receivableAllocations.receivableId", as: "allocReceipts", conds: approvedRevenue },
      { from: advances, foreignField: "receivableId", as: "_advRows", conds: [{ $ne: ["$$this.isCancelled", true] }] },
      { from: borrowings, foreignField: "settlesReceivableId", as: "_bor", conds: liveRows("IN") },
    ], { toDate }),
    {
      $addFields: {
        _advIn: { $filter: { input: "$_advRows", cond: { $eq: ["$$this.direction", "IN"] } } },
        _advOut: { $filter: { input: "$_advRows", cond: { $eq: ["$$this.direction", "OUT"] } } },
      },
    },
  ];
}

const allocContribution = {
  $sum: {
    $map: {
      input: {
        $filter: {
          input: { $ifNull: ["$$tx.receivableAllocations", []] },
          cond: { $eq: ["$$this.receivableId", "$_id"] },
        },
      },
      as: "a",
      in: "$$a.amount",
    },
  },
};

export function buildReceivableAggregationStages(
  txCollectionName,
  advancesCollectionName = "advances",
  borrowingsCollectionName = "borrowings",
) {
  return [
    ...receiptJoins(txCollectionName, advancesCollectionName, borrowingsCollectionName),
    {
      $addFields: {
        received: {
          $add: [
            { $sum: "$directOnly.amount" },
            { $sum: { $map: { input: "$allocReceipts", as: "tx", in: allocContribution } } },
            { $sum: "$_advIn.amount" },
            { $sum: "$_bor.amount" },
            { $sum: { $map: { input: "$_advOut", as: "a", in: settledTotalExprOf("$$a.") } } },
          ],
        },
        receiptCount: {
          $add: [
            { $size: "$directOnly" },
            { $size: "$allocReceipts" },
            { $size: "$_advIn" },
            { $size: "$_bor" },
            {
              $sum: {
                $map: {
                  input: "$_advOut",
                  as: "a",
                  in: {
                    $add: [
                      { $cond: [{ $ne: [{ $ifNull: ["$$a.settlesPayableId", null] }, null] }, 1, 0] },
                      { $size: { $ifNull: ["$$a.settlements", []] } },
                    ],
                  },
                },
              },
            },
          ],
        },
      },
    },
    { $project: { directOnly: 0, allocReceipts: 0, _advRows: 0, _advIn: 0, _advOut: 0, _bor: 0 } },
    {
      $addFields: {
        pending: { $max: [{ $subtract: ["$totalAmount", "$received"] }, 0] },
        netPending: { $subtract: ["$totalAmount", "$received"] },
        advanceInHand: { $max: [{ $subtract: ["$received", "$totalAmount"] }, 0] },
        status: {
          $switch: {
            branches: [
              { case: { $lte: ["$totalAmount", "$received"] }, then: "Received" },
              {
                case: {
                  $and: [
                    { $ne: [{ $ifNull: ["$dueDate", null] }, null] },
                    { $lt: ["$dueDate", "$$NOW"] },
                    { $lt: ["$received", "$totalAmount"] },
                  ],
                },
                then: "Overdue",
              },
              { case: { $gt: ["$received", 0] }, then: "Partially Received" },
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
export function buildReceivableGroupedStages(
  txCollectionName,
  {
    level,
    category,
    subType,
    branch,
    entity = "ALL",
    from,
    to,
    subTypeField = "purpose",
    groupBy = "category",
    advancesCollectionName = "advances",
    borrowingsCollectionName = "borrowings",
  } = {},
) {
  const isVendor = groupBy === "vendor";
  
  
  
  const isParty = groupBy === "party";
  const match = { isCancelled: { $ne: true } };
  if (isVendor) match["payer.kind"] = "VENDOR";
  if (branch) match.branch = branch;
  Object.assign(match, mergeBranchFilter(entity, match, "branch", ENTITY_DATE_FIELD.Receivable));
  if (!isVendor && !isParty) {
    if (level !== 1 && category) match.revenueCategory = category;
    if (level === 2 && subType) match[subTypeField] = subType;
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
    ? { bucket: "$payer.refId" }
    : isParty
      ? { bucket: { $ifNull: ["$payer.label", "Unknown"] } }
      : level === 1
        ? { bucket: { $ifNull: ["$revenueCategory", "Uncategorised"] } }
        : { bucket: { $ifNull: [`$${subTypeField}`, "Uncategorised"] } };

  return [
    { $match: match },
    ...receiptJoins(txCollectionName, advancesCollectionName, borrowingsCollectionName, toDate),
    {
      $project: {
        payer: 1, revenueCategory: 1, [subTypeField]: 1, totalAmount: 1, createdAt: 1,
        receipts: {
          $concatArrays: [
            "$directOnly",
            { $map: { input: "$allocReceipts", as: "tx", in: { date: "$$tx.date", amount: allocContribution } } },
            "$_advIn",
            { $map: { input: "$_advOut", as: "a", in: { date: "$$a.date", amount: settledTotalExprOf("$$a.") } } },
            "$_bor",
          ],
        },
      },
    },
    {
      $addFields: {
        receivedBeforeRange: {
          $sum: {
            $map: {
              input: { $filter: { input: "$receipts", cond: beforeRange("$$this.date") } },
              as: "r",
              in: "$$r.amount",
            },
          },
        },
        receivedInRange: {
          $sum: {
            $map: {
              input: { $filter: { input: "$receipts", cond: inRange("$$this.date") } },
              as: "r",
              in: "$$r.amount",
            },
          },
        },
        raisedBeforeRange: { $cond: [beforeRange("$createdAt"), "$totalAmount", 0] },
        raisedInRange: { $cond: [inRange("$createdAt"), "$totalAmount", 0] },
      },
    },
    {
      $addFields: {
        openingRow: { $max: [{ $subtract: ["$raisedBeforeRange", "$receivedBeforeRange"] }, 0] },
      },
    },
    {
      $group: {
        _id: groupId,
        ...(isVendor ? { label: { $min: "$payer.label" } } : {}),
        opening: { $sum: "$openingRow" },
        movement: { $sum: "$raisedInRange" },
        settled: { $sum: "$receivedInRange" },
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
