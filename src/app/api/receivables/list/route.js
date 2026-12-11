import { NextResponse } from "next/server";
import { ENTITY_DATE_FIELD } from "@/lib/entities";
import { scopedMerge } from "@/lib/entityContext";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import mongoose from "mongoose";
import connectDB from "@/lib/db";
import Receivable from "@/models/Receivable";
import Transactions from "@/models/Transactions";
import { buildReceivableAggregationStages } from "@/lib/receivableAggregation";
import { AGEING_SORT, buildAgeingStages } from "@/lib/ageing";
import { resolveBranchFilter } from "@/lib/branches";
import { cacheKey, cached } from "@/lib/cache";
import { escapeRegex } from "@/lib/escapeRegex";

const ALLOWED_ROLES = ["admin", "super-admin"];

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
    const page = Math.max(1, parseInt(searchParams.get("page") || "1"));
    const limit = Math.min(5000, Math.max(1, parseInt(searchParams.get("limit") || "20")));
    const purpose = searchParams.get("purpose") || "";
    const payerKind = searchParams.get("payerKind") || "";
    const payerRefId = searchParams.get("payerRefId") || "";
    const payerLabel = searchParams.get("payerLabel") || "";
    const revenueCategory = searchParams.get("revenueCategory") || "";
    const revenueSubType = searchParams.get("revenueSubType") || "";
    const status = searchParams.get("status") || "";
    const dateFrom = searchParams.get("dateFrom") || "";
    const dateTo = searchParams.get("dateTo") || "";
    const search = searchParams.get("search") || "";
    const includeCancelled = searchParams.get("includeCancelled") === "true";
    const ageingBucket = searchParams.get("ageingBucket") || "";
    const outstandingOnly = searchParams.get("outstanding") === "true";
    const sort = searchParams.get("sort") || "";

    const meta = {};
    const key = cacheKey("finance", { route: "receivables-list", ...Object.fromEntries(searchParams) }, session);
    const data = await cached(key, 120, () => computeReceivablesList({
      purpose, payerKind, payerRefId, payerLabel, revenueCategory, revenueSubType, status,
      dateFrom, dateTo, search, includeCancelled, ageingBucket, outstandingOnly, sort,
      session, branch: searchParams.get("branch") || "", page, limit,
    }), meta);
    const res = NextResponse.json(data);
    res.headers.set("X-Cache", meta.status);
    return res;
  } catch (error) {
    console.error("Error listing receivables:", error);
    return NextResponse.json({ error: "Failed to fetch receivables" }, { status: 500 });
  }
}

async function computeReceivablesList({
  purpose, payerKind, payerRefId, payerLabel, revenueCategory, revenueSubType, status,
  dateFrom, dateTo, search, includeCancelled, ageingBucket, outstandingOnly, sort,
  session, branch: branchParam, page, limit,
}) {
    const match = {};
    if (!includeCancelled) match.isCancelled = false;
    if (purpose) match.purpose = purpose;
    if (payerKind) match["payer.kind"] = payerKind;
    if (payerRefId) match["payer.refId"] = new mongoose.Types.ObjectId(payerRefId);
    if (payerLabel) match["payer.label"] = payerLabel;
    if (revenueCategory) match.revenueCategory = revenueCategory;
    if (revenueSubType) match.revenueSubType = revenueSubType;
    Object.assign(match, resolveBranchFilter(session, branchParam));
    if (dateFrom || dateTo) {
      match.createdAt = {};
      if (dateFrom) {
        const from = new Date(dateFrom);
        from.setHours(0, 0, 0, 0);
        match.createdAt.$gte = from;
      }
      if (dateTo) {
        const to = new Date(dateTo);
        to.setHours(23, 59, 59, 999);
        match.createdAt.$lte = to;
      }
    }
    if (search) {
      const searchRegex = { $regex: escapeRegex(search), $options: "i" };
      match.$or = [
        { "payer.label": searchRegex },
        { revenueCategory: searchRegex },
        { remarks: searchRegex },
      ];
    }

    const txCollection = Transactions.collection.name;
    const scoped = scopedMerge(session, match, "branch", ENTITY_DATE_FIELD.Receivable);
    const joins = buildReceivableAggregationStages(txCollection);
    const sortStage = { $sort: sort === "createdAt" ? { createdAt: -1 } : AGEING_SORT };
    const pageStages = [{ $skip: (page - 1) * limit }, { $limit: limit }];
    const computed = [
      ...(status ? [{ $match: { status } }] : []),
      ...(outstandingOnly ? [{ $match: { pending: { $gt: 0 } } }] : []),
      ...(ageingBucket ? [{ $match: { ageingBucket, pending: { $gt: 0 } } }] : []),
    ];

    // Status / pending / ageing filters need the settlements of every row. Without one, sort and
    // cut the page first and join only its rows (the sort needs just the ageing fields).
    const [rows, total] = await Promise.all(
      computed.length
        ? [
            Receivable.aggregate([{ $match: scoped }, ...joins, ...computed, sortStage, ...pageStages]),
            Receivable.aggregate([{ $match: scoped }, ...joins, ...computed, { $count: "total" }]).then((r) => r[0]?.total || 0),
          ]
        : [
            Receivable.aggregate([{ $match: scoped }, ...buildAgeingStages(), sortStage, ...pageStages, ...joins]),
            Receivable.countDocuments(scoped),
          ],
    );

    return {
      success: true,
      receivables: rows,
      total,
      page,
      limit,
    };
}
