// Close-book cash flow: receipts and payments through the chosen accounts in a period.
// Moved out of the route (owner panel part 06a) so the owner panel calls the same code. No change in output.
// entity: exempt — the books come in as `entity` and are applied by buildBalanceMatch (and balanceScopes).
import Transactions from "@/models/Transactions";
import { buildBalanceMatch } from "@/lib/accountBalances";

export async function getCashFlow({ from, to, branch, selectedAccounts, entity }) {
    const match = buildBalanceMatch({ accounts: selectedAccounts, from, to, branch, entity: entity });

    const [receiptsAgg, paymentsAgg] = await Promise.all([
      Transactions.aggregate([
        { $match: { ...match, costType: "Revenue" } },
        { $group: { _id: null, total: { $sum: "$amount" } } },
      ]),
      Transactions.aggregate([
        { $match: { ...match, costType: "Expenses" } },
        { $group: { _id: null, total: { $sum: "$amount" } } },
      ]),
    ]);

    const round2 = (n) => Math.round((n || 0) * 100) / 100;
    const receipts = round2(receiptsAgg[0]?.total || 0);
    const payments = round2(paymentsAgg[0]?.total || 0);

    return { success: true, receipts, payments, balanceLeft: round2(receipts - payments) };
}
