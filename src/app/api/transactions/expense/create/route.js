// Thin adapter: checks in lib/entryCore/preflight.js, all writes in createExpense (lib/entryCore/createExpense.js).
// entity: exempt — books enforced by preflightExpense (writeDenied, accountDenied) and createExpense (settlementDenied)
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import connectDB from "@/lib/db";
import { cacheInvalidate } from "@/lib/cache";
import { canWriteTransaction, writeForbidden } from "@/lib/transactionPermissions";
import { preflightExpense } from "@/lib/entryCore/preflight";
import { createExpense } from "@/lib/entryCore/createExpense";

const fail = ({ error, status, periodLocked, body }) =>
  NextResponse.json(body || { error, ...(periodLocked ? { periodLocked } : {}) }, { status });

export async function POST(req) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    await connectDB();
    const payload = await req.json();

    const forbidden = canWriteTransaction(session.user, "create", { ...payload, transactionCategory: "EXPENSE" });
    if (forbidden) return NextResponse.json(writeForbidden(forbidden), { status: 403 });

    const blocked = await preflightExpense({ session, payload });
    if (blocked) return fail(blocked);

    const result = await createExpense({ payload, session });
    if (result.error) return fail(result);

    await cacheInvalidate("finance", "owner", "patients");
    return NextResponse.json(
      {
        message: "Expense transaction created successfully",
        transaction: result.data,
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("Error creating expense transaction:", error);
    return NextResponse.json({ error: "Failed to create transaction" }, { status: 500 });
  }
}
