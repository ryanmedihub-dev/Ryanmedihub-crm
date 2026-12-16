import { NextResponse } from "next/server";
import { mergeBranchFilter, sessionEntity } from "@/lib/entities";
// entity: date-field — filters collab clinics only (always Ryan's)
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import connectDB from "@/lib/db";
import Transactions from "@/models/Transactions";
import { COLLAB_BRANCHES } from "@/lib/branches";
import { cacheKey, cached } from "@/lib/cache";
import { computeBalances } from "@/lib/finance/reports/collab";

const ALLOWED_ROLES = ["collab", "admin", "super-admin"];

export async function GET(request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!ALLOWED_ROLES.includes(session.user.role)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    await connectDB();

    const { searchParams } = new URL(request.url);
    const clinicParam = searchParams.get("clinic") || "";
    if (clinicParam && !COLLAB_BRANCHES.includes(clinicParam)) {
      return NextResponse.json({ error: "Invalid clinic" }, { status: 400 });
    }

    // Collab clinics are all Ryan Medihub books → a La Dolce view gets an empty result.
    const clinicMatch = mergeBranchFilter(sessionEntity(session), { clinic: clinicParam ? clinicParam : { $in: COLLAB_BRANCHES } }, "clinic").clinic;
    const txCollection = Transactions.collection.name;

    const meta = {};
    const key = cacheKey("finance", { route: "collab-balances", clinic: clinicParam }, session);
    const { balances, totals } = await cached(key, 120, () => computeBalances(clinicMatch, txCollection), meta);

    const res = NextResponse.json({ success: true, balances, ...totals });
    res.headers.set("X-Cache", meta.status);
    return res;
  } catch (error) {
    console.error("Error building collab balances:", error);
    return NextResponse.json({ error: "Failed to fetch collab balances" }, { status: 500 });
  }
}
