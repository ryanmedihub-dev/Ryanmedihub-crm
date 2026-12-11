import { NextResponse } from "next/server";
import { ENTITY_DATE_FIELD } from "@/lib/entities";
import { scopedMerge } from "@/lib/entityContext";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import mongoose from "mongoose";
import connectDB from "@/lib/db";
import Payable, { PAYABLE_PURPOSE_VALUES } from "@/models/Payable";
import Employee from "@/models/Employee";
import Transactions from "@/models/Transactions";
import { buildPayableAggregationStages } from "@/lib/payableAggregation";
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
    
    const purposeList = (searchParams.get("purpose") || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const badPurpose = purposeList.find((p) => !PAYABLE_PURPOSE_VALUES.includes(p));
    if (badPurpose) {
      return NextResponse.json({ error: `Unknown payable purpose "${badPurpose}"` }, { status: 400 });
    }
    const payeeKind = searchParams.get("payeeKind") || "";
    const payeeRefId = searchParams.get("payeeRefId") || "";
    const payeeLabel = searchParams.get("payeeLabel") || "";
    const expenseCategory = searchParams.get("expenseCategory") || "";
    const expenseSubType = searchParams.get("expenseSubType") || "";
    const status = searchParams.get("status") || "";
    const dateFrom = searchParams.get("dateFrom") || "";
    const dateTo = searchParams.get("dateTo") || "";
    const search = searchParams.get("search") || "";
    const includeCancelled = searchParams.get("includeCancelled") === "true";
    const ageingBucket = searchParams.get("ageingBucket") || "";
    const outstandingOnly = searchParams.get("outstanding") === "true";
    const sort = searchParams.get("sort") || "";

    const meta = {};
    const key = cacheKey("finance", { route: "payables-list", ...Object.fromEntries(searchParams) }, session);
    const data = await cached(key, 120, () => computePayablesList({
      purposeList, payeeKind, payeeRefId, payeeLabel, expenseCategory, expenseSubType, status,
      dateFrom, dateTo, search, includeCancelled, ageingBucket, outstandingOnly, sort,
      session, branch: searchParams.get("branch") || "", page, limit,
    }), meta);
    const res = NextResponse.json(data);
    res.headers.set("X-Cache", meta.status);
    return res;
  } catch (error) {
    console.error("Error listing payables:", error);
    return NextResponse.json({ error: "Failed to fetch payables" }, { status: 500 });
  }
}

async function computePayablesList({
  purposeList, payeeKind, payeeRefId, payeeLabel, expenseCategory, expenseSubType, status,
  dateFrom, dateTo, search, includeCancelled, ageingBucket, outstandingOnly, sort,
  session, branch: branchParam, page, limit,
}) {
    const match = {};
    if (!includeCancelled) match.isCancelled = false;
    if (purposeList.length === 1) match.purpose = purposeList[0];
    else if (purposeList.length > 1) match.purpose = { $in: purposeList };
    if (payeeKind) match["payee.kind"] = payeeKind;
    if (payeeRefId) match["payee.refId"] = new mongoose.Types.ObjectId(payeeRefId);
    if (payeeLabel) match["payee.label"] = payeeLabel;
    const skipBranchFilter = payeeKind === "VENDOR" && !!payeeRefId;
    if (!skipBranchFilter) {
      Object.assign(match, resolveBranchFilter(session, branchParam));
    }
    if (expenseCategory) match.expenseCategory = expenseCategory;
    if (expenseSubType) match.expenseSubType = expenseSubType;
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
        { "payee.label": searchRegex },
        { expenseCategory: searchRegex },
        { expenseSubType: searchRegex },
        { remarks: searchRegex },
      ];
    }

    const txCollection = Transactions.collection.name;
    const scoped = scopedMerge(session, match, "branch", ENTITY_DATE_FIELD.Payable);
    const joins = buildPayableAggregationStages(txCollection);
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
            Payable.aggregate([{ $match: scoped }, ...joins, ...computed, sortStage, ...pageStages]),
            Payable.aggregate([{ $match: scoped }, ...joins, ...computed, { $count: "total" }]).then((r) => r[0]?.total || 0),
          ]
        : [
            Payable.aggregate([{ $match: scoped }, ...buildAgeingStages(), sortStage, ...pageStages, ...joins]),
            Payable.countDocuments(scoped),
          ],
    );

    
    const empIds = [
      ...new Set(
        rows
          .filter((r) => r.payee?.kind === "EMPLOYEE" && r.payee?.refId)
          .map((r) => String(r.payee.refId)),
      ),
    ];
    if (empIds.length) {
      const emps = await Employee.find(
        { _id: { $in: empIds.map((eid) => new mongoose.Types.ObjectId(eid)) } },
        { employeeId: 1, role: 1 },
      ).lean();
      const byId = new Map(emps.map((e) => [String(e._id), e]));
      rows.forEach((r) => {
        if (r.payee?.kind === "EMPLOYEE") {
          const e = byId.get(String(r.payee.refId));
          r.payeeCode = e?.employeeId || "";
          r.payeeRole = e?.role || "";
        }
      });
    }

    return {
      success: true,
      payables: rows,
      total,
      page,
      limit,
    };
}
