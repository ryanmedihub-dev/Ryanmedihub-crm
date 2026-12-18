import { NextResponse } from "next/server";
import { sessionEntity } from "@/lib/entities";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import connectDB from "@/lib/db";
import { accountsSync } from "@/lib/masterData";
import { computeLedger } from "@/lib/finance/reports/ledger";
import { accountReadableBy } from "@/lib/accountRollup";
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
    // ?account= may repeat: the ledger then merges those accounts into one running balance.
    const accounts = [...new Set(searchParams.getAll("account"))].sort();
    const from = searchParams.get("from") || "";
    const to = searchParams.get("to") || "";
    const transactionCategory = searchParams.get("transactionCategory") || "";
    const method = searchParams.get("method") || "";
    const branch = searchParams.get("branch") || "";
    const page = Math.max(1, parseInt(searchParams.get("page") || "1"));
    const limit = Math.min(200, Math.max(1, parseInt(searchParams.get("limit") || "50")));

    if (!accounts.length || !accounts.every((a) => accountsSync().includes(a))) {
      return NextResponse.json(
        { error: `account is required and must be one of: ${accountsSync().join(", ")}` },
        { status: 400 },
      );
    }
    if (!from || !to) {
      return NextResponse.json({ error: "from and to dates are required" }, { status: 400 });
    }
    // Another books' account: 404 unless it holds mis-routed rows for these books (read-only).
    const readable = await Promise.all(accounts.map((a) => accountReadableBy(a, sessionEntity(session))));
    if (!readable.every(Boolean)) {
      return NextResponse.json({ error: "Account not found in these books" }, { status: 404 });
    }

    const meta = {};
    const key = cacheKey("finance", { route: "close-book-ledger", accounts, from, to, transactionCategory, method, branch, page, limit }, session);
    const data = await cached(key, 120, () => computeLedger({
      accounts, from, to, transactionCategory, method, branch, page, limit, entity: sessionEntity(session),
    }), meta);
    const res = NextResponse.json(data);
    res.headers.set("X-Cache", meta.status);
    return res;
  } catch (error) {
    console.error("Error building account ledger:", error);
    return NextResponse.json({ error: "Failed to build account ledger" }, { status: 500 });
  }
}
