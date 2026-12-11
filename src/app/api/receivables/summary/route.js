import { NextResponse } from "next/server";
import { mergeBranchFilter, sessionEntity, ENTITY_DATE_FIELD } from "@/lib/entities";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import mongoose from "mongoose";
import connectDB from "@/lib/db";
import Receivable from "@/models/Receivable";
import Transactions from "@/models/Transactions";
import { buildReceivableAggregationStages } from "@/lib/receivableAggregation";
import { cacheKey, cached } from "@/lib/cache";

const ALLOWED_ROLES = ["admin", "super-admin", "owner"];

export async function GET(request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!ALLOWED_ROLES.includes(session.user.role)) {
      return NextResponse.json({ error: "Forbidden — admin access required" }, { status: 403 });
    }

    await connectDB();

    const { searchParams } = new URL(request.url);
    const purpose = searchParams.get("purpose") || "";
    const payerKind = searchParams.get("payerKind") || "";
    const payerRefId = searchParams.get("payerRefId") || "";
    const payerLabel = searchParams.get("payerLabel") || "";
    const branch = searchParams.get("branch") || "";
    const ageing = searchParams.get("ageing") || "";

    const meta = {};
    const key = cacheKey("finance", { route: "receivables-summary", ...Object.fromEntries(searchParams) }, session);
    const data = await cached(key, 120, () => computeReceivablesSummary({
      purpose, payerKind, payerRefId, payerLabel, branch, ageing, entity: sessionEntity(session),
    }), meta);
    const res = NextResponse.json(data);
    res.headers.set("X-Cache", meta.status);
    return res;
  } catch (error) {
    console.error("Error building receivable summary:", error);
    return NextResponse.json({ error: "Failed to fetch receivable summary" }, { status: 500 });
  }
}

async function computeReceivablesSummary({ purpose, payerKind, payerRefId, payerLabel, branch, ageing, entity }) {
    const txCollection = Transactions.collection.name;

    const TOTALS_GROUP = {
      count: { $sum: 1 },
      totalReceivable: { $sum: "$totalAmount" },
      totalReceived: { $sum: "$received" },
      totalPending: { $sum: "$pending" },
    };
    const emptyTotals = { count: 0, totalReceivable: 0, totalReceived: 0, totalPending: 0 };
    const pickTotals = (agg) =>
      agg
        ? {
            count: agg.count,
            totalReceivable: agg.totalReceivable,
            totalReceived: agg.totalReceived,
            totalPending: agg.totalPending,
          }
        : emptyTotals;

    
    
    
    if (ageing) {
      const [facet] = await Receivable.aggregate([
        { $match: mergeBranchFilter(entity, { isCancelled: false, ...(branch ? { branch } : {}) }, "branch", ENTITY_DATE_FIELD.Receivable) },
        ...buildReceivableAggregationStages(txCollection),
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
      const [agg] = await Receivable.aggregate([
        { $match: mergeBranchFilter(entity, match, "branch", ENTITY_DATE_FIELD.Receivable) },
        ...buildReceivableAggregationStages(txCollection),
        {
          $group: {
            _id: null,
            count: { $sum: 1 },
            totalReceivable: { $sum: "$totalAmount" },
            totalReceived: { $sum: "$received" },
            totalPending: { $sum: "$pending" },
          },
        },
      ]);
      return agg
        ? {
            count: agg.count,
            totalReceivable: agg.totalReceivable,
            totalReceived: agg.totalReceived,
            totalPending: agg.totalPending,
          }
        : { count: 0, totalReceivable: 0, totalReceived: 0, totalPending: 0 };
    };

    const baseMatch = { isCancelled: false };
    if (purpose) baseMatch.purpose = purpose;
    if (branch) baseMatch.branch = branch;

    let overall;
    let byPurpose = null;

    if (purpose) {
      overall = pickTotals((await Receivable.aggregate([
        { $match: mergeBranchFilter(entity, baseMatch, "branch", ENTITY_DATE_FIELD.Receivable) },
        ...buildReceivableAggregationStages(txCollection),
        { $group: { _id: null, ...TOTALS_GROUP } },
      ]))[0]);
    } else {
      const [facet] = await Receivable.aggregate([
        { $match: mergeBranchFilter(entity, baseMatch, "branch", ENTITY_DATE_FIELD.Receivable) },
        ...buildReceivableAggregationStages(txCollection),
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

    let byPayer = null;
    if (payerKind && (payerRefId || payerLabel)) {
      const payerMatch = { ...baseMatch, "payer.kind": payerKind };
      if (payerRefId) payerMatch["payer.refId"] = new mongoose.Types.ObjectId(payerRefId);
      if (payerLabel) payerMatch["payer.label"] = payerLabel;
      byPayer = await sumMatch(payerMatch);
    }

    return { success: true, overall, byPayer, byPurpose };
}
