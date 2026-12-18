import { NextResponse } from "next/server";
import { sessionEntity } from "@/lib/entities";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import connectDB from "@/lib/db";
import { resolveBranchFilter } from "@/lib/branches";
import { computeAccountsRollup } from "@/lib/finance/reports/accountsRollup";
import { cacheKey, cached } from "@/lib/cache";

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
    const filter = searchParams.get("filter") || "";
    const from = searchParams.get("from") || "";
    const toParam = searchParams.get("to") || ""; // the key must not carry the current instant
    const to = toParam || new Date().toISOString();
    const branchParam = searchParams.get("branch") || "";
    const seriesDays = searchParams.get("series") || "";
    const accountsParam = searchParams.get("accounts") || "";

    const branchFilterObj = resolveBranchFilter(session, branchParam);
    const branch = typeof branchFilterObj.branch === "string" ? branchFilterObj.branch : "";

    const meta = {};
    const key = cacheKey("finance", { route: "close-book-accounts", filter, from, to: toParam, branch, seriesDays, accountsParam }, session);
    const data = await cached(key, 120, () => computeAccountsRollup({
      filter, from, to, branch, seriesDays, accountsParam, entity: sessionEntity(session),
    }), meta);
    const res = NextResponse.json(data);
    res.headers.set("X-Cache", meta.status);
    return res;
  } catch (error) {
    console.error("Error building account rollup:", error);
    return NextResponse.json({ error: "Failed to load accounts" }, { status: 500 });
  }
}
