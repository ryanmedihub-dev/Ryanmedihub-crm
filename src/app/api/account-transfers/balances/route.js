import { NextResponse } from "next/server";
import { mergeBranchFilter, sessionEntity } from "@/lib/entities";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import connectDB from "@/lib/db";
import { accountsSync } from "@/lib/masterData";
import { getOpeningBalances } from "@/lib/accountBalances";
import { cacheKey, cached } from "@/lib/cache";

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
    const asOfParam = searchParams.get("asOf") || "";
    const asOf = asOfParam || new Date().toISOString();

    const meta = {};
    const key = cacheKey("finance", { route: "account-transfers-balances", asOf: asOfParam }, session);
    const data = await cached(key, 120, async () => {
      // Balance as of a moment = the opening of a period starting just after it (getAccountBalance).
      const openings = await getOpeningBalances(accountsSync(), new Date(new Date(asOf).getTime() + 1), null, sessionEntity(session));
      return { success: true, asOf, balances: Object.fromEntries(Object.entries(openings).map(([a, o]) => [a, o.openingBalance])) };
    }, meta);
    const res = NextResponse.json(data);
    res.headers.set("X-Cache", meta.status);
    return res;
  } catch (error) {
    console.error("Error computing account balances:", error);
    return NextResponse.json({ error: "Failed to compute balances" }, { status: 500 });
  }
}
