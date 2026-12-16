// Payables summary: totals, by purpose, by payee, or by ageing bucket.
// Moved out of the route (owner panel part 06a) so the owner panel calls the same code. No change in output.
import mongoose from "mongoose";
import { mergeBranchFilter, ENTITY_DATE_FIELD } from "@/lib/entities";
import Payable from "@/models/Payable";
import Transactions from "@/models/Transactions";
import { buildPayableAggregationStages } from "@/lib/payableAggregation";

export async function getPayablesSummary({ purpose, payeeKind, payeeRefId, payeeLabel, expenseSubType, branch, ageing, entity }) {
    const txCollection = Transactions.collection.name;

    const TOTALS_GROUP = {
      count: { $sum: 1 },
      totalOwed: { $sum: "$totalAmount" },
      totalPaid: { $sum: "$paid" },
      totalPending: { $sum: "$pending" },
    };
    const emptyTotals = { count: 0, totalOwed: 0, totalPaid: 0, totalPending: 0 };
    const pickTotals = (agg) =>
      agg
        ? { count: agg.count, totalOwed: agg.totalOwed, totalPaid: agg.totalPaid, totalPending: agg.totalPending }
        : emptyTotals;

    
    
    
    if (ageing) {
      const [facet] = await Payable.aggregate([
        { $match: mergeBranchFilter(entity, { isCancelled: false, ...(branch ? { branch } : {}) }, "branch", ENTITY_DATE_FIELD.Payable) },
        ...buildPayableAggregationStages(txCollection),
        {
          $facet: {
            overall: [{ $group: { _id: null, ...TOTALS_GROUP } }],
            byBucket: [
              { $match: { pending: { $gt: 0 } } },
              { $group: { _id: "$ageingBucket", count: { $sum: 1 }, totalPending: { $sum: "$pending" } } },
            ],
          },
        },
      ]);
      return {
        success: true,
        byBucket: facet?.byBucket || [],
        overall: pickTotals(facet?.overall?.[0]),
      };
    }

    const sumMatch = async (match) => {
      const [agg] = await Payable.aggregate([
        { $match: mergeBranchFilter(entity, match, "branch", ENTITY_DATE_FIELD.Payable) },
        ...buildPayableAggregationStages(txCollection),
        {
          $group: {
            _id: null,
            count: { $sum: 1 },
            totalOwed: { $sum: "$totalAmount" },
            totalPaid: { $sum: "$paid" },
            totalPending: { $sum: "$pending" },
          },
        },
      ]);
      return agg
        ? {
            count: agg.count,
            totalOwed: agg.totalOwed,
            totalPaid: agg.totalPaid,
            totalPending: agg.totalPending,
          }
        : { count: 0, totalOwed: 0, totalPaid: 0, totalPending: 0 };
    };

    const baseMatch = { isCancelled: false };
    if (purpose) baseMatch.purpose = purpose;
    if (branch) baseMatch.branch = branch;

    let overall;
    let byPurpose = null;

    if (purpose) {
      overall = pickTotals((await Payable.aggregate([
        { $match: mergeBranchFilter(entity, baseMatch, "branch", ENTITY_DATE_FIELD.Payable) },
        ...buildPayableAggregationStages(txCollection),
        { $group: { _id: null, ...TOTALS_GROUP } },
      ]))[0]);
    } else {
      const [facet] = await Payable.aggregate([
        { $match: mergeBranchFilter(entity, baseMatch, "branch", ENTITY_DATE_FIELD.Payable) },
        ...buildPayableAggregationStages(txCollection),
        {
          $facet: {
            overall: [{ $group: { _id: null, ...TOTALS_GROUP } }],
            byPurpose: [
              { $group: { _id: "$purpose", ...TOTALS_GROUP } },
              { $sort: { totalPending: -1 } },
            ],
          },
        },
      ]);
      overall = pickTotals(facet?.overall?.[0]);
      byPurpose = facet?.byPurpose || [];
    }

    let byPayee = null;
    if (payeeKind && (payeeRefId || payeeLabel)) {
      const payeeMatch = { ...baseMatch, "payee.kind": payeeKind };
      if (payeeRefId) payeeMatch["payee.refId"] = new mongoose.Types.ObjectId(payeeRefId);
      if (payeeLabel) payeeMatch["payee.label"] = payeeLabel;
      if (expenseSubType) payeeMatch.expenseSubType = expenseSubType;
      byPayee = await sumMatch(payeeMatch);
    }

    return { success: true, overall, byPayee, byPurpose };
}
