import { NextResponse } from "next/server";
import { sessionEntity } from "@/lib/entities";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import connectDB from "@/lib/db";
import { resolveBranchFilter } from "@/lib/branches";
import { cacheKey, cached } from "@/lib/cache";
import { assetsOverview, liabilitiesOverview } from "@/lib/finance/reports/closeBookOverview";

export const revalidate = 0;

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
    const side = searchParams.get("side") === "liabilities" ? "liabilities" : "assets";
    const branchFilterObj = resolveBranchFilter(session, searchParams.get("branch") || "");
    const branch = typeof branchFilterObj.branch === "string" ? branchFilterObj.branch : "";
    const to = searchParams.get("to") || new Date().toISOString().slice(0, 10);

    const meta = {};
    const key = cacheKey("finance", { route: "close-book-overview", side, branch, to }, session);
    const payload = await cached(key, 120, async () => {
      const data =
        side === "liabilities"
          ? await liabilitiesOverview({ branch, to, entity: sessionEntity(session) })
          : await assetsOverview({ branch, to, entity: sessionEntity(session) });
      return { success: true, asOf: to, ...data };
    }, meta);

    return NextResponse.json(payload, {
      headers: { "Cache-Control": "s-maxage=0, stale-while-revalidate=30", "X-Cache": meta.status },
    });
  } catch (error) {
    console.error("Error building ledger overview:", error);
    return NextResponse.json({ error: "Failed to build overview" }, { status: 500 });
  }
}
