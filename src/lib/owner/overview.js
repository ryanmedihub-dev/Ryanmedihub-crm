// The overview page: every block is a department metric (parts 02–08), run in parallel. A block
// that fails comes back as { error } and the others still show.
import AdCampaign from "@/models/AdCampaign";
import { COLLAB_BRANCHES } from "@/lib/branches";
import { ATTENTION_THRESHOLDS as T } from "@/lib/owner/definitions";
import { staleDues } from "@/lib/owner/metrics/patients";
import { OwnerParamError } from "@/lib/owner/params";
import { addDays } from "@/lib/owner/periods";
import { runMetric } from "@/lib/owner/registry";

const DAY = 86_400_000;

export async function overview({ from, to, branch }, ctx, { today }) {
  const P = { from, to, branch };
  const single = from === to; // Today / Yesterday: the trend shows that day's month, to that day
  const monthFrom = `${to.slice(0, 8)}01`;
  const yesterday = addDays(today, -1);
  const clinic = COLLAB_BRANCHES.includes(branch) ? branch : undefined;
  const run = (id, params) => runMetric(id, params, ctx);

  const blocks = {
    sales: () => run("sales.kpis", P),
    bestDay: () => run("sales.topDays", { from: `${today.slice(0, 8)}01`, to: today, branch, order: "best", limit: 1 }),
    trend: () => run("sales.byGroup", { from: single ? monthFrom : from, to, branch, groupBy: "day" }),
    patients: () => run("patients.funnel", P),
    surgery: () => run("surgery.kpis", P),
    finance: () => run("finance.kpis", P),
    marketing: () => run("marketing.kpis", P),
    team: () => run("team.headcount", { branch }),
    inventory: () => run("inventory.kpis", {}),
    collab: () => (branch === "All" || branch === "COLLAB" || clinic ? run("collab.kpis", { from, to, clinic }) : null),
    hr: () => run("hr.kpis", P),
    agents: () => run("sales.agentLeaderboard", { ...P, role: "agent", limit: 3 }),
    counsellors: () => run("sales.agentLeaderboard", { ...P, role: "counsellor", limit: 3 }),
    attention: () => attention({ branch, yesterday }, ctx),
  };

  const names = Object.keys(blocks);
  const timed = names.map(async (name) => {
    const started = Date.now();
    try {
      return { data: await blocks[name]() };
    } catch (err) {
      if (!(err instanceof OwnerParamError)) console.error(`[owner] overview block ${name}`, err);
      return { error: err instanceof OwnerParamError ? err.message : "Something went wrong here. Try again." };
    } finally {
      if (process.env.NODE_ENV !== "production") console.log(`[owner] overview ${name}: ${Date.now() - started}ms`);
    }
  });
  const results = await Promise.all(timed);
  return Object.fromEntries(names.map((n, i) => [n, results[i]]));
}

// Needs attention: counts from the department metrics; only items above zero are kept.
async function attention({ branch, yesterday }, ctx) {
  const run = (id, params) => runMetric(id, params, ctx);
  const settle = (p) => p.then((v) => v, () => null); // one missing source drops its items only
  const [surgery, dues, finance, stock, onboarding, spend, active] = await Promise.all([
    settle(run("surgery.kpis", { from: yesterday, to: yesterday, branch })),
    settle(staleDues({ branch, minAmount: T.duesAmount, days: T.duesDays }, ctx)),
    settle(run("finance.attention", { branch })),
    settle(run("inventory.kpis", {})),
    settle(run("hr.onboarding", { status: "DOCS_PENDING" })),
    settle(run("marketing.kpis", { from: yesterday, to: yesterday, branch })),
    settle(AdCampaign.countDocuments({ status: "Active" })),
  ]);
  const stuck = onboarding?.rows.filter((o) => Date.now() - new Date(o.started).getTime() > T.onboardingStuckDays * DAY).length || 0;
  const fin = Object.fromEntries((finance?.items || []).map((i) => [i.key, i]));
  const items = [
    surgery && { key: "waiting", label: "Patients waiting for a surgery date", count: surgery.waiting, href: "/owner/surgery" },
    dues && { key: "dues", label: `Patients owing over ₹${(T.duesAmount / 1000).toLocaleString("en-IN")}k, no payment in ${T.duesDays}+ days`, count: dues.count, amount: dues.amount, href: "/owner/clinic/patients?status=dues#patients" },
    fin.overduePayables && { key: "payables", label: "Payables overdue", count: fin.overduePayables.count, amount: fin.overduePayables.amount, href: "/owner/finance?tab=pay" },
    fin.oldReceivables && { key: "receivables", label: "Money to receive, over 90 days old", count: fin.oldReceivables.count, amount: fin.oldReceivables.amount, href: "/owner/finance?tab=receive" },
    stock && { key: "expired", label: "Stock items expired", count: stock.expired, href: "/owner/inventory?status=expired" },
    stock && { key: "expiring", label: `Stock expiring in ${T.expiringDays} days`, count: stock.expiring30, href: "/owner/inventory?status=expiring30" },
    fin.suspense && { key: "suspense", label: "Suspense entries not resolved", count: fin.suspense.count, amount: fin.suspense.amount, href: "/owner/finance?tab=advances" },
    onboarding && { key: "onboarding", label: `Onboardings waiting for documents over ${T.onboardingStuckDays} days`, count: stuck, href: "/owner/people?tab=onboarding&onboarding=DOCS_PENDING" },
    spend && active && !spend.spend && { key: "spend", label: "No ad spend entered for yesterday", count: active, note: `${active} active campaigns`, href: "/owner/marketing?tab=spend" },
  ];
  return { items: items.filter((i) => i && i.count > 0) };
}
