// Close-book P&L: income = direct revenue + receivables raised; expense = direct expenses + payables raised.
// Moved out of the route (owner panel part 06a) so the owner panel calls the same code. No change in output.
import { mergeBranchFilter, ENTITY_DATE_FIELD } from "@/lib/entities";
import Transactions from "@/models/Transactions";
import Payable from "@/models/Payable";
import Receivable from "@/models/Receivable";
import { unsettledMethodsSync } from "@/lib/masterData";

export async function getPnl({ from, to, branch, selectedAccounts, entity }) {
    const dateRange = {};
    if (from) dateRange.$gte = new Date(from);
    if (to) dateRange.$lte = new Date(to);

    const txBase = {
      approvalStatus: { $nin: ["PENDING", "REJECTED"] },
      method: { $nin: unsettledMethodsSync() },
    };
    if (Object.keys(dateRange).length) txBase.date = dateRange;
    if (branch) txBase.branch = branch;
    if (selectedAccounts.length > 0) txBase.furtherMode = { $in: selectedAccounts };
    Object.assign(txBase, mergeBranchFilter(entity, txBase));

    const obligationBase = { isCancelled: { $ne: true }, excludeFromPnl: { $ne: true } };
    if (Object.keys(dateRange).length) obligationBase.createdAt = dateRange;
    if (branch) obligationBase.branch = branch;
    Object.assign(obligationBase, mergeBranchFilter(entity, obligationBase, "branch", ENTITY_DATE_FIELD.Payable));

    const [directRevenueAgg, directExpenseAgg, receivablesRaisedAgg, payablesRaisedAgg] = await Promise.all([
      Transactions.aggregate([
        {
          $match: {
            ...txBase,
            costType: "Revenue",
            receivableId: null,
            $or: [
              { receivableAllocations: { $exists: false } },
              { receivableAllocations: { $size: 0 } },
            ],
          },
        },
        { $group: { _id: null, total: { $sum: "$amount" } } },
      ]),
      Transactions.aggregate([
        { $match: { ...txBase, costType: "Expenses", payableId: null } },
        { $group: { _id: null, total: { $sum: "$amount" } } },
      ]),
      Receivable.aggregate([
        { $match: obligationBase },
        { $group: { _id: null, total: { $sum: "$totalAmount" } } },
      ]),
      Payable.aggregate([
        { $match: obligationBase },
        { $group: { _id: null, total: { $sum: "$totalAmount" } } },
      ]),
    ]);

    const round2 = (n) => Math.round((n || 0) * 100) / 100;
    const income = round2((directRevenueAgg[0]?.total || 0) + (receivablesRaisedAgg[0]?.total || 0));
    const expense = round2((directExpenseAgg[0]?.total || 0) + (payablesRaisedAgg[0]?.total || 0));

    return { success: true, income, expense, profit: round2(income - expense) };
}
