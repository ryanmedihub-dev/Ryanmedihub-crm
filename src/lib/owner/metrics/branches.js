// Branches side by side, and one branch's 360. Every figure is an existing metric run with a branch
// (or grouped by branch): no formula of its own.
import Patient from "@/models/Patient";
import { ALL_BRANCHES, COLLAB_BRANCHES, MAIN_BRANCHES } from "@/lib/branches";
import { entityOfBranch } from "@/lib/entities";
import { getPnlByBranch } from "@/lib/finance/reports/pnl";
import { percentOf } from "@/lib/owner/format";
import { list as alertList } from "@/lib/owner/alerts/store";
import { OwnerParamError, PERIOD_PROPS } from "@/lib/owner/params";
import { duesMatch } from "@/lib/owner/metrics/patients";
import { monthWindow, targetsWithProgress } from "@/lib/owner/metrics/targets";

const money = (n) => Math.round((n || 0) * 100) / 100;
const runner = async (ctx) => { const { runMetric } = await import("@/lib/owner/registry"); return (id, p) => runMetric(id, p, ctx); };
const groupOf = (b) => (MAIN_BRANCHES.includes(b) ? "main" : "collab");
const settle = (p) => p.then((v) => v, (e) => { console.error("[owner] branches", e); return null; });

// The month the period covers, when it is "this month so far" or one whole month: targets apply.
export function targetMonth({ from, to }, now = new Date()) {
  if (from.slice(0, 7) !== to.slice(0, 7) || !from.endsWith("-01")) return null;
  const [y, m] = from.split("-").map(Number);
  const w = monthWindow(y, m, now);
  return to === w.to || to === `${from.slice(0, 8)}${String(w.days).padStart(2, "0")}` ? { year: y, month: m } : null;
}
const booksOfCtx = (entity) => (entity === "RYAN" || entity === "LADOLCE" ? entity : "ALL");

async function branchTargets(p, ctx) {
  const tm = targetMonth(p);
  if (!tm) return new Map();
  const { rows } = await targetsWithProgress({ ...tm, books: booksOfCtx(ctx.entity), scope: "branch" });
  const by = new Map();
  for (const r of rows) (by.get(r.scopeId) || by.set(r.scopeId, {}).get(r.scopeId))[r.metric] = { target: r.target, achievement: r.achievement, pace: r.pace, status: r.status };
  return by;
}

/*
 * Every branch in the period: money, patients, surgeries, dues now, active staff, books P&L, targets.
 * only: these branches. full: also dues, staff and the books P&L (one Close Book run per branch); off for the Home strip.
 */
export async function branchList({ from, to, group = "all", only, full = true }, ctx) {
  const run = await runner(ctx);
  const P = { from, to, branch: "All" };
  const names = only || (group === "main" ? MAIN_BRANCHES : group === "collab" ? COLLAB_BRANCHES : ALL_BRANCHES);
  const [sales, funnel, surg, staff, targets, dues, fin] = await Promise.all([
    run("sales.byGroup", { ...P, groupBy: "branch" }),
    run("patients.funnel", { ...P, groupBy: "branch" }),
    run("surgery.byGroup", { ...P, groupBy: "branch" }),
    full ? run("team.headcount", { branch: "All" }) : null,
    settle(branchTargets({ from, to }, ctx)),
    // patients.pendingDues' own match, grouped: one query instead of one per branch.
    full ? Patient.aggregate([{ $match: duesMatch({}, ctx.entity) }, { $group: { _id: "$personal.branch", n: { $sum: 1 }, amount: { $sum: "$payments.pendingAmount" } } }]) : [],
    // The books P&L under finance.kpis, without its balances and previous period: every branch in one pass.
    full ? settle(getPnlByBranch({ from, to, selectedAccounts: [], entity: ctx.entity })) : null,
  ]);
  const by = (rows) => new Map(rows.map((r) => [r.key, r]));
  const s = by(sales.rows), f = by(funnel.rows), g = by(surg.rows), owed = new Map(dues.map((r) => [r._id, r]));
  const rows = names.map((b) => {
    const fr = f.get(b) || {}, fin_ = fin ? fin[b] || { income: 0, expense: 0, profit: 0 } : null;
    return {
      branch: b, group: groupOf(b), books: entityOfBranch(b),
      revenue: money(s.get(b)?.revenue), cashCollected: money(s.get(b)?.cashCollected),
      appointments: fr.appointments || 0, consulted: fr.consulted || 0, converted: fr.converted || 0, conversionRate: percentOf(fr.converted || 0, fr.consulted || 0),
      surgeries: g.get(b)?.surgeries || 0,
      ...(full && {
        duesPending: money(owed.get(b)?.amount), duesPatients: owed.get(b)?.n || 0, activeStaff: staff.byBranch[b] || 0,
        income: fin_ ? money(fin_.income) : null, expenses: fin_ ? money(fin_.expense) : null, profit: fin_ ? money(fin_.profit) : null,
      }),
      targets: targets?.get(b) || null,
    };
  });
  const total = money(sales.rows.reduce((t, r) => t + r.revenue, 0));
  for (const r of rows) r.revenueShare = percentOf(r.revenue, total);
  // Money and patients with a branch outside the list (old spellings, "No branch") stay visible.
  const known = new Set(ALL_BRANCHES);
  const other = {
    revenue: money(sales.rows.filter((r) => !known.has(r.key)).reduce((t, r) => t + r.revenue, 0)),
    appointments: funnel.rows.filter((r) => !known.has(r.key)).reduce((t, r) => t + r.appointments, 0),
  };
  return { rows, totalRevenue: total, other, targetMonth: targetMonth({ from, to }) };
}

// One branch: list row + trend, top agents / counsellors, surgeries by technique, payables, alerts.
export async function branchDetail({ branch, from, to }, ctx) {
  if (!ALL_BRANCHES.includes(branch)) throw new OwnerParamError("Unknown branch", 404);
  const run = await runner(ctx);
  const P = { from, to, branch };
  const [list, trend, agents, counsellors, techniques, finance, alerts] = await Promise.all([
    branchList({ from, to, only: [branch] }, ctx).then((l) => l.rows[0]),
    run("sales.byGroup", { ...P, groupBy: "day" }),
    run("sales.agentLeaderboard", { ...P, role: "agent", limit: 5 }),
    run("sales.agentLeaderboard", { ...P, role: "counsellor", limit: 5 }),
    run("surgery.byGroup", { ...P, groupBy: "technique" }),
    settle(run("finance.kpis", P)),
    alertList({ status: "open" }, ctx.entity, { page: 1, pageSize: 500 }).then((r) => r.rows.filter((a) => a.scope === `branch:${branch}`)),
  ]);
  return {
    ...list,
    trend: trend.rows.map((r) => ({ key: r.key, label: r.label, revenue: r.revenue, cashCollected: r.cashCollected })),
    topAgents: agents.rows.slice(0, 5).map((r) => ({ id: r.employeeId, name: r.name, revenue: r.revenue, patients: r.payingPatients })),
    topCounsellors: counsellors.rows.slice(0, 5).map((r) => ({ id: r.employeeId, name: r.name, revenue: r.revenue, patients: r.payingPatients })),
    techniques: techniques.rows,
    cashBank: finance?.cashBank ?? null, payablesPending: finance?.payablesPending ?? null, receivablesPending: finance?.receivablesPending ?? null,
    alerts,
  };
}

const schema = (properties, required = []) => ({ type: "object", properties, required, additionalProperties: false });
export const BRANCH_METRICS = [
  {
    id: "branches.list", department: "branches", title: "Branches side by side",
    description: "Every branch (main and collab) in the period: money earned, cash collected, expenses and profit from the books (Close Book P&L for that branch), appointments, came, converted, conversion %, surgeries, patient dues pending now (visited since 1 Jan 2026), active staff, share of money earned, and target achievement when the period is one month. Mumbai's figures from 1 Dec 2026 belong to La Dolce's books.",
    params: schema({ ...PERIOD_PROPS, group: { type: "string", enum: ["all", "main", "collab"] } }, ["from", "to"]), ai: true, maxRows: 40,
    run: (p, ctx) => branchList(p, ctx),
  },
  {
    id: "branches.detail", department: "branches", title: "One branch in full",
    description: "One branch in the period: everything in branches.list plus money earned per day, top 5 agents and counsellors by money from their patients, surgeries by technique, payables and receivables pending and cash & bank for that branch now, and its open alerts.",
    params: schema({ ...PERIOD_PROPS, branch: { type: "string", enum: ALL_BRANCHES } }, ["from", "to", "branch"]), ai: true,
    run: (p, ctx) => branchDetail(p, ctx),
  },
];

const n = (key, label, type = "number") => ({ key, label, type });
export const BRANCH_DATASETS = [
  {
    id: "branches.list", department: "branches", title: "Branches side by side",
    description: "One row per branch: money, books P&L, patients, surgeries, dues pending now and active staff.",
    filters: ["period", "group"],
    columns: [{ key: "branch", label: "Branch" }, { key: "group", label: "Type" }, n("revenue", "Money earned", "money"), n("cashCollected", "Cash collected", "money"), n("expenses", "Expenses (books)", "money"), n("profit", "Profit (books)", "money"),
      n("appointments", "Appointments"), n("consulted", "Came"), n("converted", "Converted"), n("conversionRate", "Conversion %"), n("surgeries", "Surgeries"), n("duesPending", "Dues pending now", "money"), n("duesPatients", "Patients who owe"),
      n("activeStaff", "Active staff"), n("revenueShare", "Share of money earned %"), n("targetPct", "Money target achieved %")],
    query: async ({ from, to, group }, ctx) => (await branchList({ from, to, group: group || "all" }, ctx)).rows.map((r) => ({ ...r, targetPct: r.targets?.revenue?.achievement ?? null })),
  },
];
