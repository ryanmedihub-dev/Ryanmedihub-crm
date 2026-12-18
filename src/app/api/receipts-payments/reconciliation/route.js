import { NextResponse } from "next/server";
import { sessionEntity } from "@/lib/entities";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import connectDB from "@/lib/db";
import { cacheKey, cached } from "@/lib/cache";
import { ALL_BRANCHES, resolveBranchFilter } from "@/lib/branches";
import { computeReconciliation } from "@/lib/finance/reports/reconciliation";

const ALLOWED_ROLES = ["admin", "super-admin"];

export async function GET(request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (!ALLOWED_ROLES.includes(session.user.role)) {
      return NextResponse.json({ error: "Forbidden — admin access required" }, { status: 403 });
    }

    await connectDB();

    const { searchParams } = new URL(request.url);
    const from = searchParams.get("from") || "";
    const to = searchParams.get("to") || new Date().toISOString();
    const branchParam = searchParams.get("branch") || "";
    const branch = branchParam && ALL_BRANCHES.includes(branchParam) ? branchParam : null;

    if (!from) {
      return NextResponse.json({ error: "from is required" }, { status: 400 });
    }

    const meta = {};
    const key = cacheKey("finance", { route: "receipts-payments-reconciliation", from, to: searchParams.get("to") || "", branch: branchParam }, session);
    const data = await cached(key, 120, () => computeReconciliation({ entity: sessionEntity(session), branchFilter: resolveBranchFilter(session, branchParam, "branch", { finance: true }), from, to, branch }), meta);
    const res = NextResponse.json(data);
    res.headers.set("X-Cache", meta.status);
    return res;
  } catch (error) {
    console.error("Error building receipts/payments reconciliation:", error);
    return NextResponse.json({ error: "Failed to build reconciliation" }, { status: 500 });
  }
}
