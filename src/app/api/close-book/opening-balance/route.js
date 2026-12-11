import { NextResponse } from "next/server";
import { CUTOVER_DATE, ENTITY, ENTITY_CUTOVER, rowAllowed, sessionEntity } from "@/lib/entities";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import connectDB from "@/lib/db";
import AccountPeriod, { periodEntityMatch, periodEntityOf } from "@/models/AccountPeriod";
import { accountsForEntitySync, accountsSync } from "@/lib/masterData";
import { cacheInvalidate } from "@/lib/cache";
import { closeBookEntity } from "@/lib/entityContext";
import { ALL_BRANCHES } from "@/lib/branches";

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
    const branchParam = searchParams.get("branch") || "";
    if (branchParam && !ALL_BRANCHES.includes(branchParam)) {
      return NextResponse.json(
        { error: `branch must be one of: ${ALL_BRANCHES.join(", ")}` },
        { status: 400 },
      );
    }
    const branch = branchParam || null;

    const seeds = await AccountPeriod.find({
      account: { $in: accountsSync() },
      isClosed: true,
      totalIn: 0,
      totalOut: 0,
      transactionCount: 0,
    })
      .sort({ periodEnd: 1 })
      .lean()
      // Branch seeds of the active books; company-level (branch: null) seeds of those books.
      // ponytail: the Combined view lists Ryan's company seeds only (one row per account here);
      // show both books side by side if La Dolce starts using company-level seeds.
      .then((rows) => {
        const entity = sessionEntity(session);
        const companyBooks = entity === "ALL" ? "RYAN" : entity;
        return rows.filter((s) => (s.branch ? rowAllowed(entity, { branch: s.branch, date: s.periodStart }) : periodEntityOf(s) === companyBooks));
      });

    const pick = new Map();
    for (const s of seeds) {
      const key = `${s.account}|${s.branch ?? ""}`;
      if (!pick.has(key)) pick.set(key, s);
    }

    const branchesOf = (account) =>
      [...pick.values()]
        .filter((s) => s.account === account && s.branch)
        .map((s) => ({ branch: s.branch, openingBalance: s.openingBalance, asOf: s.periodEnd }));

    const openingBalances = accountsSync().map((account) => {
      const branchRows = branchesOf(account);

      if (!branch) {
        const companySeed = pick.get(`${account}|`);
        if (branchRows.length > 0) {
          const total = branchRows.reduce((t, b) => t + (b.openingBalance || 0), 0);
          return {
            account,
            branch: null,
            openingBalance: Math.round(total * 100) / 100,
            asOf: branchRows.reduce((l, b) => (!l || b.asOf > l ? b.asOf : l), null),
            notes: "",
            set: true,
            derivedFromBranches: true,
            branches: branchRows,
          };
        }
        return {
          account,
          branch: null,
          openingBalance: companySeed?.openingBalance ?? null,
          asOf: companySeed?.periodEnd ?? null,
          notes: companySeed?.notes || "",
          set: !!companySeed,
          derivedFromBranches: false,
          branches: [],
        };
      }

      const s = pick.get(`${account}|${branch}`);
      return {
        account,
        branch,
        openingBalance: s?.openingBalance ?? null,
        asOf: s?.periodEnd ?? null,
        notes: s?.notes || "",
        set: !!s,
        derivedFromBranches: false,
        branches: branchRows,
      };
    });

    return NextResponse.json({ success: true, branch, openingBalances });
  } catch (error) {
    console.error("Error reading opening balances:", error);
    return NextResponse.json({ error: "Failed to read opening balances" }, { status: 500 });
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

    const { account, openingBalance, asOf, notes, branch: branchInput } = await req.json();

    // Before the cutover every account was Ryan's: a Ryan seed dated earlier may use any account.
    const usable = entity === ENTITY.RYAN && asOf && new Date(asOf) < CUTOVER_DATE ? accountsSync() : accountsForEntitySync(entity);
    if (!usable.includes(account)) {
      return NextResponse.json(
        { error: `account must be one of: ${usable.join(", ")}` },
        { status: 400 },
      );
    }
    if (branchInput && !ALL_BRANCHES.includes(branchInput)) {
      return NextResponse.json(
        { error: `branch must be one of: ${ALL_BRANCHES.join(", ")}` },
        { status: 400 },
      );
    }
    const branch = branchInput || null;
    if (branch && !rowAllowed(entity, { branch, date: asOf ? new Date(asOf) : new Date() })) {
      return NextResponse.json({ error: `${branch} is not part of the books you are setting opening balances for.` }, { status: 400 });
    }
    if (entity === ENTITY.LADOLCE && asOf && new Date(asOf) < CUTOVER_DATE) {
      return NextResponse.json({ error: `La Dolce's books start on ${ENTITY_CUTOVER} — its opening balances can't be dated earlier.` }, { status: 400 });
    }
    const amount = Number(openingBalance);
    if (!Number.isFinite(amount)) {
      return NextResponse.json({ error: "openingBalance must be a number" }, { status: 400 });
    }
    if (!asOf) {
      return NextResponse.json({ error: "asOf date is required" }, { status: 400 });
    }
    const asOfDate = new Date(asOf);
    if (Number.isNaN(asOfDate.getTime())) {
      return NextResponse.json({ error: "asOf is not a valid date" }, { status: 400 });
    }

    const seed = await AccountPeriod.findOneAndUpdate(
      { account, branch, ...(branch ? {} : periodEntityMatch(entity)), periodStart: asOfDate, periodEnd: asOfDate },
      {
        $set: {
          account,
          branch,
          entity,
          periodStart: asOfDate,
          periodEnd: asOfDate,
          openingBalance: amount,
          totalIn: 0,
          totalOut: 0,
          closingBalance: amount,
          transactionCount: 0,
          isClosed: true,
          closedBy: { name: session.user.name, email: session.user.email },
          closedAt: new Date(),
          notes:
            notes ||
            (branch
              ? `Manually entered opening balance — ${branch}`
              : "Manually entered opening balance"),
        },
      },
      { returnDocument: 'after', upsert: true, setDefaultsOnInsert: true },
    );

    await cacheInvalidate("finance", "owner", "reports");
    return NextResponse.json({ success: true, openingBalance: seed }, { status: 201 });
  } catch (error) {
    if (error?.code === 11000) {
      return NextResponse.json(
        { error: "An opening balance already exists for this account and date." },
        { status: 409 },
      );
    }
    console.error("Error saving opening balance:", error);
    return NextResponse.json({ error: "Failed to save opening balance" }, { status: 500 });
  }
}
