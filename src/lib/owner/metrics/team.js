// Staff: what each person did in a period, and what they are paid.
// A person's work counts all their patients, wherever the patient is; the branch filter picks
// the staff by their own branch. Merged duplicates count as the employee who was kept.
import mongoose from "mongoose";
import Employee from "@/models/Employee";
import OfferLetter from "@/models/OfferLetter";
import Onboarding from "@/models/Onboarding";
import Patient from "@/models/Patient";
import Payable from "@/models/Payable";
import TlManagerMap from "@/models/TlManagerMap";
import Transactions from "@/models/Transactions";
import { todayISTKey } from "@/lib/dates";
import { ENTITY_DATE_FIELD, entityOfBranch, mergeBranchFilter } from "@/lib/entities";
import { escapeRegex } from "@/lib/escapeRegex";
import { buildPayableAggregationStages } from "@/lib/payableAggregation";
import { documentProgress } from "@/constants/hrDocuments";
import { DIRECT_CLINIC_EMPLOYEE_IDS, ROLE_GROUPS, joinersMatch, roleGroupOf } from "@/lib/owner/definitions";
import { percentOf } from "@/lib/owner/format";
import { branchMatch, withBooks } from "@/lib/owner/matches";
import { canonicalId } from "@/lib/owner/merged";
import { leaderboard } from "@/lib/owner/metrics/sales";
import { isConsulted, isConverted, periodMatch } from "@/lib/owner/metrics/patients";
import { BRANCH_PROP, LIST_PROPS, OwnerParamError, PERIOD_PROPS } from "@/lib/owner/params";
import { employeeIds, mergedMap } from "@/lib/owner/people";
import { mergePayroll } from "@/lib/owner/payroll";
import { dateMatch } from "@/lib/owner/periods";

const money = (n) => Math.round((n || 0) * 100) / 100;
export const SLOTS = [["doctor", "Doctor"], ["seniorTech", "Senior technician"], ["implanterRight", "Implanter (right)"], ["implanterLeft", "Implanter (left)"], ["graftingPerson", "Grafting"], ["helper", "Helper"]];
const COUNT_KEYS = ["patientsAdded", "appointments", "consulted", "converted", "revenue", "counselled", "counselConverted", "packageValue", "surgeries", "grafts"];
const ifTrue = (cond, v = 1) => ({ $sum: { $cond: [cond, v, 0] } });

// What a counsellor did with the patients who came: one $group for staff figures and the Clinic pages.
export const COUNSELLING_SUMS = { counselled: ifTrue(isConsulted), counselConverted: ifTrue(isConverted), packageValue: ifTrue(isConverted, { $ifNull: ["$counselling.finlpackage", 0] }) };

// Surgeries → one row per person: each surgery once (two slots don't count its grafts twice), with the slots filled.
export const TEAM_STAGES = [
  { $project: { g: { $ifNull: ["$surgery.graftsImplanted", 0] }, d: "$surgery.surgeryDate", pair: { $concatArrays: SLOTS.map(([s]) => ({ $map: { input: { $ifNull: [`$surgery.${s}`, []] }, as: "e", in: { slot: s, emp: "$$e" } } })) } } },
  { $unwind: "$pair" },
  { $group: { _id: { emp: "$pair.emp", p: "$_id" }, slots: { $addToSet: "$pair.slot" }, g: { $first: "$g" }, d: { $first: "$d" } } },
  { $group: { _id: "$_id.emp", surgeries: { $sum: 1 }, grafts: { $sum: "$g" }, slots: { $push: "$slots" }, last: { $max: "$d" } } },
];

// ── Work in a period, per employee id ──
export async function workStats({ from, to }, ctx) {
  const P = { from, to, branch: "All" };
  const visits = periodMatch(P, ctx.entity);
  const [added, agent, couns, surgery, sales, map] = await Promise.all([
    Patient.aggregate([{ $match: periodMatch({ ...P, dateField: "createdAt" }, ctx.entity) }, { $group: { _id: "$personal.reference", patientsAdded: { $sum: 1 } } }]),
    Patient.aggregate([{ $match: visits }, { $group: { _id: "$personal.reference", appointments: { $sum: 1 }, consulted: ifTrue(isConsulted), converted: ifTrue(isConverted) } }]),
    Patient.aggregate([{ $match: visits }, {
      $group: { _id: "$counselling.counsellor", ...COUNSELLING_SUMS },
    }]),
    Patient.aggregate([{ $match: periodMatch({ ...P, dateField: "surgeryDate" }, ctx.entity) }, ...TEAM_STAGES]),
    leaderboard({ ...P, role: "agent" }, ctx),
    mergedMap(),
  ]);

  const out = new Map();
  const add = (rows, idKey = "_id") => {
    for (const r of rows) {
      if (!r[idKey]) continue;
      const id = canonicalId(map, r[idKey]);
      const s = out.get(id) || { bySlot: {} };
      for (const k of COUNT_KEYS) if (r[k]) s[k] = (s[k] || 0) + r[k];
      for (const slot of (r.slots || []).flat()) s.bySlot[slot] = (s.bySlot[slot] || 0) + 1;
      out.set(id, s);
    }
  };
  add(added); add(agent); add(couns); add(surgery); add(sales.rows, "employeeId");
  return out;
}

const statsOf = (s = { bySlot: {} }) => {
  const v = Object.fromEntries(COUNT_KEYS.map((k) => [k, k === "revenue" || k === "packageValue" ? money(s[k]) : s[k] || 0]));
  return {
    ...v,
    conversionRate: percentOf(v.converted, v.consulted),
    counselRate: percentOf(v.counselConverted, v.counselled),
    avgPackage: v.counselConverted ? money(v.packageValue / v.counselConverted) : null,
    bySlot: s.bySlot,
  };
};

// ── Staff ──
const EMP_FIELDS = "name phone email employeeId role branch isactive dateOfJoining tlName managerName reportingTo salaryStructure documentsComplete offerLetterIssuedAt";
const profile = (e) => ({
  id: String(e._id), name: e.name, phone: e.phone || "", email: e.email || "", employeeId: e.employeeId || "", role: e.role || "", roleGroup: roleGroupOf(e.role),
  branch: e.branch || "", doj: e.dateOfJoining || null, tl: (e.tlName || "").trim(), manager: (e.managerName || "").trim(), reportingTo: e.reportingTo || "", active: !!e.isactive,
  baseSalary: e.salaryStructure?.baseSalary || 0, salaryType: e.salaryStructure?.salaryType || "",
  documentsComplete: !!e.documentsComplete, offerLetterIssuedAt: e.offerLetterIssuedAt || null,
});
// active: "active", "inactive", "all"; "worked" is decided in teamRows (it needs the period's work).
// The direct-clinic record isn't a person: never in staff lists or headcount.
async function staff({ branch, active = "active", q }) {
  const filter = { mergedInto: null, _id: { $nin: DIRECT_CLINIC_EMPLOYEE_IDS }, ...branchMatch(branch, "branch") };
  if (active === "active" || active === "inactive") filter.isactive = active === "active" ? true : { $ne: true };
  const text = String(q || "").trim().slice(0, 60);
  if (text) {
    const rx = { $regex: escapeRegex(text), $options: "i" };
    filter.$or = [{ name: rx }, { employeeId: rx }, { phone: rx }];
  }
  return (await Employee.find(filter).select(EMP_FIELDS).sort({ name: 1 }).lean()).map(profile);
}

const SORTS = { revenue: "revenue", converted: "converted", appointments: "appointments", consulted: "consulted", patientsAdded: "patientsAdded", counselled: "counselled", counselConverted: "counselConverted", packageValue: "packageValue", surgeries: "surgeries", grafts: "grafts", conversionRate: "conversionRate", counselRate: "counselRate", avgPackage: "avgPackage", baseSalary: "baseSalary" };
function sortRows(rows, sort = "name", dir) {
  const way = (dir || (sort === "name" ? "asc" : "desc")) === "asc" ? 1 : -1;
  const val = (r) => (sort === "name" ? r.name.toLowerCase() : sort === "doj" ? (r.doj ? new Date(r.doj).getTime() : null) : r[SORTS[sort]] ?? null);
  return rows.sort((a, b) => {
    const x = val(a), y = val(b);
    if (x === y) return a.name.localeCompare(b.name);
    if (x === null) return 1; // blanks last
    if (y === null) return -1;
    return x > y ? way : -way;
  });
}

// active "worked" (the Team page default): active staff, plus inactive staff with any work in the
// period (patients added, appointments, money from their patients, counselling, surgeries, payables raised).
// joinedBefore (YYYY-MM-DD): only staff with a joining date before that day (the documents alert's grace period).
export async function teamRows({ from, to, branch, roleGroup, active = "worked", q, documents, joinedBefore }, ctx) {
  const worked = active === "worked";
  const [people, stats, paid] = await Promise.all([
    staff({ branch, active: worked ? "all" : active, q }),
    workStats({ from, to }, ctx),
    worked ? payeesIn({ from, to }, ctx) : null,
  ]);
  const busy = (p) => COUNT_KEYS.some((k) => stats.get(p.id)?.[k]) || paid.has(p.id);
  const docsOk = (p) => (!documents || (documents === "complete") === p.documentsComplete) && (!joinedBefore || (p.doj && new Date(p.doj) < new Date(`${joinedBefore}T00:00:00+05:30`)));
  const all = people.filter((p) => (!worked || p.active || busy(p)) && docsOk(p)).map((p) => ({ ...p, ...statsOf(stats.get(p.id)) }));
  const groupCounts = Object.fromEntries(ROLE_GROUPS.map((g) => [g.id, all.filter((r) => r.roleGroup === g.id).length]));
  const totals = Object.fromEntries(["patientsAdded", "appointments", "consulted", "converted", "revenue"].map((k) => [k, money(all.reduce((s, r) => s + r[k], 0))]));
  return { rows: roleGroup ? all.filter((r) => r.roleGroup === roleGroup) : all, groupCounts, totals, all };
}

// ── Pay ──
const PAY_PURPOSES = ["SALARY", "INCENTIVE"];
// Employees with a payable raised in the period (canonical ids).
async function payeesIn({ from, to }, ctx) {
  const [ids, map] = await Promise.all([
    Payable.distinct("payee.refId", withBooks(ctx.entity, { "payee.kind": "EMPLOYEE", isCancelled: { $ne: true }, createdAt: dateMatch({ from, to }) }, "branch", "Payable")),
    mergedMap(),
  ]);
  return new Set(ids.map((id) => canonicalId(map, id)));
}
async function payables(match, entity) {
  return Payable.aggregate([
    { $match: withBooks(entity, { "payee.kind": "EMPLOYEE", "payee.refId": { $ne: null }, isCancelled: { $ne: true }, ...match }, "branch", "Payable") },
    ...buildPayableAggregationStages(Transactions.collection.name),
    { $project: { payee: 1, purpose: 1, period: 1, totalAmount: 1, paid: 1, pending: 1, status: 1, branch: 1 } },
  ]);
}

export async function payroll({ month, year, branch, purpose = "both" }, ctx) {
  const purposes = purpose === "both" ? PAY_PURPOSES : [purpose];
  const [rows, people, raisedEver, map] = await Promise.all([
    payables({ purpose: { $in: purposes }, "period.month": month, "period.year": year, ...branchMatch(branch, "branch") }, ctx.entity),
    staff({ branch, active: "active" }),
    // "Not raised" looks at every set of books: a salary raised under the other books is raised.
    Payable.distinct("payee.refId", { "payee.kind": "EMPLOYEE", purpose: "SALARY", isCancelled: { $ne: true }, "period.month": month, "period.year": year }),
    mergedMap(),
  ]);
  const byEmp = new Map();
  const blank = () => ({ raised: 0, paid: 0, pending: 0 });
  for (const r of rows) {
    const id = canonicalId(map, r.payee.refId);
    const e = byEmp.get(id) || { id, label: r.payee.label, SALARY: blank(), INCENTIVE: blank() };
    const s = e[r.purpose];
    s.raised += r.totalAmount; s.paid += Math.min(r.paid, r.totalAmount); s.pending += r.pending;
    byEmp.set(id, e);
  }
  const names = new Map(people.map((p) => [p.id, p]));
  const missing = await Employee.find({ _id: { $in: [...byEmp.keys()].filter((id) => !names.has(id)) } }).select(EMP_FIELDS).lean();
  for (const e of missing) names.set(String(e._id), profile(e));

  const raised = new Set(raisedEver.map((id) => canonicalId(map, id)));
  const notRaised = purposes.includes("SALARY")
    ? people.filter((p) => p.baseSalary > 0 && !raised.has(p.id) && (!p.doj || new Date(p.doj) < new Date(Date.UTC(year, month, 1))) && (ctx.entity === "ALL" || entityOfBranch(p.branch) === ctx.entity))
    : [];
  const round = (s) => ({ raised: money(s.raised), paid: money(s.paid), pending: money(s.pending) });
  const raisedRows = [...byEmp.values()].map((e) => {
    const p = names.get(e.id);
    return { id: e.id, name: p?.name || e.label, employeeId: p?.employeeId || "", branch: p?.branch || "", role: p?.role || "", salary: e.SALARY, incentive: e.INCENTIVE };
  });
  // One row per employee: an incentive raised + salary not raised is one person, not two rows.
  const { rows: list, totals } = mergePayroll(raisedRows, notRaised, round);
  return { month, year, rows: list, totals: { ...totals, notRaisedSalary: money(totals.notRaisedSalary) } };
}

// ── Patient-linked incentives ──
export async function incentiveRows({ from, to, branch, employeeId }, ctx) {
  const row = { "incentives.isCancelled": { $ne: true }, "incentives.date": dateMatch({ from, to }), ...branchMatch(branch, "incentives.branch") };
  if (employeeId) row["incentives.employee"] = { $in: await employeeIds(employeeId) };
  const found = await Patient.aggregate([
    { $match: { incentives: { $elemMatch: Object.fromEntries(Object.entries(row).map(([k, v]) => [k.replace("incentives.", ""), v])) } } },
    { $unwind: "$incentives" },
    { $match: mergeBranchFilter(ctx.entity, row, "incentives.branch", ENTITY_DATE_FIELD.PatientIncentive) },
    { $project: { name: "$personal.name", i: "$incentives" } },
    { $sort: { "i.date": -1 } },
  ]);
  const ids = [...new Set(found.map((r) => r.i.payableId).filter(Boolean).map(String))];
  const [status, map] = await Promise.all([
    ids.length ? Payable.aggregate([{ $match: { _id: { $in: ids.map((x) => new mongoose.Types.ObjectId(x)) } } }, ...buildPayableAggregationStages(Transactions.collection.name), { $project: { status: 1 } }]) : [],
    mergedMap(),
  ]);
  const st = new Map(status.map((s) => [String(s._id), s.status]));
  return found.map((r) => ({
    patientId: String(r._id), patient: r.name || "", employeeId: canonicalId(map, r.i.employee), employee: r.i.employeeName || "", role: r.i.role || "", purpose: r.i.purpose,
    amount: money(r.i.amount), date: r.i.date, branch: r.i.branch || "", payableStatus: r.i.payableId ? st.get(String(r.i.payableId)) || "Cancelled" : "Not raised",
  }));
}

// ── One person ──
export async function findEmployee({ id, employeeId, name }) {
  if (id) {
    if (!mongoose.isValidObjectId(id)) throw new OwnerParamError("No employee with this id", 404);
    const map = await mergedMap();
    const e = await Employee.findById(canonicalId(map, id)).select(EMP_FIELDS).lean();
    if (!e) throw new OwnerParamError("No employee with this id", 404);
    return { employee: profile(e) };
  }
  const filter = employeeId ? { employeeId: { $regex: `^${escapeRegex(employeeId.trim())}$`, $options: "i" } } : { name: { $regex: escapeRegex(String(name || "").trim()), $options: "i" } };
  const found = (await Employee.find({ ...filter, mergedInto: null }).select(EMP_FIELDS).sort({ isactive: -1, name: 1 }).limit(10).lean()).map(profile);
  if (found.length === 1) return { employee: found[0] };
  return { candidates: found.map(({ id, name, employeeId, role, branch, active }) => ({ id, name, employeeId, role, branch, active })), message: found.length ? "Several staff match; ask which one" : "No staff member found" };
}

export async function employeeFile(id, period, ctx) {
  const { employee: e } = await findEmployee({ id });
  const ids = await employeeIds(e.id);
  const inSlot = { $or: SLOTS.map(([s]) => ({ [`surgery.${s}`]: { $in: ids } })) };
  const since = new Date(); since.setUTCMonth(since.getUTCMonth() - 12);
  const [stats, referred, counselled, surgeriesEver, surgeries, pay, onboarding, offers] = await Promise.all([
    workStats(period, ctx),
    Patient.countDocuments({ "personal.reference": { $in: ids } }),
    Patient.countDocuments({ "counselling.counsellor": { $in: ids } }),
    Patient.countDocuments(inSlot),
    Patient.find({ ...inSlot, ...periodMatch({ ...period, branch: "All", dateField: "surgeryDate" }, ctx.entity) })
      .select(`personal.name personal.branch surgery.surgeryDate surgery.technique surgery.graftsImplanted ${SLOTS.map(([s]) => `surgery.${s}`).join(" ")}`).sort({ "surgery.surgeryDate": -1 }).limit(200).lean(),
    payables({ "payee.refId": { $in: ids }, purpose: { $in: PAY_PURPOSES }, $or: [{ "period.year": { $gt: since.getUTCFullYear() } }, { "period.year": since.getUTCFullYear(), "period.month": { $gt: since.getUTCMonth() + 1 } }] }, ctx.entity),
    Onboarding.findOne({ employee: { $in: ids } }).sort({ createdAt: -1 }).select("status documents docsCompletedAt createdAt").lean(),
    OfferLetter.find({ employee: { $in: ids } }).sort({ issuedAt: -1 }).select("version status issuedAt issuedBy.name pdf.url override overrideReason mail.ok mail.sentAt snapshot.designation snapshot.monthlySalary").lean(),
  ]);
  const payments = pay.length
    ? await Transactions.find(withBooks(ctx.entity, { payableId: { $in: pay.map((p) => p._id) }, approvalStatus: "APPROVED" }, "branch", "Transactions")).select("date amount method furtherMode payableId").sort({ date: -1 }).limit(100).lean()
    : [];
  const purposeOf = new Map(pay.map((p) => [String(p._id), p.purpose]));
  const idSet = new Set(ids.map(String));
  return {
    profile: e,
    stats: statsOf(stats.get(e.id)),
    has: { sales: referred > 0, counselling: counselled > 0, surgeries: surgeriesEver > 0, pay: pay.length > 0 },
    surgeries: surgeries.map((p) => ({
      patientId: String(p._id), patient: p.personal?.name || "", branch: p.personal?.branch || "", date: p.surgery?.surgeryDate, technique: p.surgery?.technique || "", grafts: p.surgery?.graftsImplanted ?? null,
      slots: SLOTS.filter(([s]) => (p.surgery?.[s] || []).some((x) => idSet.has(String(x)))).map(([, label]) => label).join(", "),
    })),
    pay: pay
      .map((p) => ({ id: String(p._id), purpose: p.purpose, month: p.period?.month, year: p.period?.year, raised: money(p.totalAmount), paid: money(Math.min(p.paid, p.totalAmount)), pending: money(p.pending), status: p.status }))
      .sort((a, b) => b.year - a.year || b.month - a.month || a.purpose.localeCompare(b.purpose)),
    payments: payments.map((t) => ({ id: String(t._id), date: t.date, amount: money(t.amount), method: t.method || "", account: t.furtherMode || "", purpose: purposeOf.get(String(t.payableId)) || "" })),
    hr: {
      onboarding: onboarding ? { id: String(onboarding._id), status: onboarding.status, started: onboarding.createdAt, completedAt: onboarding.docsCompletedAt || null, progress: documentProgress(onboarding.documents || []),
        documents: (onboarding.documents || []).map((d) => ({ key: d.key, label: d.label || d.key, required: !!d.required, status: d.status, rejectReason: d.rejectReason || "", files: (d.files || []).map((f) => ({ url: f.url, name: f.fileName || "File" })), verifiedBy: d.verifiedBy?.name || "", verifiedAt: d.verifiedAt || null })) } : null,
      offers: offers.map((o) => ({ id: String(o._id), version: o.version, status: o.status, issuedAt: o.issuedAt, by: o.issuedBy?.name || "", url: o.pdf?.url || "", override: !!o.override, overrideReason: o.overrideReason || "", mailed: o.mail?.ok ? o.mail.sentAt || true : false, designation: o.snapshot?.designation || "", monthlySalary: o.snapshot?.monthlySalary ?? null })),
    },
  };
}

// ── Leaderboards and teams ──
const AS = {
  agent: { main: "revenue", keep: (r) => r.appointments || r.revenue || r.patientsAdded },
  counsellor: { main: "counselConverted", keep: (r) => r.counselled || r.counselConverted },
  surgery: { main: "surgeries", keep: (r) => r.surgeries },
};
export async function performance({ as = "agent", sort, dir, limit, ...p }, ctx) {
  const { all } = await teamRows({ ...p, active: "all" }, ctx);
  const rows = sortRows(all.filter(AS[as].keep), sort || AS[as].main, dir);
  return { rows: limit ? rows.slice(0, limit) : rows, total: rows.length };
}

export async function tlTeams(p, ctx) {
  const [{ all }, maps] = await Promise.all([teamRows({ ...p, active: "worked" }, ctx), TlManagerMap.find({ isActive: true }).lean()]);
  const managers = new Map(maps.map((m) => [m.tlNameKey, m.managerName]));
  const teams = new Map();
  for (const r of all) {
    if (!r.tl) continue;
    const key = r.tl.toLowerCase();
    const t = teams.get(key) || { key, tl: r.tl, managers: {}, members: [], appointments: 0, consulted: 0, converted: 0, revenue: 0, patientsAdded: 0 };
    t.members.push(r);
    if (r.manager) t.managers[r.manager] = (t.managers[r.manager] || 0) + 1;
    for (const k of ["appointments", "consulted", "converted", "revenue", "patientsAdded"]) t[k] += r[k];
    teams.set(key, t);
  }
  return {
    rows: [...teams.values()].map(({ managers: m, members, ...t }) => ({
      ...t, revenue: money(t.revenue), size: members.filter((m) => m.active).length, conversionRate: percentOf(t.converted, t.consulted),
      manager: managers.get(t.key) || Object.entries(m).sort((a, b) => b[1] - a[1])[0]?.[0] || "",
      members: sortRows(members, "revenue").map(({ id, name, employeeId, branch, role, patientsAdded, appointments, consulted, converted, conversionRate, revenue }) => ({ id, name, employeeId, branch, role, patientsAdded, appointments, consulted, converted, conversionRate, revenue })),
    })).sort((a, b) => b.revenue - a.revenue || a.tl.localeCompare(b.tl)),
  };
}

// ── Registry ──
const schema = (properties, required = []) => ({ type: "object", properties, required, additionalProperties: false });
const GROUP_PROP = { roleGroup: { type: "string", enum: ROLE_GROUPS.map((g) => g.id) } };
const ACTIVE_PROP = { active: { type: "string", enum: ["worked", "active", "inactive", "all"], description: "worked (default) = active staff plus inactive staff who did any work in the period; active; inactive (left); all" } };
const MONTH_PROPS = { month: { type: "integer", minimum: 1, maximum: 12 }, year: { type: "integer", minimum: 2020, maximum: 2100 } };
const thisMonth = () => { const [y, m] = todayISTKey().split("-").map(Number); return { year: y, month: m }; };

export const TEAM_METRICS = [
  {
    id: "team.headcount",
    department: "team",
    title: "Staff count",
    description: "Active staff by role group and by branch, people who joined this month (date of joining this month, including anyone who has since left), and how many have left (inactive). The direct-clinic record isn't staff.",
    params: schema({ ...BRANCH_PROP }),
    ai: true,
    run: async ({ branch }) => {
      const people = await staff({ branch, active: "all" });
      const active = people.filter((p) => p.active);
      const today = todayISTKey();
      const joined = await Employee.countDocuments({ ...joinersMatch(`${today.slice(0, 8)}01`, today), ...branchMatch(branch, "branch") });
      const count = (list, key) => list.reduce((m, p) => ({ ...m, [p[key] || "None"]: (m[p[key] || "None"] || 0) + 1 }), {});
      return {
        active: active.length, inactive: people.length - active.length, byGroup: count(active, "roleGroup"), byBranch: count(active, "branch"),
        joinedThisMonth: joined,
      };
    },
  },
  {
    id: "team.list",
    department: "team",
    title: "Staff and their work",
    description: "Staff (default: active, plus inactive staff who worked in the period; the direct-clinic record is not staff) with what they did in the period: as agent, patients added, appointments, came, converted and money earned from their patients; as counsellor, counselled, converted and package value; surgeries they took part in. The branch filter is the staff member's own branch.",
    params: schema({ ...PERIOD_PROPS, ...BRANCH_PROP, ...GROUP_PROP, ...ACTIVE_PROP, q: { type: "string" }, documents: { type: "string", enum: ["complete", "incomplete"], description: "HR documents complete or not" }, joinedBefore: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$", description: "YYYY-MM-DD: joined before this day" }, ...LIST_PROPS, sort: { type: "string", enum: ["name", "doj", ...Object.keys(SORTS)] } }, ["from", "to"]),
    ai: true,
    run: async ({ page = 1, pageSize = 25, sort, dir, ...p }, ctx) => {
      const { rows, groupCounts, totals } = await teamRows(p, ctx);
      sortRows(rows, sort, dir);
      return { rows: rows.slice((page - 1) * pageSize, page * pageSize), total: rows.length, groupCounts, totals };
    },
  },
  {
    id: "team.performance",
    department: "team",
    title: "Best performers",
    description: "Leaderboard of staff in the period. as agent: appointments, came, converted, conversion % and money earned from their patients. as counsellor: counselled, converted, conversion %, package value sold and average package. as surgery: surgeries by slot and grafts implanted.",
    params: schema({ ...PERIOD_PROPS, ...BRANCH_PROP, as: { type: "string", enum: Object.keys(AS) }, sort: { type: "string", enum: Object.keys(SORTS) }, dir: LIST_PROPS.dir, limit: { type: "integer", minimum: 1, maximum: 500 } }, ["from", "to"]),
    ai: true,
    run: (p, ctx) => performance(p, ctx),
  },
  {
    id: "team.details",
    department: "team",
    title: "One staff member",
    description: "One staff member by id, employee ID or name: profile and what they did in the period. If a name matches several, returns `candidates` to choose from.",
    params: schema({ ...PERIOD_PROPS, id: { type: "string" }, employeeId: { type: "string" }, name: { type: "string" } }, ["from", "to"]),
    ai: true,
    run: async ({ from, to, ...who }, ctx) => {
      if (!who.id && !who.employeeId && !who.name) throw new OwnerParamError("Give an id, an employee ID or a name");
      const found = await findEmployee(who);
      if (!found.employee) return found;
      return { ...found.employee, ...statsOf((await workStats({ from, to }, ctx)).get(found.employee.id)) };
    },
  },
  {
    id: "team.payroll",
    department: "team",
    title: "Salary and incentives for a month",
    description: "For one month: salary and incentive payables raised, paid and still pending, per employee (one page of rows; total = all rows) and in total over everyone, plus active staff with a base salary whose salary hasn't been raised for that month (notRaised; only=notRaised lists just them). Default: this month.",
    params: schema({ ...MONTH_PROPS, ...BRANCH_PROP, purpose: { type: "string", enum: ["SALARY", "INCENTIVE", "both"] }, only: { type: "string", enum: ["notRaised", "raised"] }, q: { type: "string" }, page: LIST_PROPS.page, pageSize: LIST_PROPS.pageSize }),
    ai: true,
    run: async ({ page = 1, pageSize = 50, only, q, ...p }, ctx) => {
      const r = await payroll({ ...thisMonth(), ...p }, ctx);
      const text = String(q || "").trim().toLowerCase();
      const rows = r.rows.filter((x) => (!only || (only === "notRaised") === !!x.notRaised) && (!text || `${x.name} ${x.employeeId}`.toLowerCase().includes(text)));
      return { ...r, rows: rows.slice((page - 1) * pageSize, page * pageSize), total: rows.length, page, pageSize };
    },
  },
  {
    id: "team.tlTeams",
    department: "team",
    title: "Team leaders' teams",
    description: "Each team leader's team (staff with that TL; those who left count if they worked in the period): active size, manager, appointments, came, converted, conversion % and money earned in the period, with members. The assistant uses salesOrg.tree.",
    params: schema({ ...PERIOD_PROPS, ...BRANCH_PROP }, ["from", "to"]),
    ai: false,
    run: (p, ctx) => tlTeams(p, ctx),
  },
  {
    id: "team.incentives",
    department: "team",
    title: "Patient incentives earned",
    description: "Incentives earned on patients in the period (not cancelled), per employee and row by row, with whether the payable is paid.",
    params: schema({ ...PERIOD_PROPS, ...BRANCH_PROP, employeeId: { type: "string", description: "Employee id (not the employee code)" } }, ["from", "to"]),
    ai: true,
    run: async (p, ctx) => {
      if (p.employeeId && !mongoose.isValidObjectId(p.employeeId)) throw new OwnerParamError("employeeId is not valid");
      const rows = await incentiveRows(p, ctx);
      const per = new Map();
      for (const r of rows) {
        const e = per.get(r.employeeId) || { employeeId: r.employeeId, employee: r.employee, amount: 0, count: 0 };
        e.amount = money(e.amount + r.amount); e.count += 1;
        per.set(r.employeeId, e);
      }
      return { byEmployee: [...per.values()].sort((a, b) => b.amount - a.amount), rows, total: money(rows.reduce((s, r) => s + r.amount, 0)) };
    },
  },
];
