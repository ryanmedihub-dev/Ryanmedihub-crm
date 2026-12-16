// Sales & revenue figures.
import mongoose from "mongoose";
import Patient from "@/models/Patient";
import Transactions from "@/models/Transactions";
import { IST_TZ, istDayBucket, todayISTKey } from "@/lib/dates";
import { escapeRegex } from "@/lib/escapeRegex";
import { methodLabelsSync, nonCashMethodsSync } from "@/lib/masterData";
import { normalizePhone } from "@/lib/phone";
import { DEFINITIONS, DIRECT_KEY, FINANCED_METHODS, isDirectClinic } from "@/lib/owner/definitions";
import { formatBucket } from "@/lib/owner/format";
import { revenueTxnMatch, txnMatch, withBooks } from "@/lib/owner/matches";
import { foldMerged } from "@/lib/owner/merged";
import { BRANCH_PROP, LIST_PROPS, OwnerParamError, PERIOD_PROPS } from "@/lib/owner/params";
import { employeeIds, employeeLookup, mergedMap } from "@/lib/owner/people";
import { bucketsOf, previousPeriod } from "@/lib/owner/periods";

export const CATEGORY_LABELS = { TRANSPLANT: "Transplant", SERVICE: "PRP / GFC & services", MEDICINE: "Medicine" };
const ROLE_FIELD = { agent: "personal.reference", counsellor: "counselling.counsellor" };
const NONE = "none"; // "no agent recorded", "no account"
const money = (n) => Math.round((n || 0) * 100) / 100;
const objectId = (v, name) => {
  if (!mongoose.isValidObjectId(v)) throw new OwnerParamError(`${name} is not valid`);
  return new mongoose.Types.ObjectId(v);
};

const ofCategory = (c) => ({ $sum: { $cond: [{ $eq: ["$transactionCategory", c] }, "$amount", 0] } });
const sums = () => ({
  revenue: { $sum: "$amount" },
  cashCollected: { $sum: { $cond: [{ $in: ["$method", [...nonCashMethodsSync(), ...FINANCED_METHODS]] }, 0, "$amount"] } },
  throughFinance: { $sum: { $cond: [{ $in: ["$method", FINANCED_METHODS] }, "$amount", 0] } },
  payments: { $sum: 1 },
  transplant: ofCategory("TRANSPLANT"),
  service: ofCategory("SERVICE"),
  medicine: ofCategory("MEDICINE"),
});
const SUM_KEYS = ["revenue", "cashCollected", "throughFinance", "payments", "transplant", "service", "medicine"];
const PATIENTS = { $addToSet: "$patient" };
const countIds = (list) => (list || []).filter(Boolean).length;

// Revenue entries of a period, narrowed by any of the table's filters.
export async function salesMatch(p, entity) {
  const match = txnMatch(revenueTxnMatch(), p, entity);
  const and = [];
  if (p.category) match.transactionCategory = p.category;
  if (p.procedure) match.procedure = p.procedure;
  if (p.method) and.push({ method: p.method }); // the base match already has a condition on method
  if (p.account) match.furtherMode = p.account === NONE ? { $in: ["", null] } : p.account;
  if (p.discounted) match.discount = { $gt: 0 };

  for (const [key, role] of [["agentId", "agent"], ["counsellorId", "counsellor"]]) {
    if (!p[key]) continue;
    const field = ROLE_FIELD[role];
    if (p[key] === NONE) {
      const inPeriod = await Transactions.distinct("patient", { ...match, patient: { $ne: null } });
      and.push({ $or: [{ patient: null }, { patient: { $in: await Patient.distinct("_id", { _id: { $in: inPeriod }, [field]: null }) } }] });
    } else {
      if (p[key] !== DIRECT_KEY) objectId(p[key], key);
      and.push({ patient: { $in: await Patient.distinct("_id", { [field]: { $in: await employeeIds(p[key]) } }) } });
    }
  }
  const q = String(p.q || "").trim().slice(0, 60);
  if (q) {
    const rx = { $regex: escapeRegex(q), $options: "i" };
    const digits = /^[\d\s+()-]+$/.test(q) ? q.replace(/\D/g, "").slice(-10) : "";
    const ids = await Patient.distinct("_id", digits ? { "personal.phoneNormalized": { $regex: digits } } : { "personal.name": rx });
    and.push({ $or: [{ patient: { $in: ids } }, digits ? { patientPhone: { $regex: digits } } : { patientName: rx }] });
  }
  return and.length ? { $and: [match, ...and] } : match;
}

export async function kpisFor(params, ctx) {
  const [r] = await Transactions.aggregate([
    { $match: txnMatch(revenueTxnMatch(), params, ctx.entity) },
    {
      $group: {
        _id: null, ...sums(), patients: PATIENTS,
        discountGiven: { $sum: "$discount" },
        registered: { $sum: { $cond: [{ $gt: ["$patient", null] }, "$amount", 0] } },
      },
    },
  ]);
  const payingPatients = countIds(r?.patients);
  return {
    revenue: money(r?.revenue),
    cashCollected: money(r?.cashCollected),
    throughFinance: money(r?.throughFinance),
    payments: r?.payments || 0,
    payingPatients,
    avgPerPayingPatient: payingPatients ? money(r.registered / payingPatients) : 0,
    discountGiven: money(r?.discountGiven),
    byCategory: { TRANSPLANT: money(r?.transplant), SERVICE: money(r?.service), MEDICINE: money(r?.medicine) },
  };
}

// ── Groups ──
const BUCKETS = {
  day: () => istDayBucket("$date"),
  week: () => ({ $dateToString: { format: "%Y-%m-%d", timezone: IST_TZ, date: { $dateTrunc: { date: "$date", unit: "week", startOfWeek: "monday", timezone: IST_TZ } } } }),
  month: () => ({ $dateToString: { format: "%Y-%m", timezone: IST_TZ, date: "$date" } }),
};
const FIELDS = {
  branch: { expr: "$branch", label: (v) => v || "No branch" },
  category: { expr: "$transactionCategory", label: (v) => CATEGORY_LABELS[v] || "Other" },
  procedure: { expr: "$procedure", label: (v) => v || "Not recorded" },
  method: { expr: "$method", label: (v) => methodLabelsSync()[v] || v || "Not recorded" },
  account: { expr: "$furtherMode", label: (v) => v || "Non-cash" },
};
const row = (r, key, label) => ({
  key, label,
  ...Object.fromEntries(SUM_KEYS.map((k) => [k, k === "payments" ? r[k] || 0 : money(r[k])])),
  patients: Array.isArray(r.patients) ? countIds(r.patients) : r.patients || 0,
});
const totalsOf = (rows) => Object.fromEntries(SUM_KEYS.map((k) => [k, money(rows.reduce((s, r) => s + r[k], 0))]));

async function groupRows({ groupBy, ...p }, ctx) {
  const time = BUCKETS[groupBy];
  const match = await salesMatch(p, ctx.entity);
  const found = await Transactions.aggregate([
    { $match: match },
    { $group: { _id: time ? time() : { $ifNull: [FIELDS[groupBy].expr, ""] }, ...sums(), patients: PATIENTS } },
    { $sort: { revenue: -1, _id: 1 } },
  ]);
  if (!time) return found.map((r) => row(r, r._id || NONE, FIELDS[groupBy].label(r._id)));
  const byKey = new Map(found.map((r) => [r._id, r]));
  return bucketsOf(p, groupBy).map((b) => row(byKey.get(b) || {}, b, formatBucket(b, groupBy)));
}

// One row per agent / counsellor, from what their patients paid in the period.
export async function leaderboard({ role = "agent", ...p }, ctx) {
  const field = ROLE_FIELD[role];
  // One group per patient first, so each patient is looked up once however often they paid.
  const found = await Transactions.aggregate([
    { $match: await salesMatch(p, ctx.entity) },
    { $group: { _id: "$patient", ...sums() } },
    { $lookup: { from: Patient.collection.name, localField: "_id", foreignField: "_id", as: "p", pipeline: [{ $project: { who: `$${field}` } }] } },
    {
      $group: {
        _id: { $ifNull: [{ $first: "$p.who" }, null] },
        ...Object.fromEntries(SUM_KEYS.map((k) => [k, { $sum: `$${k}` }])),
        patients: { $sum: { $cond: [{ $gt: ["$_id", null] }, 1, 0] } },
      },
    },
  ]);
  const rest = found.find((r) => !r._id);
  const all = foldMerged(found.filter((r) => r._id).map((r) => ({ ...r, employeeId: r._id })), await mergedMap(), "employeeId", [...SUM_KEYS, "patients"]);
  // Direct-clinic patients (no agent) are their own bucket, never ranked as an agent.
  const direct = role === "agent" ? all.filter((r) => isDirectClinic(r.employeeId)) : [];
  const rows = all.filter((r) => !direct.includes(r));
  const directSum = Object.fromEntries([...SUM_KEYS, "patients"].map((k) => [k, direct.reduce((t, r) => t + (r[k] || 0), 0)]));
  const people = await employeeLookup(rows.map((r) => r.employeeId));
  return {
    rows: rows
      .map((r) => {
        const e = people.of(r.employeeId);
        const { patients, key, label, ...figures } = row(r, r.employeeId, e.name);
        return { employeeId: key, name: label, empCode: e.code, role: e.role, branch: e.branch, active: e.active, ...figures, payingPatients: patients };
      })
      .sort((a, b) => b.revenue - a.revenue || a.name.localeCompare(b.name)),
    direct: row(directSum, DIRECT_KEY, DEFINITIONS.directClinic.label),
    unattributed: row(rest || {}, NONE, DEFINITIONS.unattributed.label),
  };
}

// ── Rows ──
// Adds patient, agent and counsellor names to raw entries.
export async function salesRows(entries) {
  const patients = await Patient.find({ _id: { $in: [...new Set(entries.map((t) => String(t.patient || "")).filter(Boolean))] } })
    .select("personal.name personal.phone personal.reference counselling.counsellor").lean();
  const byId = new Map(patients.map((p) => [String(p._id), p]));
  const people = await employeeLookup(patients.flatMap((p) => [p.personal?.reference, p.counselling?.counsellor]));
  const methods = methodLabelsSync();
  return entries.map((t) => {
    const p = t.patient && byId.get(String(t.patient));
    return {
      id: String(t._id),
      date: t.date,
      patientId: p ? String(p._id) : "",
      patient: p?.personal?.name || t.patientName || "",
      phone: p?.personal?.phone || t.patientPhone || "",
      branch: t.branch || "",
      category: CATEGORY_LABELS[t.transactionCategory] || "",
      procedure: t.procedure || "",
      amount: money(t.amount),
      discount: money(t.discount),
      method: methods[t.method] || t.method || "",
      account: t.furtherMode || "Non-cash",
      agent: people.of(p?.personal?.reference)?.name || "",
      counsellor: people.of(p?.counselling?.counsellor)?.name || "",
      enteredBy: t.createdBy?.name || "",
      remarks: t.remarks || "",
    };
  });
}
export const ROW_FIELDS = "date patient patientName patientPhone branch transactionCategory procedure amount discount method furtherMode createdBy.name remarks";

const ROLE_PROP = { role: { type: "string", enum: ["agent", "counsellor"], description: "agent = who brought the patient in; counsellor = who counselled them. Default agent" } };
const FILTER_PROPS = {
  category: { type: "string", enum: Object.keys(CATEGORY_LABELS) },
  procedure: { type: "string" },
  method: { type: "string" },
  account: { type: "string", description: 'Account name, or "none" for entries without one' },
  agentId: { type: "string", description: 'Employee id, or "none" for unattributed' },
  counsellorId: { type: "string", description: 'Employee id, or "none" for unattributed' },
  discounted: { type: "boolean" },
  q: { type: "string", description: "Patient name or phone" },
};
const LIMIT = { limit: { type: "integer", minimum: 1, maximum: 200 } };
const schema = (properties, required = ["from", "to"]) => ({ type: "object", properties, required, additionalProperties: false });

export const SALES_METRICS = [
  {
    id: "sales.kpis",
    department: "sales",
    title: "Sales totals",
    description: "Money earned and received, number of payments, paying patients, average per paying patient, discount given and the split by category in a period, with the same figures for the period before.",
    params: schema({ ...PERIOD_PROPS, ...BRANCH_PROP }),
    ai: true,
    run: async (params, ctx) => {
      const before = previousPeriod(params);
      const [current, previous] = await Promise.all([kpisFor(params, ctx), kpisFor({ ...params, ...before }, ctx)]);
      return { ...current, previous, previousPeriod: before };
    },
  },
  {
    id: "sales.byGroup",
    department: "sales",
    title: "Sales by day, branch, procedure, method, agent…",
    description: "Money earned in a period split by one thing: day, week, month, branch, category, procedure, payment method, account, agent or counsellor; optionally only for one agent, counsellor, procedure, etc. Agents and counsellors get the payments of their patients made in this period, whenever the patient first came; payments without one are in `unattributed`. Patients of the direct-clinic record (came straight to the clinic, no agent) are in `direct` (\"Direct clinic patients\"), not ranked as an agent. Agents + direct + unattributed = all money earned.",
    params: schema({ ...PERIOD_PROPS, ...BRANCH_PROP, groupBy: { type: "string", enum: [...Object.keys(BUCKETS), ...Object.keys(FIELDS), "agent", "counsellor"] }, ...FILTER_PROPS, ...LIMIT }, ["from", "to", "groupBy"]),
    ai: true,
    maxRows: 400, // a year of days
    run: async ({ limit, ...p }, ctx) => {
      if (!ROLE_FIELD[p.groupBy]) {
        const rows = await groupRows(p, ctx);
        return { rows, totals: totalsOf(rows) };
      }
      const { rows, direct, unattributed } = await leaderboard({ ...p, role: p.groupBy }, ctx);
      const out = rows.map(({ employeeId, name, payingPatients, ...r }) => ({ key: employeeId, label: name, patients: payingPatients, ...r }));
      return { rows: out, direct, unattributed, totals: totalsOf([...out, direct, unattributed]) };
    },
  },
  {
    id: "sales.topDays",
    department: "sales",
    title: "Best and lowest days",
    description: "The days with the most (order best) or least (order worst) money in a period. Best day of a month = order best, limit 1. Today is left out of the lowest days, as it isn't over.",
    params: schema({ ...PERIOD_PROPS, ...BRANCH_PROP, order: { type: "string", enum: ["best", "worst"] }, metric: { type: "string", enum: ["revenue", "cashCollected"] }, ...LIMIT }),
    ai: true,
    run: async ({ order = "best", metric = "revenue", limit = 5, ...p }, ctx) => {
      const today = todayISTKey();
      const days = (await groupRows({ ...p, groupBy: "day" }, ctx)).filter((d) => (order === "best" ? d.payments > 0 : d.key < today));
      const sign = order === "best" ? -1 : 1;
      return {
        rows: days
          .sort((a, b) => sign * (a[metric] - b[metric]) || a.key.localeCompare(b.key))
          .slice(0, limit)
          .map((d) => ({ date: d.key, weekday: new Date(`${d.key}T00:00:00Z`).toLocaleDateString("en-IN", { weekday: "long", timeZone: "UTC" }), revenue: d.revenue, cashCollected: d.cashCollected, payments: d.payments })),
      };
    },
  },
  {
    id: "sales.agentLeaderboard",
    department: "sales",
    title: "Agents and counsellors by sales",
    description: "Who brought in the most money: payments made in the period by each agent's (or counsellor's) patients, whenever the patient first came, split into transplant, services and medicine. Payments without an agent are in `unattributed`. Patients of the direct-clinic record (came straight to the clinic, no agent) are in `direct` (\"Direct clinic patients\"), not ranked as an agent. Agents + direct + unattributed = all money earned. cashCollected leaves out Bajaj/Fibe loan payments (throughFinance).",
    params: schema({ ...PERIOD_PROPS, ...BRANCH_PROP, ...ROLE_PROP, ...LIMIT }),
    ai: true,
    run: ({ limit, ...p }, ctx) => leaderboard(p, ctx),
  },
  {
    id: "sales.list",
    department: "sales",
    title: "Payment entries",
    description: "The payment entries of a period, filtered and paged.",
    params: schema({ ...PERIOD_PROPS, ...BRANCH_PROP, ...FILTER_PROPS, ...LIST_PROPS, sort: { type: "string", enum: ["date", "amount", "discount"] } }),
    ai: false,
    run: async ({ page = 1, pageSize = 25, sort = "date", dir = "desc", ...p }, ctx) => {
      const match = await salesMatch(p, ctx.entity);
      const way = dir === "asc" ? 1 : -1;
      const [entries, [sum]] = await Promise.all([
        Transactions.find(match).select(ROW_FIELDS).sort({ [sort]: way, _id: way }).skip((page - 1) * pageSize).limit(pageSize).lean(),
        Transactions.aggregate([{ $match: match }, { $group: { _id: null, n: { $sum: 1 }, amount: { $sum: "$amount" } } }]),
      ]);
      return { rows: await salesRows(entries), total: sum?.n || 0, totalAmount: money(sum?.amount) };
    },
  },
  {
    id: "sales.patientRevenue",
    department: "sales",
    title: "What one patient has paid",
    description: "Everything one patient has paid so far: totals, split by category, and the last 50 payments. Give patientId or phone.",
    params: schema({ patientId: { type: "string" }, phone: { type: "string" } }, []),
    ai: true,
    run: async ({ patientId, phone }, ctx) => {
      if (!patientId && !phone) throw new OwnerParamError("patientId or phone is required");
      const found = await Patient.find(patientId ? { _id: objectId(patientId, "patientId") } : { "personal.phoneNormalized": normalizePhone(phone) })
        .select("personal.name personal.phone personal.branch").sort({ "personal.visitDate": -1 }).limit(5).lean();
      if (!found.length) return { patient: null, message: "No patient found" };
      const p = found[0];
      const match = withBooks(ctx.entity, { ...revenueTxnMatch(), patient: p._id }, "branch", "Transactions");
      const [entries, [sum]] = await Promise.all([
        Transactions.find(match).select(ROW_FIELDS).sort({ date: -1, _id: -1 }).limit(50).lean(),
        Transactions.aggregate([{ $match: match }, { $group: { _id: null, ...sums(), discount: { $sum: "$discount" } } }]),
      ]);
      return {
        patient: { id: String(p._id), name: p.personal?.name, phone: p.personal?.phone, branch: p.personal?.branch },
        ...(found.length > 1 && { otherPatientsWithThisPhone: found.slice(1).map((x) => ({ id: String(x._id), name: x.personal?.name })) }),
        totals: {
          revenue: money(sum?.revenue), discount: money(sum?.discount), payments: sum?.payments || 0,
          byCategory: { TRANSPLANT: money(sum?.transplant), SERVICE: money(sum?.service), MEDICINE: money(sum?.medicine) },
        },
        rows: await salesRows(entries),
      };
    },
  },
];

export const salesDays = groupRows;
