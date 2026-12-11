import { NextResponse } from "next/server";
import { mergeBranchFilter, sessionEntity } from "@/lib/entities";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import connectDB from "@/lib/db";
import Transactions from "@/models/Transactions";
import { accountsSync } from "@/lib/masterData";
import {
  balanceScopes,
  buildBalanceMatch,
  buildContraUnionStage,
  buildSuspenseUnionStage,
  getOpeningBalances,
  round2,
  TRANSACTION_MOVEMENTS_BY_ACCOUNT,
} from "@/lib/accountBalances";
import { cacheKey, cached } from "@/lib/cache";
import { lateRowAccounts, visibleToEntity } from "@/lib/accountRollup";
import { getInterCompanyDue, interCompanyLine } from "@/lib/interCompany";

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
    const data = await cached(key, 120, () => computeBalanceSheet({ from, to, branch, entity: sessionEntity(session) }), meta);
    const res = NextResponse.json(data);
    res.headers.set("X-Cache", meta.status);
    return res;
  } catch (error) {
    console.error("Error building balance sheet:", error);
    return NextResponse.json({ error: "Failed to build balance sheet" }, { status: 500 });
  }
}

async function computeBalanceSheet({ from, to, branch, entity }) {
    const started = Date.now();

    // Bajaj / Fibe: every branch's rows for Ryan / Combined, absent for La Dolce (balanceScopes).
    const scopes = balanceScopes(accountsSync(), entity);
    const movementsFor = ({ entity: e, accounts: accs }) => Transactions.aggregate([
      { $match: buildBalanceMatch({ accounts: accs, from, to, branch, entity: e }) },
      ...TRANSACTION_MOVEMENTS_BY_ACCOUNT,
      buildContraUnionStage({ from, to, branch, entity: e }),
      buildSuspenseUnionStage({ from, to, branch, entity: e }),
      { $match: { account: { $in: accs } } },
      {
        $group: {
          _id: "$account",
          totalIn: { $sum: "$in" },
          totalOut: { $sum: "$out" },
          transactionCount: { $sum: { $cond: ["$isContra", 0, { $ifNull: ["$count", 1] }] } },
          contraCount: { $sum: { $cond: ["$isContra", 1, 0] } },
          suspenseCount: { $sum: { $cond: ["$isSuspense", 1, 0] } },
        },
      },
    ]);
    const [openings, movementRows, due, late, [unattributed]] = await Promise.all([
      getOpeningBalances(scopes.flatMap((s) => s.accounts), from, branch || null, entity),
      Promise.all(scopes.map(movementsFor)).then((r) => r.flat()),
      getInterCompanyDue({ to, branch }),
      lateRowAccounts({ accounts: scopes.flatMap((s) => s.accounts), entity, to, branch }),
      Transactions.aggregate([
        {
          $match: {
            ...buildBalanceMatch({ accounts: accountsSync(), from, to, branch, entity }),
            furtherMode: { $in: [null, ""] },
          },
        },
        { $group: { _id: null, count: { $sum: 1 }, amount: { $sum: "$amount" } } },
      ]),
    ]);

    const elapsedMs = Date.now() - started;
    const byAccount = new Map(movementRows.map((r) => [r._id, r]));

    const accounts = visibleToEntity(scopes.flatMap((s) => s.accounts).map((account) => {
      const m = byAccount.get(account);
      const openingBalance = round2(openings[account].openingBalance);
      const totalIn = round2(m?.totalIn || 0);
      const totalOut = round2(m?.totalOut || 0);
      return {
        account,
        openingBalance,
        openingBalanceSeeded: openings[account].seeded,
        totalIn,
        totalOut,
        closingBalance: round2(openingBalance + totalIn - totalOut),
        transactionCount: m?.transactionCount || 0,
        contraCount: m?.contraCount || 0,
        suspenseCount: m?.suspenseCount || 0,
      };
    }), entity, {
      key: "account",
      late,
      to,
      active: (a) => a.transactionCount || a.contraCount || a.suspenseCount || a.openingBalance || a.totalIn || a.totalOut,
    });

    const grandTotal = accounts.reduce(
      (acc, a) => ({
        openingBalance: round2(acc.openingBalance + a.openingBalance),
        totalIn: round2(acc.totalIn + a.totalIn),
        totalOut: round2(acc.totalOut + a.totalOut),
        closingBalance: round2(acc.closingBalance + a.closingBalance),
        transactionCount: acc.transactionCount + a.transactionCount,
      }),
      { openingBalance: 0, totalIn: 0, totalOut: 0, closingBalance: 0, transactionCount: 0 },
    );

    return {
      success: true,
      period: { from, to },
      accounts,
      grandTotal,
      unattributed: {
        count: unattributed?.count || 0,
        amount: round2(unattributed?.amount || 0),
      },
      // Mumbai money on Ryan's Bajaj / Fibe as of `to`: La Dolce asset / Ryan liability; null when Combined.
      interCompany: interCompanyLine(entity, due),
      elapsedMs,
    };
}
