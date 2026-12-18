// entity: exempt — alert rules read all books; each finding is tagged with its books (booksOf / entityOfRow) and the API filters by the active books.
// Sales (CRM data): agents whose conversion fell, agents bringing nobody, targets falling behind.
// Calls rules come with callby.
import Employee from "@/models/Employee";
import Patient from "@/models/Patient";
import { DIRECT_CLINIC_EMPLOYEE_IDS, roleGroupOf } from "@/lib/owner/definitions";
import { CONVERTED_STATUSES, NOT_CONSULTED_STATUSES } from "@/lib/owner/matches";
import { booksOf, branchParam, groupFindings, plural } from "@/lib/owner/alerts/findings";
import { daysAgo, istToday } from "@/lib/owner/alerts/time";
import { formatMoney, percentOf } from "@/lib/owner/format";
import { MONEY_METRICS, monthWindow, targetsWithProgress } from "@/lib/owner/metrics/targets";
import OwnerTarget from "@/models/OwnerTarget";

const TARGET_ENTITY = { ALL: "SHARED", RYAN: "RYAN", LADOLCE: "LADOLCE" };
const TARGET_HREF = { company: () => "/owner/settings", branch: (id) => `/owner/branches/${encodeURIComponent(id)}`, tl: () => "/owner/sales/teams", agent: (id) => `/owner/sales/agents/${id}`, counsellor: (id) => `/owner/clinic/counsellors/${id}` };
const fig = (m, v) => (MONEY_METRICS.includes(m) ? formatMoney(Math.round(v)) : Math.round(v).toLocaleString("en-IN"));

const agentHref = (id) => `/owner/sales/agents/${id}`;
const activeAgents = async () => (await Employee.find({ isactive: true, mergedInto: null, _id: { $nin: DIRECT_CLINIC_EMPLOYEE_IDS } }).select("name role branch dateOfJoining employeeId").lean())
  .filter((e) => roleGroupOf(e.role) === "agents");

// Pure: did an agent's conversion (converted ÷ consulted) fall below ratio × their earlier rate?
export function conversionDropped({ recent, earlier }, { minAppointments, ratio }) {
  if (recent.appointments < minAppointments || !earlier.consulted || !earlier.converted) return false;
  const before = earlier.converted / earlier.consulted;
  const now = recent.consulted ? recent.converted / recent.consulted : 0;
  return now < before * ratio;
}

export const SALES_RULES = [
  {
    id: "sales.agentConversionDrop", department: "sales", title: "Agent conversion dropped",
    description: "Active agents with at least minAppointments appointments in the last 30 days whose conversion rate is below ratio × their rate in the 90 days before. One alert per branch; the agents are listed inside.",
    defaultSeverity: "warning", settings: { minAppointments: 10, ratio: 0.5 },
    run: async (s, { now }) => {
      const agents = await activeAgents();
      const cut = daysAgo(now, 30);
      const win = (inWindow) => ({
        appointments: { $sum: { $cond: [inWindow, 1, 0] } },
        consulted: { $sum: { $cond: [{ $and: [inWindow, { $not: [{ $in: ["$ops.status", NOT_CONSULTED_STATUSES] }] }] }, 1, 0] } },
        converted: { $sum: { $cond: [{ $and: [inWindow, { $in: ["$ops.status", CONVERTED_STATUSES] }] }, 1, 0] } },
      });
      const recentW = { $gte: ["$personal.visitDate", cut] }, earlierW = { $lt: ["$personal.visitDate", cut] };
      const stats = await Patient.aggregate([
        { $match: { "personal.reference": { $in: agents.map((a) => a._id) }, "personal.visitDate": { $gte: daysAgo(now, 120), $lte: now } } },
        { $group: { _id: "$personal.reference", ...Object.fromEntries(Object.entries(win(recentW)).map(([k, v]) => [`r_${k}`, v])), ...Object.fromEntries(Object.entries(win(earlierW)).map(([k, v]) => [`e_${k}`, v])) } },
      ]);
      const byId = new Map(agents.map((a) => [String(a._id), a]));
      const dropped = stats.flatMap((r) => {
        const recent = { appointments: r.r_appointments, consulted: r.r_consulted, converted: r.r_converted };
        const earlier = { appointments: r.e_appointments, consulted: r.e_consulted, converted: r.e_converted };
        const a = byId.get(String(r._id));
        return a && conversionDropped({ recent, earlier }, s) ? [{ id: String(r._id), a, recent, earlier }] : [];
      });
      return groupFindings(SALES_RULES[0], dropped, {
        scopeOf: (d) => `branch:${d.a.branch || "No branch"}`, keyOf: (d) => `employee:${d.id}`, booksOf: (d) => booksOf(d.a.branch, now),
        build: (list, { label }) => ({
          title: `${plural(list.length, "agent")}' conversion dropped · ${label}`,
          detail: "Conversion (converted ÷ came) in the last 30 days against the 90 days before. Each agent below.",
          href: `/owner/sales/agents?branch=${encodeURIComponent(branchParam(label))}`,
          items: list.map(({ id, a, recent, earlier }) => ({ type: "employee", id, label: a.name, href: agentHref(id),
            sub: `${percentOf(recent.converted, recent.consulted) ?? 0}% now (was ${percentOf(earlier.converted, earlier.consulted)}%) · ${recent.appointments} appointments, ${recent.consulted} came, ${recent.converted} converted` })),
        }),
      });
    },
  },
  {
    id: "sales.agentNoPatients", department: "sales", title: "Agents with no new patients",
    description: "Active agents who joined more than joinedDays ago and added no patient in the last N days. One alert per branch, only when at least minAgents agents are idle there.",
    defaultSeverity: "info", settings: { days: 7, joinedDays: 14, minAgents: 10 },
    run: async (s, { now }) => {
      const agents = (await activeAgents()).filter((a) => a.dateOfJoining && new Date(a.dateOfJoining) < daysAgo(now, s.joinedDays));
      const busy = new Set((await Patient.distinct("personal.reference", { "personal.reference": { $in: agents.map((a) => a._id) }, createdAt: { $gte: daysAgo(now, s.days) } })).map(String));
      const idle = agents.filter((a) => !busy.has(String(a._id)));
      return groupFindings(SALES_RULES[1], idle, {
        scopeOf: (a) => `branch:${a.branch || "No branch"}`, keyOf: (a) => `employee:${a._id}`, booksOf: (a) => booksOf(a.branch, now),
        build: (list, { label: branch }) => list.length < s.minAgents ? null : ({
          title: `${plural(list.length, "agent")} added no patient in ${s.days} days · ${branch}`,
          detail: `Active agents, joined more than ${s.joinedDays} days ago.`,
          href: `/owner/sales/agents?branch=${encodeURIComponent(branchParam(branch))}&noPatientsDays=${s.days}`,
          items: list.map((a) => ({ type: "employee", id: String(a._id), label: a.name, sub: a.role, href: agentHref(a._id) })),
        }),
      });
    },
  },
];

// From fromDay of the month: a branch, TL, agent, counsellor or the company more than 20 points behind
// the month's pace on a target (targets.progress status "behind"). One alert per branch target and one
// for the people (company, TLs, agents, counsellors) per books; each target behind is an item.
SALES_RULES.push({
  id: "sales.behindTarget", department: "sales", title: "Behind target",
  description: "From the fromDay of the month: targets where achievement is more than 20 points under the month's pace (Settings → Targets).",
  defaultSeverity: "warning", settings: { fromDay: 7 },
  run: async (s, { now }) => {
    const [y, m] = istToday(now).split("-").map(Number);
    const win = monthWindow(y, m, now);
    if (win.state !== "current" || win.elapsed < s.fromDay) return [];
    const books = await OwnerTarget.distinct("books", { year: win.year, month: win.month });
    const out = [];
    for (const b of books) {
      const { rows } = await targetsWithProgress({ year: win.year, month: win.month, books: b, now });
      out.push(...groupFindings(SALES_RULE_BEHIND, rows.filter((r) => r.status === "behind"), {
        scopeOf: (r) => (r.scope === "branch" ? `target:${b}:branch:${r.scopeId}` : `target:${b}:people`),
        keyOf: (r) => `${r.scope}:${r.scopeId || "company"}:${r.metric}:${win.year}-${win.month}:${b}`,
        booksOf: () => TARGET_ENTITY[b],
        build: (list) => {
          const r0 = list[0];
          const who = new Set(list.map((r) => `${r.scope}:${r.scopeId}`));
          return {
            title: r0.scope === "branch" ? `${r0.name} is behind target on ${plural(list.length, "metric")}` : `${plural(who.size, "person", "people")} behind target on ${plural(list.length, "metric")}`,
            detail: "Achievement more than 20 points under the month's pace. Each target below.",
            href: r0.scope === "branch" ? TARGET_HREF.branch(r0.scopeId) : "/owner/settings",
            items: list.map((r) => ({ type: r.scope, id: r.scopeId || "company", label: `${r.name} · ${r.metricLabel}`, sub: `${fig(r.metric, r.actual)} of ${fig(r.metric, r.target)} (${r.achievement}%, pace ${r.pace}%)`, href: TARGET_HREF[r.scope](r.scopeId) })),
          };
        },
      }));
    }
    return out;
  },
});
const SALES_RULE_BEHIND = SALES_RULES.at(-1);
