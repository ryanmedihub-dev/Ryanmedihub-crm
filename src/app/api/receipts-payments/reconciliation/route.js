import { NextResponse } from "next/server";
import { ENTITY, mergeBranchFilter, sessionEntity } from "@/lib/entities";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import connectDB from "@/lib/db";
import { accountsSync } from "@/lib/masterData";
import { ALL_BRANCHES, resolveBranchFilter } from "@/lib/branches";
import Transactions from "@/models/Transactions";
import { buildCashBasisMatch } from "@/lib/cashFlowAggregation";
import {
  getOpeningBalances,
  computeContraMovements,
  computeSuspenseMovements,
  computeBorrowingMovements,
  computeAdvanceMovements,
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

    const [openings, closings, contraRows, suspenseRows, borrowingRows, advanceRows, loanRows] = await Promise.all([
      getOpeningBalances(CASH_ACCOUNTS, from, branch, entity),
      getOpeningBalances(CASH_ACCOUNTS, toPlusInstant, branch, entity),
      Promise.all(CASH_ACCOUNTS.map((a) => computeContraMovements(a, from, to, null, branch, entity))),
      Promise.all(CASH_ACCOUNTS.map((a) => computeSuspenseMovements(a, from, to, null, branch, entity))),
      Promise.all(CASH_ACCOUNTS.map((a) => computeBorrowingMovements(a, from, to, null, branch, entity))),
      Promise.all(CASH_ACCOUNTS.map((a) => computeAdvanceMovements(a, from, to, null, branch, entity))),
      Transactions.aggregate([{ $match: loanMatch }, { $group: { _id: "$costType", total: { $sum: "$amount" } } }]),
    ]);

    const opening = round2(
      CASH_ACCOUNTS.reduce((s, a) => s + (openings[a]?.openingBalance || 0), 0),
    );
    const closing = round2(
      CASH_ACCOUNTS.reduce((s, a) => s + (closings[a]?.openingBalance || 0), 0),
    );
    const contraNet = round2(contraRows.reduce((s, c) => s + (c.totalIn - c.totalOut), 0));
    const suspenseNet = round2(suspenseRows.reduce((s, c) => s + (c.totalIn - c.totalOut), 0));
    
    
    
    
    const borrowingNet = round2(borrowingRows.reduce((s, c) => s + (c.totalIn - c.totalOut), 0));
    const advanceNet = round2(advanceRows.reduce((s, c) => s + (c.totalIn - c.totalOut), 0));
    const loanTotal = (k) => loanRows.find((r) => r._id === k)?.total || 0;
    const loanReceipts = round2(loanTotal("Revenue"));
    const loanPayments = round2(loanTotal("Expenses"));

    return NextResponse.json({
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
    });
  } catch (error) {
    console.error("Error building receipts/payments reconciliation:", error);
    return NextResponse.json({ error: "Failed to build reconciliation" }, { status: 500 });
  }
}
