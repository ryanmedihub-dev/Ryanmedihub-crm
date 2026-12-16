// Thin adapter: checks in lib/entryCore/preflight.js, all writes in createService (lib/entryCore/createRevenue.js).
// entity: exempt — books enforced by preflightRevenue (writeDenied, accountDenied)
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import connectDB from "@/lib/db";
import { cacheInvalidate } from "@/lib/cache";
import { canWriteTransaction, writeForbidden } from "@/lib/transactionPermissions";
import { preflightRevenue } from "@/lib/entryCore/preflight";
import { createService } from "@/lib/entryCore/createRevenue";

const fail = ({ error, status, periodLocked, body }) =>
  NextResponse.json(body || { error, ...(periodLocked ? { periodLocked } : {}) }, { status });

export async function POST(req) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    await connectDB();
    const payload = await req.json();

    const forbidden = canWriteTransaction(session.user, "create", payload);
    if (forbidden) return NextResponse.json(writeForbidden(forbidden), { status: 403 });

    const blocked = await preflightRevenue({ session, payload });
    if (blocked) return fail(blocked);

    const result = await createService({ payload, session });
    if (result.error) return fail(result);

    await cacheInvalidate("finance", "owner", "patients");
    return NextResponse.json(
      {
        message: `${result.data.length} service transaction(s) created successfully`,
        transactions: result.data,
        batchId: result.batchId,
        summary: result.summary,
        updatedPatient: result.updatedPatient,
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("Error creating service transaction:", error);
    return NextResponse.json({ error: "Failed to create transaction" }, { status: 500 });
  }
}
