import { NextResponse } from "next/server";
import { mergeBranchFilter, sessionEntity } from "@/lib/entities";
// entity: date-field — filters collab clinics only (always Ryan's)
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import mongoose from "mongoose";
import connectDB from "@/lib/db";
import Transactions from "@/models/Transactions";
import Patient from "@/models/Patient";
import { COLLAB_BRANCHES } from "@/lib/branches";
import { cacheKey, cached } from "@/lib/cache";
import { computeCases } from "@/lib/finance/reports/collab";

const ALLOWED_ROLES = ["collab", "admin", "super-admin"];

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
    const limit = Math.min(200, Math.max(1, parseInt(searchParams.get("limit") || "20")));
    const clinic = searchParams.get("clinic") || "";
    const status = searchParams.get("status") || "";
    const patient = searchParams.get("patient") || "";
    const dateFrom = searchParams.get("dateFrom") || "";
    const dateTo = searchParams.get("dateTo") || "";
    const search = searchParams.get("search") || "";

    // Collab clinics are all Ryan Medihub books → a La Dolce view gets an empty result.
    const match = mergeBranchFilter(sessionEntity(session), { clinic: { $in: COLLAB_BRANCHES } }, "clinic");
    if (clinic) {
      if (!COLLAB_BRANCHES.includes(clinic)) {
        return NextResponse.json({ error: "Invalid clinic" }, { status: 400 });
      }
      match.clinic = mergeBranchFilter(sessionEntity(session), { clinic }, "clinic").clinic;
    }
    if (status) match.status = status;
    if (patient) match.patient = new mongoose.Types.ObjectId(patient);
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

    const txCollection = Transactions.collection.name;
    const patientCollection = Patient.collection.name;

    const meta = {};
    const key = cacheKey("finance", { route: "collab-cases", ...Object.fromEntries(searchParams) }, session);
    const { rows, total } = await cached(
      key, 120,
      () => computeCases({ match, search, page, limit, txCollection, patientCollection }),
      meta,
    );

    const res = NextResponse.json({ success: true, cases: rows, total, page, limit });
    res.headers.set("X-Cache", meta.status);
    return res;
  } catch (error) {
    console.error("Error listing collab cases:", error);
    return NextResponse.json({ error: "Failed to fetch collab cases" }, { status: 500 });
  }
}
