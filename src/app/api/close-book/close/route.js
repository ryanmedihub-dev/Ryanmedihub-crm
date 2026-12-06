import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import mongoose from "mongoose";
import connectDB from "@/lib/db";
import AccountPeriod, { periodEntityMatch } from "@/models/AccountPeriod";
import { accountsForEntitySync, accountsSync } from "@/lib/masterData";
import { CUTOVER_DATE, ENTITY, ENTITY_CUTOVER } from "@/lib/entities";
import { closeBookEntity } from "@/lib/entityContext";
import { computePeriodFigures } from "@/lib/accountPeriods";
import { cacheInvalidate } from "@/lib/cache";

const ALLOWED_ROLES = ["admin", "super-admin"];
const LADOLCE_STARTS = `La Dolce's books start on ${ENTITY_CUTOVER} — a La Dolce period can't begin before that.`;

// Accounts of the books being closed (own + SHARED). Before the cutover every account was Ryan's,
// so a Ryan period starting before it may close any account.
function parseAccounts(param, entity, from) {
  const usable = entity === ENTITY.RYAN && from && new Date(from) < CUTOVER_DATE ? accountsSync() : accountsForEntitySync(entity);
  if (!param) return usable;
  const wanted = param.split(",").map((a) => a.trim()).filter(Boolean);
  return wanted.filter((a) => usable.includes(a));
}

export async function GET(request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (!ALLOWED_ROLES.includes(session.user.role)) {
      return NextResponse.json({ error: "Forbidden — admin access required" }, { status: 403 });
    }
    await connectDB();
    const books = closeBookEntity(session);
    if (books.error) return NextResponse.json({ error: books.error }, { status: 400 });
    const entity = books.entity;

    const { searchParams } = new URL(request.url);
    const from = searchParams.get("from");
    const to = searchParams.get("to");
    const accounts = parseAccounts(searchParams.get("accounts"), entity, from);
    if (!from || !to) {
      return NextResponse.json({ error: "from and to dates are required" }, { status: 400 });
    }
    if (entity === ENTITY.LADOLCE && new Date(from) < CUTOVER_DATE) {
      return NextResponse.json({ error: LADOLCE_STARTS }, { status: 400 });
    }
    if (new Date(from).getTime() >= new Date(to).getTime()) {
      return NextResponse.json(
        { error: "A closing period must span time — 'to' has to be after 'from'." },
        { status: 400 },
      );
    }

    const preview = await Promise.all(
      accounts.map(async (account) => {
        const figures = await computePeriodFigures(account, from, to, null, entity);
        const existing = await AccountPeriod.findOne({
          account,
          branch: null,
          ...periodEntityMatch(entity),
          periodStart: new Date(from),
          periodEnd: new Date(to),
        }).lean();
        return {
          account,
          ...figures,
          alreadyClosed: !!existing?.isClosed,
          existingClosedAt: existing?.closedAt || null,
        };
      }),
    );

    return NextResponse.json({
      success: true,
      entity,
      period: { from, to },
      accounts: preview,
      grandTotal: preview.reduce(
        (a, p) => ({
          openingBalance: a.openingBalance + p.openingBalance,
          totalIn: a.totalIn + p.totalIn,
          totalOut: a.totalOut + p.totalOut,
          closingBalance: a.closingBalance + p.closingBalance,
          transactionCount: a.transactionCount + p.transactionCount,
        }),
        { openingBalance: 0, totalIn: 0, totalOut: 0, closingBalance: 0, transactionCount: 0 },
      ),
    });
  } catch (error) {
    console.error("Error previewing period close:", error);
    return NextResponse.json({ error: "Failed to preview period close" }, { status: 500 });
  }
}

export async function POST(req) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (!ALLOWED_ROLES.includes(session.user.role)) {
      return NextResponse.json({ error: "Forbidden — admin access required" }, { status: 403 });
    }
    await connectDB();
    const books = closeBookEntity(session);
    if (books.error) return NextResponse.json({ error: books.error }, { status: 400 });
    const entity = books.entity;

    const { from, to, accounts: requested, notes } = await req.json();
    const accounts = parseAccounts(Array.isArray(requested) ? requested.join(",") : requested, entity, from);

    if (!from || !to) {
      return NextResponse.json({ error: "from and to dates are required" }, { status: 400 });
    }
    if (entity === ENTITY.LADOLCE && new Date(from) < CUTOVER_DATE) {
      return NextResponse.json({ error: LADOLCE_STARTS }, { status: 400 });
    }
    if (!accounts.length) {
      return NextResponse.json({ error: "Select at least one valid account" }, { status: 400 });
    }
    const periodStart = new Date(from);
    const periodEnd = new Date(to);
    if (periodStart.getTime() >= periodEnd.getTime()) {
      return NextResponse.json(
        { error: "A closing period must span time — 'to' has to be after 'from'." },
        { status: 400 },
      );
    }

    const actor = { name: session.user.name, email: session.user.email };

    const already = await AccountPeriod.find({
      account: { $in: accounts },
      branch: null,
      ...periodEntityMatch(entity),
      periodStart,
      periodEnd,
      isClosed: true,
    }).lean();
    if (already.length) {
      return NextResponse.json(
        {
          error: `Already closed for this period: ${already.map((a) => a.account).join(", ")}. Reopen before closing again.`,
          alreadyClosed: already.map((a) => a.account),
        },
        { status: 409 },
      );
    }

    const dbSession = await mongoose.startSession();
    let closed = [];
    try {
      await dbSession.withTransaction(async () => {
        closed = [];
        for (const account of accounts) {
          const figures = await computePeriodFigures(account, periodStart, periodEnd, dbSession, entity);
          const [doc] = await AccountPeriod.findOneAndUpdate(
            { account, branch: null, ...periodEntityMatch(entity), periodStart, periodEnd },
            {
              $set: {
                account,
                branch: null,
                entity,
                periodStart,
                periodEnd,
                ...figures,
                isClosed: true,
                closedBy: actor,
                closedAt: new Date(),
                notes: notes || "",
              },
              $push: {
                log: {
                  action: "Closed",
                  reason: notes || "Period closed",
                  newClosingBalance: figures.closingBalance,
                  performedBy: actor,
                  performedAt: new Date(),
                },
              },
            },
            { returnDocument: 'after', upsert: true, setDefaultsOnInsert: true, session: dbSession },
          ).then((d) => [d]);
          closed.push(doc);
        }
      });
    } finally {
      await dbSession.endSession();
    }

    await cacheInvalidate("finance", "owner", "reports");
    return NextResponse.json(
      {
        success: true,
        message: `Closed ${closed.length} account${closed.length === 1 ? "" : "s"} of the ${entity === "LADOLCE" ? "La Dolce" : "Ryan Medihub"} books for this period`,
        periods: closed,
      },
      { status: 201 },
    );
  } catch (error) {
    if (error?.code === 11000) {
      return NextResponse.json(
        { error: "A snapshot already exists for one of these accounts and this period." },
        { status: 409 },
      );
    }
    console.error("Error closing period:", error);
    return NextResponse.json({ error: "Failed to close period" }, { status: 500 });
  }
}
