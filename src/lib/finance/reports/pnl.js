// Close-book P&L: income = direct revenue + receivables raised; expense = direct expenses + payables raised.
// Moved out of the route (owner panel part 06a) so the owner panel calls the same code. No change in output.
// getPnlByBranch: the same four sums grouped by branch in one pass (owner Branches page; Fixes 02, 5.4).
import { mergeBranchFilter, ENTITY_DATE_FIELD } from "@/lib/entities";
import Transactions from "@/models/Transactions";
import Payable from "@/models/Payable";
import Receivable from "@/models/Receivable";
import { unsettledMethodsSync } from "@/lib/masterData";

const round2 = (n) => Math.round((n || 0) * 100) / 100;

// The four sums, grouped by groupId (null = one total).
function pnlSums({ from, to, branch, selectedAccounts, entity }, groupId) {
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

    return Promise.all([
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
        { $group: { _id: groupId, total: { $sum: "$amount" } } },
      ]),
      Transactions.aggregate([
        { $match: { ...txBase, costType: "Expenses", payableId: null } },
        { $group: { _id: groupId, total: { $sum: "$amount" } } },
      ]),
      Receivable.aggregate([
        { $match: obligationBase },
        { $group: { _id: groupId, total: { $sum: "$totalAmount" } } },
      ]),
      Payable.aggregate([
        { $match: obligationBase },
        { $group: { _id: groupId, total: { $sum: "$totalAmount" } } },
      ]),
    ]);
}

const figures = (rev, exp, rec, pay) => {
    const income = round2((rev || 0) + (rec || 0));
    const expense = round2((exp || 0) + (pay || 0));
    return { income, expense, profit: round2(income - expense) };
};

export async function getPnl(args) {
    const [rev, exp, rec, pay] = await pnlSums(args, null);
    return { success: true, ...figures(rev[0]?.total, exp[0]?.total, rec[0]?.total, pay[0]?.total) };
}

// { [branch]: { income, expense, profit } } for every branch with any figure; the same numbers as
// getPnl({ ...args, branch }) per branch, in four queries instead of four per branch.
export async function getPnlByBranch(args) {
    const sums = await pnlSums({ ...args, branch: undefined }, "$branch");
    const maps = sums.map((rows) => new Map(rows.map((r) => [r._id, r.total])));
    const keys = new Set(sums.flatMap((rows) => rows.map((r) => r._id)));
    return Object.fromEntries([...keys].map((b) => [b, figures(...maps.map((m) => m.get(b)))]));
}
