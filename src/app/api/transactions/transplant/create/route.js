// Thin adapter: checks in lib/entryCore/preflight.js, all writes in createTransplant (lib/entryCore/createRevenue.js).
// entity: exempt — books enforced by preflightRevenue (writeDenied, accountDenied)
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import connectDB from "@/lib/db";
import { cacheInvalidate } from "@/lib/cache";
import { canWriteTransaction, writeForbidden } from "@/lib/transactionPermissions";
import { preflightRevenue } from "@/lib/entryCore/preflight";
import { createTransplant } from "@/lib/entryCore/createRevenue";

const fail = ({ error, status, periodLocked, body }) =>
  NextResponse.json(
    body || { success: false, message: error, ...(periodLocked ? { periodLocked } : {}) },
    { status },
  );

export async function POST(req) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.name || !session?.user?.email || !session?.user?.branch) {
      return NextResponse.json({ success: false, message: "Unauthorized. Please login." }, { status: 401 });
    }

    await connectDB();
    const payload = await req.json();

    const forbidden = canWriteTransaction(session.user, "create", payload);
    if (forbidden) return NextResponse.json(writeForbidden(forbidden), { status: 403 });

    const blocked = await preflightRevenue({ session, payload });
    if (blocked) return fail(blocked);

    const result = await createTransplant({ payload, session });
    if (result.error) return fail(result);

    await cacheInvalidate("finance", "owner", "patients");
    return NextResponse.json(
      {
        success: true,
        message: "Transplant transaction created successfully",
        data: result.data,
        updatedPatient: result.updatedPatient,
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("Transplant transaction creation error:", error);
    if (error.name === "ValidationError") {
      return NextResponse.json({ success: false, message: error.message }, { status: 400 });
    }
    return NextResponse.json({ success: false, message: "Internal server error" }, { status: 500 });
  }
}
