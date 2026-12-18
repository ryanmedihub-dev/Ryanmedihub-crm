// Receipts vs payments reconciliation: cash-account opening / closing and the movements that are neither
// receipts nor payments. Moved out of /api/receipts-payments/reconciliation (owner panel v2 part 10a). No change in output.
// branchFilter: resolveBranchFilter(session, branch, "branch", { finance: true }) of the caller.
import { ENTITY } from "@/lib/entities";
import { accountsSync } from "@/lib/masterData";
import Transactions from "@/models/Transactions";
import { buildCashBasisMatch } from "@/lib/cashFlowAggregation";
import {
  getOpeningBalances,
  movementNetsByKind,
  round2,
} from "@/lib/accountBalances";

const LOAN_ACCOUNTS = ["Bajaj Loan", "Fibe Loan"];

export async function computeReconciliation({ entity, branchFilter, from, to, branch }) {
    const toPlusInstant = new Date(new Date(to).getTime() + 1);
    // Per request: a module-level list froze whatever master data held at cold start.
    const CASH_ACCOUNTS = accountsSync().filter((a) => !LOAN_ACCOUNTS.includes(a));

    // Receipts / payments tiles (receipts|payments/grouped) count every account, Bajaj / Fibe
    // included, but opening / closing here are cash accounts only. Same match as those tiles,
    // narrowed to the loan accounts, so the card can take the loan side back out.
    const loanMatch = buildCashBasisMatch({
      branchFilter,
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
