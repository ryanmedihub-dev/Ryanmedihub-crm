// entity: exempt — alert rules read all books; each finding is tagged with its books (booksOf / entityOfRow) and the API filters by the active books.
// Sales (CRM data): agents whose conversion fell, agents bringing nobody. Calls rules come with callby;
// sales.behindTarget comes with targets (part 04).
import Employee from "@/models/Employee";
import Patient from "@/models/Patient";
import { DIRECT_CLINIC_EMPLOYEE_IDS, roleGroupOf } from "@/lib/owner/definitions";
import { CONVERTED_STATUSES, NOT_CONSULTED_STATUSES } from "@/lib/owner/matches";
import { booksOf, finding, groupBy, plural } from "@/lib/owner/alerts/findings";
import { daysAgo } from "@/lib/owner/alerts/time";
import { percentOf } from "@/lib/owner/format";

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
    description: "Active agents with at least minAppointments appointments in the last 30 days whose conversion rate is below ratio × their rate in the 90 days before.",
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
      return stats.flatMap((r) => {
        const recent = { appointments: r.r_appointments, consulted: r.r_consulted, converted: r.r_converted };
        const earlier = { appointments: r.e_appointments, consulted: r.e_consulted, converted: r.e_converted };
        if (!conversionDropped({ recent, earlier }, s)) return [];
        const a = byId.get(String(r._id));
        return [finding(SALES_RULES[0], {
          scope: `employee:${r._id}`, entity: booksOf(a.branch, now),
          title: `${a.name}'s conversion fell to ${percentOf(recent.converted, recent.consulted) ?? 0}% (was ${percentOf(earlier.converted, earlier.consulted)}%)`,
          detail: `Last 30 days: ${recent.appointments} appointments, ${recent.consulted} came, ${recent.converted} converted. The 90 days before: ${earlier.consulted} came, ${earlier.converted} converted.`,
          count: recent.appointments, href: agentHref(r._id),
          items: [{ type: "employee", id: String(r._id), label: a.name, sub: [a.role, a.branch].filter(Boolean).join(" · "), href: agentHref(r._id) }],
        })];
      });
    },
  },
  {
    id: "sales.agentNoPatients", department: "sales", title: "Agents with no new patients",
    description: "Active agents who joined more than joinedDays ago and added no patient in the last N days. One alert per branch.",
    defaultSeverity: "info", settings: { days: 7, joinedDays: 14 },
    run: async (s, { now }) => {
      const agents = (await activeAgents()).filter((a) => a.dateOfJoining && new Date(a.dateOfJoining) < daysAgo(now, s.joinedDays));
      const busy = new Set((await Patient.distinct("personal.reference", { "personal.reference": { $in: agents.map((a) => a._id) }, createdAt: { $gte: daysAgo(now, s.days) } })).map(String));
      const idle = agents.filter((a) => !busy.has(String(a._id)));
      const byBranch = groupBy(idle, (a) => a.branch || "No branch");
      return [...byBranch].map(([branch, list]) => finding(SALES_RULES[1], {
        scope: `branch:${branch}`, entity: booksOf(branch, now),
        title: `${plural(list.length, "agent")} added no patient in ${s.days} days · ${branch}`,
        detail: `Active agents, joined more than ${s.joinedDays} days ago.`,
        count: list.length, href: `/owner/sales/agents?branch=${encodeURIComponent(branch)}&noPatientsDays=${s.days}`,
        items: list.map((a) => ({ type: "employee", id: String(a._id), label: a.name, sub: a.role, href: agentHref(a._id) })),
      }));
    },
  },
];
