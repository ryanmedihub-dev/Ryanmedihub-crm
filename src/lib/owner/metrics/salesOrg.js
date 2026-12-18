// The sales department: managers → team leaders → agents, and what each brought in.
// The branch filter is the patient's (and the payment's) branch, so agents + other staff + direct clinic
// + unattributed always add up to the panel's own totals. An agent = role group Agents, or Management
// when patients are referenced to them. Agents who left count when they have figures in the period.
import Employee from "@/models/Employee";
import Leads from "@/models/Leads";
import Patient from "@/models/Patient";
import TlManagerMap from "@/models/TlManagerMap";
import { IST_TZ, istDayBucket, todayISTKey, toISTDateKey } from "@/lib/dates";
import { list as alertList } from "@/lib/owner/alerts/store";
import { DIRECT_CLINIC_EMPLOYEE_IDS, DIRECT_KEY, STATUS_LABELS, isDirectClinic, roleGroupOf } from "@/lib/owner/definitions";
import { formatBucket, percentOf } from "@/lib/owner/format";
import { creditLeads } from "@/lib/owner/marketing";
import { CONVERTED_STATUSES, NOT_CONSULTED_STATUSES, branchMatch } from "@/lib/owner/matches";
import { canonicalId } from "@/lib/owner/merged";
import { STEP_KEYS, funnelRow, periodMatch, steps } from "@/lib/owner/metrics/patients";
import { leaderboard } from "@/lib/owner/metrics/sales";
import { targetMonth } from "@/lib/owner/metrics/branches";
import { monthWindow, parseBooks, parseMonth, targetsWithProgress } from "@/lib/owner/metrics/targets";
import { findEmployee, incentiveRows, payroll } from "@/lib/owner/metrics/team";
import { BRANCH_PROP, LIST_PROPS, OwnerParamError, PERIOD_PROPS } from "@/lib/owner/params";
import { NO_TL, employeeIds, mergedMap, tlKey } from "@/lib/owner/people";
import { addDays, bucketsOf, dateMatch, previousPeriod } from "@/lib/owner/periods";
import { normalizePhone } from "@/lib/phone";

const money = (n) => Math.round((n || 0) * 100) / 100;
const NONE = "none";
const SUMS = ["patientsAdded", ...STEP_KEYS, "revenue"];
const SHOWN = ["patientsAdded", "appointments", "consulted", "converted", "fullyPaid", "surgeryDone", "revenue"];
export const MIN_APPOINTMENTS = 10; // a conversion % on fewer appointments isn't ranked
export const inBranch = (branch, own) => { const m = branchMatch(branch, "b").b; return m === undefined || (m.$in ? m.$in.includes(own ?? null) : m === own); };
const zero = () => Object.fromEntries(SUMS.map((k) => [k, 0]));
const addTo = (t, r) => { for (const k of SUMS) t[k] += r[k] || 0; return t; };
export const sumOf = (rows) => rows.reduce(addTo, zero());
// Figures as shown: rounded money, conversion = converted ÷ came, money per converted patient.
export const figures = (t) => ({
  ...Object.fromEntries(SHOWN.map((k) => [k, k === "revenue" ? money(t[k]) : t[k]])),
  conversionRate: percentOf(t.converted, t.consulted),
  avgPerConverted: t.converted ? money(t.revenue / t.converted) : null,
});

// ── The patient journey per referrer, the same steps as patients.funnel ──
// split: also by day / month / branch. Referrer: employee id after merges, "direct", or "none".
const SPLIT = { day: istDayBucket("$personal.visitDate"), month: { $dateToString: { format: "%Y-%m", timezone: IST_TZ, date: "$personal.visitDate" } }, branch: { $ifNull: ["$personal.branch", ""] } };
const whoOf = (map, ref) => { if (!ref) return NONE; const id = canonicalId(map, ref); return isDirectClinic(id) ? DIRECT_KEY : id; };
async function journey(p, ctx, { split, ids } = {}) {
  const [found, map] = await Promise.all([
    Patient.aggregate([
      { $match: { $and: [periodMatch(p, ctx.entity), ...(ids ? [{ "personal.reference": { $in: ids } }] : [])] } },
      { $group: { _id: { who: "$personal.reference", ...(split && { key: SPLIT[split] }) }, ...steps() } },
    ]),
    mergedMap(),
  ]);
  return found.map((r) => ({ ...r, who: whoOf(map, r._id.who), key: r._id.key }));
}

// ── Targets ──
// One target stands for a person in a list: converted first, then money, then whatever is set.
const TARGET_ORDER = ["converted", "revenue", "appointments", "cashCollected", "consulted", "newPatients"];
export const mainTarget = (rows = []) => TARGET_ORDER.map((m) => rows.find((r) => r.metric === m)).find(Boolean) || null;
export async function periodTargets(p, ctx) {
  const tm = targetMonth(p); // only "this month so far" or a whole month has targets
  const rows = tm ? (await targetsWithProgress({ ...tm, books: parseBooks(undefined, ctx.entity) })).rows : [];
  const of = (scope) => {
    const by = new Map();
    for (const r of rows.filter((x) => x.scope === scope)) { const k = scope === "tl" ? tlKey(r.scopeId) : r.scopeId; by.set(k, [...(by.get(k) || []), r]); }
    return by;
  };
  return { month: tm, any: rows.length > 0, company: rows.filter((r) => r.scope === "company"), agent: of("agent"), tl: of("tl"), counsellor: of("counsellor") };
}
export const targetView = (rows) => {
  const t = mainTarget(rows);
  return { target: t?.target ?? null, targetMetric: t?.metric || "", targetLabel: t?.metricLabel || "", achievement: t?.achievement ?? null, pace: t?.pace ?? null, targetStatus: t?.status || "" };
};

// ── Agents, teams, and what nobody on the team brought ──
// Pure: who leads a team. TlManagerMap wins; else the manager most of its agents have. mismatches: agents who say otherwise.
export function managerOf(members, mapped) {
  const votes = new Map();
  for (const m of members) if (m.manager) votes.set(m.manager, (votes.get(m.manager) || 0) + 1);
  const manager = mapped || [...votes].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] || "";
  return { manager, mismatches: members.filter((m) => m.manager && manager && m.manager.toLowerCase() !== manager.toLowerCase()).length };
}

export async function org(p, ctx, { targets: withTargets = true } = {}) {
  const [staff, visits, added, board, map, maps, targets] = await Promise.all([
    Employee.find({ mergedInto: null, _id: { $nin: DIRECT_CLINIC_EMPLOYEE_IDS } }).select("name employeeId phone role branch isactive tlName managerName dateOfJoining").lean(),
    journey(p, ctx),
    Patient.aggregate([{ $match: periodMatch({ ...p, dateField: "createdAt" }, ctx.entity) }, { $group: { _id: "$personal.reference", patientsAdded: { $sum: 1 } } }]),
    leaderboard({ from: p.from, to: p.to, branch: p.branch, role: "agent" }, ctx),
    mergedMap(),
    TlManagerMap.find({ isActive: true }).lean(),
    withTargets ? periodTargets(p, ctx) : { month: null, any: false, company: [], agent: new Map(), tl: new Map() },
  ]);
  const per = new Map();
  const put = (who, r) => per.set(who, addTo(per.get(who) || zero(), r));
  for (const r of visits) put(r.who, r);
  for (const r of added) put(whoOf(map, r._id), { patientsAdded: r.patientsAdded });
  for (const r of board.rows) put(String(r.employeeId), { revenue: r.revenue });
  put(DIRECT_KEY, { revenue: board.direct.revenue });
  put(NONE, { revenue: board.unattributed.revenue });

  const agents = [], mine = new Set([DIRECT_KEY, NONE]);
  for (const e of staff) {
    const id = String(e._id), f = per.get(id), busy = !!f && SUMS.some((k) => f[k]), group = roleGroupOf(e.role);
    if (group === "management" ? !busy : group !== "agents") continue;
    mine.add(id);
    if (!busy && !(e.isactive && inBranch(p.branch, e.branch))) continue;
    agents.push({
      id, name: e.name, employeeId: e.employeeId || "", phone: e.phone || "", role: e.role || "", branch: e.branch || "", doj: e.dateOfJoining || null, active: !!e.isactive,
      tl: String(e.tlName || "").trim().replace(/\s+/g, " "), tlKey: tlKey(e.tlName), manager: String(e.managerName || "").trim(),
      raw: f || zero(), ...figures(f || zero()), ...targetView(targets.agent.get(id)),
    });
  }
  // A team's manager applies to each of its agents.
  const mapped = new Map(maps.map((m) => [tlKey(m.tlNameKey), m.managerName]));
  const groups = new Map();
  for (const a of agents) (groups.get(a.tlKey) || groups.set(a.tlKey, []).get(a.tlKey)).push(a);
  let mismatches = 0;
  const teams = [...groups].map(([key, members]) => {
    const m = key === NO_TL ? { manager: "", mismatches: 0 } : managerOf(members, mapped.get(key));
    mismatches += m.mismatches;
    if (m.manager) for (const a of members) a.manager = m.manager;
    const total = sumOf(members.map((a) => a.raw));
    return {
      key, tl: key === NO_TL ? "No team leader" : members[0].tl, noTl: key === NO_TL, manager: m.manager, size: members.filter((a) => a.active).length, left: members.filter((a) => !a.active).length,
      branches: [...new Set(members.map((a) => a.branch).filter(Boolean))].sort(), ...figures(total), ...targetView(targets.tl.get(key)), raw: total, members,
    };
  }).sort((a, b) => a.noTl - b.noTl || b.revenue - a.revenue || a.tl.localeCompare(b.tl));
  const others = sumOf([...per].filter(([id]) => !mine.has(id)).map(([, f]) => f));
  return {
    agents, teams, mismatches, targets, total: figures(sumOf(agents.map((a) => a.raw))),
    direct: figures(per.get(DIRECT_KEY)), unattributed: figures(per.get(NONE)), otherStaff: figures(others),
  };
}
const bare = ({ raw: _raw, members: _members, ...r }) => r;
const byValue = (key, dir = "desc") => (a, b) => {
  const x = a[key] ?? null, y = b[key] ?? null;
  if (x === y) return a.name.localeCompare(b.name);
  if (x === null || x === "") return 1; // blanks last
  if (y === null || y === "") return -1;
  const c = typeof x === "string" && typeof y === "string" ? x.localeCompare(y) : x > y ? 1 : -1;
  return dir === "asc" ? c : -c;
};
const ranked = (rows, key) => rows.filter((r) => r[key]).sort(byValue(key));
const daily = (p, rows) => bucketsOf(p, "day").map((d) => { const t = funnelRow(sumSteps(rows.filter((r) => r.key === d))); return { key: d, appointments: t.appointments, converted: t.converted, conversionRate: t.convertedRate }; });
const sumSteps = (rows) => Object.fromEntries(STEP_KEYS.map((k) => [k, rows.reduce((t, r) => t + (r[k] || 0), 0)]));
const openAlerts = async (ctx, keep) => (await alertList({ status: "open" }, ctx.entity, { page: 1, pageSize: 500 })).rows.filter(keep).slice(0, 8);

// ── Overview ──
export async function salesOverview({ compare = true, ...p }, ctx) {
  const [now, before, days, alerts] = await Promise.all([
    org(p, ctx), compare ? org({ ...p, ...previousPeriod(p) }, ctx, { targets: false }) : null, journey(p, ctx, { split: "day" }), openAlerts(ctx, (a) => a.department === "sales"),
  ]);
  const ids = new Set(now.agents.map((a) => a.id));
  const behind = now.agents.filter((a) => a.targetStatus === "behind").sort((a, b) => a.achievement - b.achievement);
  const hasTargets = now.targets.agent.size > 0;
  return {
    total: now.total, previous: before?.total, direct: now.direct, unattributed: now.unattributed, otherStaff: now.otherStaff,
    companyTarget: mainTarget(now.targets.company), targetMonth: now.targets.month,
    trend: daily(p, days.filter((r) => ids.has(r.who))),
    teams: now.teams.filter((t) => !t.noTl).slice(0, 5).map(bare), agents: ranked(now.agents, "revenue").slice(0, 5).map(bare),
    hasTargets, weak: (hasTargets ? behind : now.agents.filter((a) => a.appointments >= MIN_APPOINTMENTS).sort(byValue("conversionRate", "asc"))).slice(0, 5).map(bare),
    alerts,
  };
}

// ── Agents grid ──
// noPatientsDays: active agents of that branch, joined over 14 days ago, who added nobody lately (the alert's list).
export async function agentsList({ page = 1, pageSize = 50, sort = "revenue", dir, q, tl, manager, status, belowTarget, noPatientsDays, withOptions, ...p }, ctx) {
  const o = await org(p, ctx);
  let rows = o.agents;
  // The filters' choices (every agent and team of the period), only when a page asks.
  const options = withOptions && {
    tls: o.teams.map((t) => ({ value: t.key, label: t.tl })), managers: [...new Set(rows.map((r) => r.manager).filter(Boolean))].sort(),
    agents: [...rows].sort(byValue("name", "asc")).map((r) => ({ value: r.id, label: `${r.name}${r.branch ? ` · ${r.branch}` : ""}${r.active ? "" : " (left)"}` })),
  };
  if (noPatientsDays) {
    const today = todayISTKey(), map = await mergedMap();
    const busy = new Set((await Patient.distinct("personal.reference", { createdAt: dateMatch({ from: addDays(today, -noPatientsDays), to: today }) })).filter(Boolean).map((x) => canonicalId(map, x)));
    rows = rows.filter((r) => r.active && roleGroupOf(r.role) === "agents" && inBranch(p.branch, r.branch) && r.doj && toISTDateKey(r.doj) < addDays(today, -14) && !busy.has(r.id));
  }
  const text = String(q || "").trim().toLowerCase();
  rows = rows.filter((r) => (!tl || r.tlKey === tl) && (!manager || r.manager === manager) && (!status || r.active === (status === "active")) && (!belowTarget || r.targetStatus === "behind")
    && (!text || [r.name, r.employeeId, r.phone].some((v) => v.toLowerCase().includes(text))));
  const total = figures(sumOf(rows.map((r) => r.raw)));
  rows.sort(byValue(sort, dir || (["name", "branch", "tl"].includes(sort) ? "asc" : "desc")));
  return { rows: rows.slice((page - 1) * pageSize, page * pageSize).map(bare), total: rows.length, totals: total, ...(options && { options }), hasTargets: o.targets.agent.size > 0, targetMonth: o.targets.month };
}

// ── One team ──
export async function team({ tl, ...p }, ctx) {
  const key = tlKey(tl);
  const [o, days] = await Promise.all([org(p, ctx), journey(p, ctx, { split: "day" })]);
  const t = o.teams.find((x) => x.key === key);
  if (!t) throw new OwnerParamError("No team with this leader in the period", 404);
  const ids = new Set(t.members.map((a) => a.id));
  const own = days.filter((r) => ids.has(r.who));
  const sameName = t.noTl ? [] : await Employee.find({ mergedInto: null, isactive: true, name: { $regex: "^" + t.tl.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s+") + "\\s*$", $options: "i" } }).select("_id").limit(2).lean();
  const teamRows = o.targets.tl.get(key) || [];
  return {
    ...bare(t), profileId: sameName.length === 1 ? String(sameName[0]._id) : null, // two people with the name: no guess
    members: [...t.members].sort(byValue("revenue")).map(bare), trend: daily(p, own), funnel: funnelRow(sumSteps(own)), company: o.total, targetMonth: o.targets.month,
    targets: [...teamRows.map((r) => ({ ...r, who: "Team" })), ...t.members.flatMap((a) => (o.targets.agent.get(a.id) || []).map((r) => ({ ...r, who: a.name })))]
      .map(({ who, scope, scopeId, metric, metricLabel, target, actual, achievement, pace, projected, status }) => ({ who, scope, scopeId, metric, metricLabel, target, actual, achievement, pace, projected, status })),
    alerts: await openAlerts(ctx, (a) => ids.has(String(a.scope || "").replace(/^employee:/, "")) || t.members.some((m) => String(a.scope).endsWith(`:agent:${m.id}`)) || (!t.noTl && tlKey(String(a.scope).split(":tl:")[1]) === key)),
  };
}

// ── One agent ──
export const monthsBack = (to, n) => { const d = new Date(`${to.slice(0, 7)}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() - n); return d.toISOString().slice(0, 10); };
export async function agent({ id, ...p }, ctx) {
  const { employee: e } = await findEmployee({ id });
  const ids = await employeeIds(e.id), today = todayISTKey();
  const year = { from: monthsBack(today, 11), to: today, branch: "All" };
  const { runMetric } = await import("@/lib/owner/registry"); // registry lists this file's metrics
  const tm = targetMonth(p) || parseMonth({});
  const [o, branches, months, sales, target] = await Promise.all([
    org(p, ctx, { targets: false }), journey(p, ctx, { split: "branch", ids }), journey(year, ctx, { split: "month", ids }),
    runMetric("sales.byGroup", { ...year, groupBy: "month", agentId: e.id }, ctx),
    targetsWithProgress({ ...tm, books: parseBooks(undefined, ctx.entity), scope: "agent", scopeId: e.id }),
  ]);
  const me = o.agents.find((a) => a.id === e.id) || null;
  const rank = (list, key) => { const r = ranked([...list], key); const at = r.findIndex((a) => a.id === e.id); return { place: at < 0 ? null : at + 1, of: r.length }; };
  const mates = me && me.tlKey !== NO_TL ? o.agents.filter((a) => a.tlKey === me.tlKey) : [];
  const earned = new Map(sales.rows.map((r) => [r.key, r.revenue]));
  return {
    id: e.id, name: e.name, figures: me ? bare(me) : null, funnel: funnelRow(sumSteps(branches)),
    byBranch: branches.map((r) => ({ key: r.key || NONE, label: r.key || "No branch", ...funnelRow(r) })).sort((a, b) => b.appointments - a.appointments),
    months: bucketsOf(year, "month").map((m) => { const f = funnelRow(sumSteps(months.filter((r) => r.key === m))); return { key: m, appointments: f.appointments, consulted: f.consulted, converted: f.converted, revenue: money(earned.get(m)) }; }),
    ranks: { company: { revenue: rank(o.agents, "revenue"), converted: rank(o.agents, "converted") }, team: mates.length ? { name: me.tl, key: me.tlKey, revenue: rank(mates, "revenue"), converted: rank(mates, "converted") } : null },
    targets: target.rows, targetMonth: tm,
  };
}

// ── Performance ──
export async function performance(p, ctx) {
  const six = { from: monthsBack(p.to, 5), to: p.to, branch: p.branch };
  const [o, months] = await Promise.all([org(p, ctx), journey(six, ctx, { split: "month" })]);
  const staff = new Map((await Employee.find({ mergedInto: null }).select("name role isactive").lean()).map((e) => [String(e._id), e]));
  const keys = bucketsOf(six, "month"), per = new Map();
  for (const r of months) {
    const e = staff.get(r.who);
    if (!e || !["agents", "management"].includes(roleGroupOf(e.role))) continue;
    const row = per.get(r.who) || { id: r.who, name: e.name, active: !!e.isactive, months: Object.fromEntries(keys.map((k) => [k, 0])), total: 0 };
    row.months[r.key] += r.converted; row.total += r.converted;
    per.set(r.who, row);
  }
  return {
    agents: o.agents.map(bare), teams: o.teams.map(bare), minAppointments: MIN_APPOINTMENTS,
    cohort: { months: keys.map((k) => ({ key: k, label: formatBucket(k, "month") })), rows: [...per.values()].filter((r) => r.total).sort((a, b) => b.total - a.total || a.name.localeCompare(b.name)) },
  };
}

// ── Leads (website / form / collab enquiries) ──
// Credit as in Marketing (creditLeads): the latest enquiry before the patient was added gets the patient.
// ponytail: every enquiry's phone is read to credit the right one (13k rows today); store a normalised phone on Leads if this gets slow.
export async function leadRows({ from, to, tag, matched, q }) {
  const [all, rows] = await Promise.all([
    Leads.find().select("phone createdAt").lean(),
    Leads.find({ createdAt: dateMatch({ from, to }), ...(tag && { tag: tag === "untagged" ? { $in: ["", null] } : tag }) }).sort({ createdAt: -1 }).lean(),
  ]);
  const phones = [...new Set(rows.map((l) => normalizePhone(l.phone)).filter(Boolean))];
  const patients = phones.length ? await Patient.find({ "personal.phoneNormalized": { $in: phones } }).select("personal.name personal.phoneNormalized ops.status createdAt").lean() : [];
  const wanted = new Set(phones), byId = new Map(patients.map((x) => [String(x._id), x]));
  const credit = creditLeads(
    all.map((l) => ({ id: String(l._id), phone: normalizePhone(l.phone), leadDate: l.createdAt })).filter((l) => wanted.has(l.phone)),
    patients.map((x) => ({ id: String(x._id), phone: x.personal?.phoneNormalized, createdAt: x.createdAt })),
  );
  const out = rows.map((l) => {
    const c = credit.get(String(l._id)), pt = c && byId.get(c.patientId), status = pt?.ops?.status || "";
    return {
      id: String(l._id), name: l.name || "", phone: l.phone || "", location: l.location || "", tag: l.tag || "Untagged", visitPlan: l.visitPlan || "", visitDate: l.visitDate || null, remarks: l.remarks || "", createdAt: l.createdAt,
      patientId: c?.patientId || null, patient: pt?.personal?.name || "", status, statusLabel: STATUS_LABELS[status] || status, credited: !!c?.credited, alreadyPatient: !!c?.alreadyPatient,
      came: !!c?.credited && !!status && !NOT_CONSULTED_STATUSES.includes(status), converted: !!c?.credited && CONVERTED_STATUSES.includes(status),
    };
  });
  const count = (k) => out.filter((l) => l[k]).length;
  const counts = { leads: out.length, matched: count("patientId"), becamePatients: count("credited"), alreadyPatients: count("alreadyPatient"), came: count("came"), converted: count("converted") };
  const sources = [...new Set(out.map((l) => l.tag))].map((t) => { const of = out.filter((l) => l.tag === t), n = (k) => of.filter((l) => l[k]).length; return { key: t, label: t.replace(/ Leads$/, ""), leads: of.length, becamePatients: n("credited"), came: n("came"), converted: n("converted"), rate: percentOf(n("converted"), of.length) }; }).sort((a, b) => b.leads - a.leads);
  const text = String(q || "").trim().toLowerCase();
  return { counts, sources, rows: out.filter((l) => (!matched || !!l.patientId === (matched === "yes")) && (!text || l.name.toLowerCase().includes(text) || l.phone.includes(text))) };
}

// ── Incentives of a month ──
// Earned (dated in the month, on patients) and raised (INCENTIVE payables for the month) overlap: an earned
// incentive is usually raised later as a payable. They are shown side by side, never added.
export async function incentives(p, ctx) {
  const { year, month } = parseMonth(p);
  const win = monthWindow(year, month);
  const last = `${win.from.slice(0, 8)}${String(win.days).padStart(2, "0")}`;
  const [earned, pay, people] = await Promise.all([
    incentiveRows({ from: win.from, to: last }, ctx), payroll({ month, year, purpose: "INCENTIVE" }, ctx),
    Employee.find({ mergedInto: null, _id: { $nin: DIRECT_CLINIC_EMPLOYEE_IDS } }).select("name employeeId role branch isactive tlName").lean(),
  ]);
  const managers = people.filter((e) => roleGroupOf(e.role) === "management").map((e) => e._id);
  const referenced = new Set((await Patient.distinct("personal.reference", { "personal.reference": { $in: managers } })).map(String));
  const rows = people.filter((e) => roleGroupOf(e.role) === "agents" || referenced.has(String(e._id))).map((e) => {
    const id = String(e._id), mine = earned.filter((r) => r.employeeId === id), raised = pay.rows.find((r) => String(r.id) === id)?.incentive;
    return {
      id, name: e.name, employeeId: e.employeeId || "", branch: e.branch || "", tl: String(e.tlName || "").trim(), active: !!e.isactive,
      patients: mine.length, earned: money(mine.reduce((s, r) => s + r.amount, 0)), raised: money(raised?.raised), paid: money(raised?.paid), pending: money(raised?.pending),
    };
  }).filter((r) => r.patients || r.earned || r.raised).sort((a, b) => b.earned - a.earned || b.raised - a.raised || a.name.localeCompare(b.name));
  return { year, month, rows, total: rows.length, totals: Object.fromEntries(["patients", "earned", "raised", "paid", "pending"].map((k) => [k, money(rows.reduce((s, r) => s + r[k], 0))])) };
}

// ── Registry ──
const schema = (properties, required = []) => ({ type: "object", properties, required, additionalProperties: false });
const P = { ...PERIOD_PROPS, ...BRANCH_PROP }, NEED = ["from", "to"];
const MONTH = { year: { type: "integer", minimum: 2024, maximum: 2100 }, month: { type: "integer", minimum: 1, maximum: 12 } };
const SORTS = ["name", "branch", "tl", "patientsAdded", "appointments", "consulted", "converted", "conversionRate", "revenue", "avgPerConverted", "achievement"];
export const AGENT_FILTERS = {
  q: { type: "string" }, tl: { type: "string", description: 'Team leader name, lower case; "none" = no team leader' }, manager: { type: "string" }, status: { type: "string", enum: ["active", "left"] },
  belowTarget: { type: "boolean" }, withOptions: { type: "boolean", description: "For the page's filters; leave out" }, noPatientsDays: { type: "integer", minimum: 1, maximum: 90, description: "Only active agents who added no patient in this many days" },
};
const LEAD_FILTERS = { tag: { type: "string", enum: ["Google Leads", "Meta Leads", "Form Leads", "Collab Leads", "untagged"] }, matched: { type: "string", enum: ["yes", "no"] }, q: { type: "string" } };
const WHAT = "patients added, appointments, came, converted, conversion % and money earned from their patients in the period";
export const SALES_ORG_METRICS = [
  {
    id: "salesOrg.tree", department: "sales", title: "Sales teams",
    description: `Team leaders' teams with their manager, size, ${WHAT}, and target achievement when one is set. Agents without a team leader are the "No team leader" group. Also what is not from agents: direct clinic, unattributed, other staff. withAgents adds each team's agents. The branch is the patient's branch.`,
    params: schema({ ...P, withAgents: { type: "boolean" } }, NEED), ai: true,
    run: async ({ withAgents, ...p }, ctx) => {
      const o = await org(p, ctx);
      return {
        rows: o.teams.map((t) => ({ ...bare(t), ...(withAgents && { members: [...t.members].sort(byValue("revenue")).map(bare) }) })),
        total: o.total, direct: o.direct, unattributed: o.unattributed, otherStaff: o.otherStaff, mismatches: o.mismatches, targetMonth: o.targets.month,
      };
    },
  },
  {
    id: "salesOrg.agents", department: "sales", title: "Sales agents",
    description: `Every agent with team leader, branch and ${WHAT}, target and achievement. Agents who left appear when they have figures in the period. The branch is the patient's branch. totals = all rows of the filter.`,
    params: schema({ ...P, ...AGENT_FILTERS, ...LIST_PROPS, sort: { type: "string", enum: SORTS } }, NEED), ai: true, run: agentsList,
  },
  {
    id: "salesOrg.team", department: "sales", title: "One sales team",
    description: "One team leader's team: agents with their figures, daily converted, patient journey, targets and open alerts. tl = the team leader's name.",
    params: schema({ ...P, tl: { type: "string" } }, [...NEED, "tl"]), ai: true, run: team,
  },
  {
    id: "salesOrg.agent", department: "sales", title: "One sales agent",
    description: "One agent by employee id: figures in the period, journey by branch, last 12 months (appointments, converted, money earned), rank in the team and company, and monthly targets.",
    params: schema({ ...P, id: { type: "string" } }, [...NEED, "id"]), ai: true, run: agent,
  },
  {
    id: "salesOrg.performance", department: "sales", title: "Sales performance",
    description: "All agents' and teams' figures of the period, and how many patients each agent converted (by visit month) in each of the last 6 months.",
    params: schema(P, NEED), ai: false, run: performance,
  },
  {
    id: "salesOrg.leads", department: "sales", title: "Enquiries and what became of them",
    description: "Enquiries saved in the CRM (website, forms, collab) in the period, matched to patients by phone. counts: leads, matched, became patients (patient added after the enquiry), came, converted, up to today; sources: the same per source with % converted. Not split by branch or books.",
    params: schema({ ...PERIOD_PROPS, ...LEAD_FILTERS, page: LIST_PROPS.page, pageSize: LIST_PROPS.pageSize }, NEED), ai: true,
    run: async ({ page = 1, pageSize = 25, ...p }) => { const d = await leadRows(p); return { counts: d.counts, sources: d.sources, total: d.rows.length, rows: d.rows.slice((page - 1) * pageSize, page * pageSize) }; },
  },
  {
    id: "salesOrg.incentives", department: "sales", title: "Agents' incentives for a month",
    description: "Per agent for one month (default: this month): incentives earned on patients, and incentive payables raised, paid and pending. Earned and raised overlap: don't add them.",
    params: schema(MONTH), ai: true, maxRows: 1000, run: incentives,
  },
];
