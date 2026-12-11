import { NextResponse } from "next/server";
import { ENTITY, mergeBranchFilter, sessionEntity } from "@/lib/entities";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import connectDB from "@/lib/db";
import { accountsSync } from "@/lib/masterData";
import { cacheKey, cached } from "@/lib/cache";
import { ALL_BRANCHES, resolveBranchFilter } from "@/lib/branches";
import Transactions from "@/models/Transactions";
import { buildCashBasisMatch } from "@/lib/cashFlowAggregation";
import {
  getOpeningBalances,
  movementNetsByKind,
  round2,
} from "@/lib/accountBalances";

const ALLOWED_ROLES = ["admin", "super-admin"];
const LOAN_ACCOUNTS = ["Bajaj Loan", "Fibe Loan"];

export async function GET(request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (!ALLOWED_ROLES.includes(session.user.role)) {
      return NextResponse.json({ error: "Forbidden — admin access required" }, { status: 403 });
    }

    await connectDB();

    const { searchParams } = new URL(request.url);
    const from = searchParams.get("from") || "";
    const to = searchParams.get("to") || new Date().toISOString();
    const branchParam = searchParams.get("branch") || "";
    const branch = branchParam && ALL_BRANCHES.includes(branchParam) ? branchParam : null;

    if (!from) {
      return NextResponse.json({ error: "from is required" }, { status: 400 });
    }

    const meta = {};
    const key = cacheKey("finance", { route: "receipts-payments-reconciliation", from, to: searchParams.get("to") || "", branch: branchParam }, session);
    const data = await cached(key, 120, () => computeReconciliation({ session, from, to, branch, branchParam }), meta);
    const res = NextResponse.json(data);
    res.headers.set("X-Cache", meta.status);
    return res;
  } catch (error) {
    console.error("Error building receipts/payments reconciliation:", error);
    return NextResponse.json({ error: "Failed to build reconciliation" }, { status: 500 });
  }
}

async function computeReconciliation({ session, from, to, branch, branchParam }) {
    const toPlusInstant = new Date(new Date(to).getTime() + 1);
    const entity = sessionEntity(session);
    // Per request: a module-level list froze whatever master data held at cold start.
    const CASH_ACCOUNTS = accountsSync().filter((a) => !LOAN_ACCOUNTS.includes(a));

    // Receipts / payments tiles (receipts|payments/grouped) count every account, Bajaj / Fibe
    // included, but opening / closing here are cash accounts only. Same match as those tiles,
    // narrowed to the loan accounts, so the card can take the loan side back out.
    const loanMatch = buildCashBasisMatch({
      branchFilter: resolveBranchFilter(session, branchParam, "branch", { finance: true }),
      to,
    });
    loanMatch.date = { $gte: new Date(from), $lte: new Date(to) };
    loanMatch.furtherMode = { $in: LOAN_ACCOUNTS };
    loanMatch.costType = { $in: ["Revenue", "Expenses"] };

    const [openings, closings, nets, loanRows] = await Promise.all([
      getOpeningBalances(CASH_ACCOUNTS, from, branch, entity),
      getOpeningBalances(CASH_ACCOUNTS, toPlusInstant, branch, entity),
      movementNetsByKind({ accounts: CASH_ACCOUNTS, from, to, branch, entity }),
      Transactions.aggregate([{ $match: loanMatch }, { $group: { _id: "$costType", total: { $sum: "$amount" } } }]),
    ]);

    const opening = round2(
      CASH_ACCOUNTS.reduce((s, a) => s + (openings[a]?.openingBalance || 0), 0),
    );
    const closing = round2(
      CASH_ACCOUNTS.reduce((s, a) => s + (closings[a]?.openingBalance || 0), 0),
    );
    const { contraNet, suspenseNet, borrowingNet, advanceNet } = nets;
    const loanTotal = (k) => loanRows.find((r) => r._id === k)?.total || 0;
    const loanReceipts = round2(loanTotal("Revenue"));
    const loanPayments = round2(loanTotal("Expenses"));

    return {
      success: true,
      opening,
      closing,
      contraNet,
      suspenseNet,
      borrowingNet,
      advanceNet,
      loanReceipts,
      loanPayments,
      // La Dolce: Bajaj / Fibe are Ryan's, so the Mumbai money on them is "Due from Ryan".
      loanIsInterCompany: entity === ENTITY.LADOLCE,
    };
}
