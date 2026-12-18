// Home in one call: every block is a department metric, run in parallel. A block that fails comes
// back as { error } and the others still show.
import { COLLAB_BRANCHES, MAIN_BRANCHES } from "@/lib/branches";
import { previousMonth } from "@/lib/owner/alerts/rules/people";
import { list as alertList } from "@/lib/owner/alerts/store";
import { percentOf } from "@/lib/owner/format";
import { notConvertedCount } from "@/lib/owner/metrics/clinic";
import { branchList } from "@/lib/owner/metrics/branches";
import { targetsWithProgress } from "@/lib/owner/metrics/targets";
import { OwnerParamError } from "@/lib/owner/params";
import { runMetric } from "@/lib/owner/registry";

// The page loads in two calls (Fixes 02, 5.7): the figures at the top first, the rest after.
export const CRITICAL_BLOCKS = ["sales", "patients", "followUps", "surgery", "surgeryToday", "finance", "alerts"];
const inPart = (name, part) => (part === "critical" ? CRITICAL_BLOCKS.includes(name) : part === "secondary" ? !CRITICAL_BLOCKS.includes(name) : true);

// part: "critical" / "secondary" / none (every block).
export async function overview({ from, to, branch }, ctx, { today, part }) {
  const P = { from, to, branch };
  // The trend and sparklines: the period's days; for one day, its month up to that day.
  const days = { from: from === to ? `${to.slice(0, 8)}01` : from, to, branch };
  const clinic = COLLAB_BRANCHES.includes(branch) ? branch : undefined;
  const run = (id, params) => runMetric(id, params, ctx);
  // Today is usually the period itself: then the request memo (memo.js) reads its surgeries once.
  const surgery = () => run("surgery.kpis", P);
  const ot = () => run("surgery.kpis", { from: today, to: today, branch });

  const blocks = {
    sales: () => run("sales.kpis", P),
    trend: () => run("sales.byGroup", { ...days, groupBy: "day" }),
    patientDays: async () => (await run("patients.funnel", { ...days, groupBy: "day" })).rows.map((r) => ({ key: r.key, appointments: r.appointments, converted: r.converted })),
    surgeryDays: async () => (await run("surgery.byGroup", { ...days, groupBy: "day" })).rows.map((r) => ({ key: r.key, surgeries: r.surgeries })),
    patients: () => run("patients.funnel", P),
    followUps: async () => ({ count: await notConvertedCount({ branch }, ctx) }),
    surgery,
    surgeryToday: async () => { const s = await ot(); return { count: s.surgeries + s.scheduled }; },
    finance: () => run("finance.kpis", P),
    marketing: () => run("marketing.kpis", P),
    agents: () => broughtByAgents(P, run),
    team: () => run("team.headcount", { branch }),
    payroll: async () => { const r = await run("team.payroll", { ...previousMonth(new Date()), branch, purpose: "SALARY" }); return { month: r.month, year: r.year, pending: r.totals.salary.pending, notRaised: r.totals.notRaised }; },
    inventory: () => run("inventory.kpis", {}),
    collab: () => (branch === "All" || branch === "COLLAB" || clinic ? run("collab.kpis", { from, to, clinic }) : null),
    branches: () => branchStrip({ from, to }, ctx),
    targets: () => targetsOf({ to, branch }, ctx),
    alerts: () => alertList({ status: "open" }, ctx.entity, { page: 1, pageSize: 8 }),
  };

  const names = Object.keys(blocks).filter((n) => inPart(n, part));
  const results = await Promise.all(names.map(async (name) => {
    const started = Date.now();
    try {
      return { data: await blocks[name]() };
    } catch (err) {
      if (!(err instanceof OwnerParamError)) console.error(`[owner] overview block ${name}`, err);
      return { error: err instanceof OwnerParamError ? err.message : "Something went wrong here. Try again." };
    } finally {
      if (process.env.NODE_ENV !== "production") console.log(`[owner] overview ${name}: ${Date.now() - started}ms`);
    }
  }));
  return Object.fromEntries(names.map((n, i) => [n, results[i]]));
}

// Patients agents brought (direct clinic and "no agent" left out), their conversion, and the top team leader.
async function broughtByAgents(P, run) {
  const [funnel, teams] = await Promise.all([run("patients.funnel", { ...P, groupBy: "agent" }), run("team.tlTeams", P)]);
  const rows = funnel.rows.filter((r) => !r.bucket);
  const sum = (k) => rows.reduce((t, r) => t + r[k], 0);
  const top = teams.rows[0];
  return { brought: sum("appointments"), conversionRate: percentOf(sum("converted"), sum("consulted")), topTl: top?.revenue > 0 ? { name: top.tl, revenue: top.revenue } : null };
}

// One row per main branch + one for all collab cities. Always every branch, whatever the branch filter.
async function branchStrip(period, ctx) {
  const { rows } = await branchList({ ...period, full: false }, ctx);
  const pick = (r) => ({ key: r.branch, label: r.branch, revenue: r.revenue, appointments: r.appointments, converted: r.converted, surgeries: r.surgeries, target: r.targets?.revenue || null });
  const collab = rows.filter((r) => r.group === "collab");
  const sum = (k) => collab.reduce((t, r) => t + r[k], 0);
  return {
    rows: [
      ...rows.filter((r) => MAIN_BRANCHES.includes(r.branch)).map(pick),
      { key: "COLLAB", label: `Collab (${COLLAB_BRANCHES.length} cities)`, revenue: sum("revenue"), appointments: sum("appointments"), converted: sum("converted"), surgeries: sum("surgeries"), target: null },
    ],
  };
}

// The company's (or the chosen branch's) targets for the month `to` is in: tile bars and the pace line.
async function targetsOf({ to, branch }, ctx) {
  if (branch === "MAIN" || branch === "COLLAB") return { rows: [], days: 0 };
  const [year, month] = to.split("-").map(Number);
  const t = await targetsWithProgress({ year, month, books: ctx.entity, scope: branch === "All" ? "company" : "branch", scopeId: branch === "All" ? "" : branch });
  return { rows: t.rows, days: t.window.days };
}
