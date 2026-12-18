// Admin dashboard "expense by head": P&L expense (direct expenses + payables raised) split by head.
// Moved out of the route (owner panel part 06b) so the owner panel calls the same code. No change in output.
import { mergeBranchFilter, ENTITY_DATE_FIELD } from "@/lib/entities";
import Transactions from "@/models/Transactions";
import Payable from "@/models/Payable";
import { unsettledMethodsSync } from "@/lib/masterData";

// head (optional, owner panel v2 part 10): only that head, split by sub-type. Without it: unchanged.
export async function getExpenseByHead({ from, to, branch, selectedAccounts, limit, entity, head }) {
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
    const headOnly = head ? { expense: head === "Uncategorised" ? null : head } : {};
    const headOnlyPayable = head ? { expenseCategory: head === "Uncategorised" ? null : head } : {};

    const [directRows, payableRows] = await Promise.all([
      Transactions.aggregate([
        { $match: { ...txBase, ...headOnly, costType: "Expenses", payableId: null } },
        {
          $group: {
            _id: head ? { $ifNull: ["$expenseType", "Unspecified"] } : { $ifNull: ["$expense", "Uncategorised"] },
            total: { $sum: "$amount" },
            count: { $sum: 1 },
          },
        },
      ]),
      Payable.aggregate([
        { $match: { ...obligationBase, ...headOnlyPayable } },
        {
          $group: {
            _id: head ? { $ifNull: ["$expenseSubType", "Unspecified"] } : { $ifNull: ["$expenseCategory", "Uncategorised"] },
            total: { $sum: "$totalAmount" },
            count: { $sum: 1 },
          },
        },
      ]),
    ]);

    const round2 = (n) => Math.round((n || 0) * 100) / 100;
    const byHead = new Map();
    const add = (rows, field, countField) => {
      rows.forEach((r) => {
        const key = r._id || "Uncategorised";
        const entry = byHead.get(key) || {
          key,
          label: key,
          direct: 0,
          payable: 0,
          directCount: 0,
          payableCount: 0,
        };
        entry[field] += r.total || 0;
        entry[countField] += r.count || 0;
        byHead.set(key, entry);
      });
    };
    add(directRows, "direct", "directCount");
    add(payableRows, "payable", "payableCount");

    const all = [...byHead.values()]
      .map((e) => ({
        ...e,
        direct: round2(e.direct),
        payable: round2(e.payable),
        
        movement: round2(e.direct + e.payable),
        count: e.directCount + e.payableCount,
      }))
      .sort((a, b) => b.movement - a.movement);

    const grandTotal = round2(all.reduce((s, r) => s + r.movement, 0));

    return {
      success: true,
      rows: all.slice(0, limit),
      headCount: all.length,
      shownTotal: round2(all.slice(0, limit).reduce((s, r) => s + r.movement, 0)),
      grandTotal,
    };
}
