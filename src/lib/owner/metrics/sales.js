// Sales & revenue figures.
import Transactions from "@/models/Transactions";
import { nonCashMethodsSync } from "@/lib/masterData";
import { revenueTxnMatch, txnMatch } from "@/lib/owner/matches";
import { BRANCH_PROP, PERIOD_PROPS } from "@/lib/owner/params";
import { previousPeriod } from "@/lib/owner/periods";

async function kpisFor(params, ctx) {
  const [r] = await Transactions.aggregate([
    { $match: txnMatch(revenueTxnMatch(), params, ctx.entity) },
    {
      $group: {
        _id: null,
        revenue: { $sum: "$amount" },
        cashCollected: { $sum: { $cond: [{ $in: ["$method", nonCashMethodsSync()] }, 0, "$amount"] } },
        transactions: { $sum: 1 },
        patients: { $addToSet: "$patient" },
      },
    },
  ]);
  return {
    revenue: r?.revenue || 0,
    cashCollected: r?.cashCollected || 0,
    transactions: r?.transactions || 0,
    patientsPaying: (r?.patients || []).filter(Boolean).length,
  };
}

export const SALES_METRICS = [
  {
    id: "sales.kpis",
    department: "sales",
    title: "Sales totals",
    description: "Money earned, money received, number of payments and number of paying patients in a period, with the same figures for the period before.",
    params: { type: "object", properties: { ...PERIOD_PROPS, ...BRANCH_PROP }, required: ["from", "to"], additionalProperties: false },
    ai: true,
    run: async (params, ctx) => {
      const before = previousPeriod(params);
      const [current, previous] = await Promise.all([kpisFor(params, ctx), kpisFor({ ...params, ...before }, ctx)]);
      return { ...current, previous, previousPeriod: before };
    },
  },
];
