import { NextResponse } from "next/server";
import { sessionEntity } from "@/lib/entities";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import connectDB from "@/lib/db";
import { accountsSync } from "@/lib/masterData";
import { getExpenseByHead } from "@/lib/finance/reports/expenseByHead";
import { cacheKey, cached } from "@/lib/cache";
const ALLOWED_ROLES = ["admin", "super-admin", "owner"];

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
    const to = searchParams.get("to") || "";
    const branch = searchParams.get("branch") || "";
    const accountsParam = searchParams.get("accounts") || "";
    const limit = Math.min(50, Math.max(1, parseInt(searchParams.get("limit") || "10")));
    const selectedAccounts = accountsParam
      ? accountsParam.split(",").filter((a) => accountsSync().includes(a))
      : [];

    const meta = {};
    const key = cacheKey("finance", { route: "admin-expense-by-head", from, to, branch, accounts: selectedAccounts.join(","), limit }, session);
    const data = await cached(key, 60, () => getExpenseByHead({ from, to, branch, selectedAccounts, limit, entity: sessionEntity(session) }), meta);
    const res = NextResponse.json(data);
    res.headers.set("X-Cache", meta.status);
    return res;
  } catch (error) {
    console.error("Error computing expense by head:", error);
    return NextResponse.json({ error: "Failed to compute expense by head" }, { status: 500 });
  }
}
