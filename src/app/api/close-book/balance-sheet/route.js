import { NextResponse } from "next/server";
import { sessionEntity } from "@/lib/entities";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import connectDB from "@/lib/db";
import { cacheKey, cached } from "@/lib/cache";
import { getBalanceSheet } from "@/lib/finance/reports/balanceSheet";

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
    const from = searchParams.get("from") || "";
    const to = searchParams.get("to") || "";
    const branch = searchParams.get("branch") || "";
    if (!from || !to) {
      return NextResponse.json({ error: "from and to dates are required" }, { status: 400 });
    }

    const meta = {};
    const key = cacheKey("finance", { route: "close-book-balance-sheet", from, to, branch }, session);
    const data = await cached(key, 120, () => getBalanceSheet({ from, to, branch, entity: sessionEntity(session) }), meta);
    const res = NextResponse.json(data);
    res.headers.set("X-Cache", meta.status);
    return res;
  } catch (error) {
    console.error("Error building balance sheet:", error);
    return NextResponse.json({ error: "Failed to build balance sheet" }, { status: 500 });
  }
}
