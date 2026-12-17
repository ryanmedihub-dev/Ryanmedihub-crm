// The patient journey: appointment → visit → payment → surgery.
import Patient from "@/models/Patient";
import Transactions from "@/models/Transactions";
import { istDayBucket } from "@/lib/dates";
import { mergeBranchFilter } from "@/lib/entities";
import { escapeRegex } from "@/lib/escapeRegex";
import { DEFINITIONS, DIRECT_KEY, STATUS_LABELS, duesSinceMatch, isDirectClinic } from "@/lib/owner/definitions";
import { formatBucket, percentOf } from "@/lib/owner/format";
import { CONVERTED_STATUSES, NOT_CONSULTED_STATUSES, branchMatch, revenueTxnMatch, withBooks } from "@/lib/owner/matches";
import { foldMerged } from "@/lib/owner/merged";
import { BRANCH_PROP, LIST_PROPS, PERIOD_PROPS } from "@/lib/owner/params";
import { employeeIds, employeeLookup, mergedMap, teamIds } from "@/lib/owner/people";
import { bucketsOf, dateMatch, previousPeriod } from "@/lib/owner/periods";

const money = (n) => Math.round((n || 0) * 100) / 100;
const NONE = "none";
const DATE_FIELDS = { visitDate: "personal.visitDate", createdAt: "createdAt", surgeryDate: "surgery.surgeryDate" };
const PEOPLE = { agent: "personal.reference", counsellor: "counselling.counsellor" };

// Patients follow the books by the date being counted on (visit, surgery or day added).
const patientBooks = (entity, filter, dateField) =>
  dateField === "createdAt"
    ? mergeBranchFilter(entity, filter, "personal.branch", "createdAt")
    : withBooks(entity, filter, "personal.branch", dateField === "surgeryDate" ? "PatientSurgery" : "Patient");

export const periodMatch = ({ from, to, branch, dateField = "visitDate" }, entity) =>
  patientBooks(entity, { ...branchMatch(branch, "personal.branch"), [DATE_FIELDS[dateField]]: dateMatch({ from, to }) }, dateField);

// ── Funnel ──
export const isConsulted = { $not: [{ $in: ["$ops.status", NOT_CONSULTED_STATUSES] }] };
export const isConverted = { $in: ["$ops.status", CONVERTED_STATUSES] };
const countIf = (statuses) => ({ $sum: { $cond: [{ $in: ["$ops.status", statuses] }, 1, 0] } });
export const steps = () => ({
  appointments: { $sum: 1 },
  upcoming: countIf(["NEW"]),
  notVisited: countIf(["NOT_VISITED"]),
  consulted: { $sum: { $cond: [{ $in: ["$ops.status", NOT_CONSULTED_STATUSES] }, 0, 1] } },
  notConverted: countIf(["NOT_CONVERTED"]),
  converted: countIf(CONVERTED_STATUSES),
  fullyPaid: countIf(["SURGERY_BOOKED", "CLOSED"]),
  surgeryDone: countIf(["CLOSED"]),
});
export const STEP_KEYS = Object.keys(steps());
export const funnelRow = (r = {}) => {
  const s = Object.fromEntries(STEP_KEYS.map((k) => [k, r[k] || 0]));
  return { ...s, consultedRate: percentOf(s.consulted, s.appointments), convertedRate: percentOf(s.converted, s.consulted), overallRate: percentOf(s.converted, s.appointments) };
};
const funnelTotals = async (p, ctx) => funnelRow((await Patient.aggregate([{ $match: periodMatch(p, ctx.entity) }, { $group: { _id: null, ...steps() } }]))[0]);

const GROUPS = { branch: "$personal.branch", day: istDayBucket("$personal.visitDate"), agent: `$${PEOPLE.agent}`, counsellor: `$${PEOPLE.counsellor}` };
async function funnelGroups(p, groupBy, ctx) {
  const found = await Patient.aggregate([
    { $match: periodMatch(p, ctx.entity) },
    { $group: { _id: { $ifNull: [GROUPS[groupBy], null] }, ...steps() } },
  ]);
  if (groupBy === "day") {
    const byDay = new Map(found.map((r) => [r._id, r]));
    return bucketsOf(p, "day").map((d) => ({ key: d, label: formatBucket(d), ...funnelRow(byDay.get(d)) }));
  }
  const bySize = (a, b) => b.appointments - a.appointments || a.label.localeCompare(b.label);
  if (groupBy === "branch") return found.map((r) => ({ key: r._id || NONE, label: r._id || "No branch", ...funnelRow(r) })).sort(bySize);

  const all = foldMerged(found.filter((r) => r._id).map((r) => ({ ...r, who: r._id })), await mergedMap(), "who", STEP_KEYS);
  // Agents: direct-clinic patients are their own row, kept below the agents.
  const direct = groupBy === "agent" ? all.filter((r) => isDirectClinic(r.who)) : [];
  const rows = all.filter((r) => !direct.includes(r));
  const people = await employeeLookup(rows.map((r) => r.who));
  const none = found.find((r) => !r._id);
  const directSum = Object.fromEntries(STEP_KEYS.map((k) => [k, direct.reduce((t, r) => t + (r[k] || 0), 0)]));
  return [
    ...rows.map((r) => ({ key: r.who, label: people.of(r.who).name, ...funnelRow(r) })).sort(bySize),
    ...(direct.length ? [{ key: DIRECT_KEY, label: DEFINITIONS.directClinic.label, bucket: true, ...funnelRow(directSum) }] : []),
    ...(none ? [{ key: NONE, label: `No ${groupBy} recorded`, bucket: true, ...funnelRow(none) }] : []),
  ];
}

// ── List ──
// A search looks at every patient; otherwise the period applies, in the active books.
export async function patientMatch(p, entity) {
  const and = [];
  const status = [].concat(p.status || []).flatMap((s) => String(s).split(",")).filter(Boolean);
  if (status.length) and.push({ "ops.status": { $in: status } });
  if (p.minPending) and.push({ "payments.pendingAmount": { $gt: p.minPending } });
  for (const [key, field] of [["agentId", PEOPLE.agent], ["counsellorId", PEOPLE.counsellor]]) {
    if (p[key]) and.push({ [field]: p[key] === NONE ? null : p[key] === "any" ? { $ne: null } : { $in: await employeeIds(p[key]) } });
  }
  if (p.tl) and.push({ [PEOPLE.agent]: { $in: await teamIds(p.tl) } });
  const q = String(p.q || "").trim().slice(0, 60);
  if (q) {
    const digits = /^[\d\s+()-]+$/.test(q) ? q.replace(/\D/g, "").slice(-10) : "";
    and.push(branchMatch(p.branch, "personal.branch"));
    and.push(digits ? { "personal.phoneNormalized": { $regex: digits } } : { "personal.name": { $regex: escapeRegex(q), $options: "i" } });
  } else if (p.from && p.to) and.push(periodMatch(p, entity));
  else and.push(branchMatch(p.branch, "personal.branch"));
  return { $and: and };
}

export const PATIENT_FIELDS = [
  "personal.name", "personal.phone", "personal.email", "personal.age", "personal.gender", "personal.profession", "personal.branch", "personal.visitDate", "personal.reference",
  "counselling.counsellor", "counselling.techniqueSuggested", "counselling.graftsSuggested", "surgery.technique", "surgery.surgeryDate", "surgery.location", "surgery.graftsImplanted",
  "payments.totalAmount", "payments.amountReceived", "payments.discount", "payments.pendingAmount", "ops.status", "createdAt", "createdBy.name",
].join(" ");

export async function patientRows(docs) {
  const people = await employeeLookup(docs.flatMap((p) => [p.personal?.reference, p.counselling?.counsellor]));
  return docs.map((p) => ({
    id: String(p._id),
    name: p.personal?.name || "",
    phone: p.personal?.phone || "",
    email: p.personal?.email || "",
    age: p.personal?.age ?? null,
    gender: p.personal?.gender || "",
    profession: p.personal?.profession || "",
    branch: p.personal?.branch || "",
    visitDate: p.personal?.visitDate || null,
    status: p.ops?.status || "",
    statusLabel: STATUS_LABELS[p.ops?.status] || p.ops?.status || "",
    agent: isDirectClinic(p.personal?.reference) ? "Direct clinic" : people.of(p.personal?.reference)?.name || "",
    agentId: isDirectClinic(p.personal?.reference) ? null : people.of(p.personal?.reference)?.id || null,
    tl: people.of(p.personal?.reference)?.tl || "",
    counsellor: people.of(p.counselling?.counsellor)?.name || "",
    counsellorId: people.of(p.counselling?.counsellor)?.id || null,
    technique: p.surgery?.technique || p.counselling?.techniqueSuggested || "",
    techniqueSuggested: p.counselling?.techniqueSuggested || "",
    graftsSuggested: p.counselling?.graftsSuggested ?? null,
    graftsImplanted: p.surgery?.graftsImplanted ?? null,
    surgeryLocation: p.surgery?.location || "",
    surgeryDate: p.surgery?.surgeryDate || null,
    package: money(p.payments?.totalAmount),
    discount: money(p.payments?.discount),
    received: money(p.payments?.amountReceived),
    pending: money(p.payments?.pendingAmount),
    createdAt: p.createdAt || null,
    createdBy: p.createdBy?.name || "",
  }));
}

// ── Dues ──
// Patients who visited before DUES_SINCE are legacy records and aren't counted (definitions.js).
export function duesMatch({ branch, minAmount = 0 }, entity) {
  return {
    $and: [
      withBooks(entity, { ...branchMatch(branch, "personal.branch"), "ops.status": { $in: CONVERTED_STATUSES }, "payments.pendingAmount": { $gt: minAmount } }, "personal.branch", "Patient"),
      duesSinceMatch(),
    ],
  };
}
const lastPayment = (entity) => [
  {
    $lookup: {
      from: Transactions.collection.name, localField: "_id", foreignField: "patient", as: "_last",
      pipeline: [{ $match: withBooks(entity, revenueTxnMatch(), "branch", "Transactions") }, { $group: { _id: null, date: { $max: "$date" } } }],
    },
  },
  { $set: { lastPaymentDate: { $ifNull: [{ $first: "$_last.date" }, null] } } },
  { $unset: "_last" },
];
// match: another set of patients listed the same way (waiting for a surgery date). fields + extend(doc): more columns.
export async function duesRows({ sort = "amount", skip = 0, limit, match, fields = "", extend, ...p }, ctx) {
  const project = { $project: Object.fromEntries(`${PATIENT_FIELDS} ${fields}`.trim().split(" ").map((f) => [f, 1])) };
  const page = [{ $skip: skip }, ...(limit ? [{ $limit: limit }] : [])];
  const docs = await Patient.aggregate([
    { $match: match || duesMatch(p, ctx.entity) },
    project,
    // Sorting by the last payment needs it for everyone; by amount, only for the rows shown.
    ...(sort === "oldest"
      ? [...lastPayment(ctx.entity), { $set: { _noPayment: { $eq: ["$lastPaymentDate", null] } } }, { $sort: { _noPayment: 1, lastPaymentDate: 1, _id: 1 } }, ...page] // no payment on record: last
      : [{ $sort: { "payments.pendingAmount": -1, _id: 1 } }, ...page, ...lastPayment(ctx.entity)]),
  ]);
  const rows = await patientRows(docs);
  return rows.map((r, i) => {
    const last = docs[i].lastPaymentDate;
    return { ...r, ...extend?.(docs[i]), lastPaymentDate: last, daysSincePayment: last ? Math.max(0, Math.floor((Date.now() - new Date(last).getTime()) / 86_400_000)) : null };
  });
}

const FILTER_PROPS = {
  status: { type: ["array", "string"], items: { type: "string", enum: Object.keys(STATUS_LABELS) }, description: `Any of: ${Object.entries(STATUS_LABELS).map(([k, v]) => `${k} (${v})`).join(", ")}` },
  agentId: { type: "string", description: 'Employee id, "direct" (direct clinic), "any" (someone recorded) or "none"' },
  tl: { type: "string", description: "Patients brought by this team leader's agents (the leader's name)" },
  counsellorId: { type: "string", description: 'Employee id, or "none"' },
  q: { type: "string", description: "Name or phone. Searches all dates" },
  minPending: { type: "number", minimum: 0, description: "Only patients who owe more than this" },
};
const DATE_FIELD = { dateField: { type: "string", enum: Object.keys(DATE_FIELDS), description: "Which date from / to apply to. Default visitDate" } };
const schema = (properties, required = []) => ({ type: "object", properties, required, additionalProperties: false });

export const PATIENT_METRICS = [
  {
    id: "patients.funnel",
    department: "patients",
    title: "Patient journey",
    description: "Patients with a visit date in the period, step by step: appointments, came (consulted), converted (paid something), fully paid, surgery done; and those who dropped off (notVisited, notConverted) or are upcoming. Rates are percentages. Counts use each patient's status today. Optionally per branch, day, agent or counsellor. Per agent: direct-clinic patients (no agent) are one row with key \"direct\", below the agents; key \"none\" = no agent recorded.",
    params: schema({ ...PERIOD_PROPS, ...BRANCH_PROP, groupBy: { type: "string", enum: ["none", ...Object.keys(GROUPS)] } }, ["from", "to"]),
    ai: true,
    maxRows: 400,
    run: async ({ groupBy = "none", ...p }, ctx) => {
      if (groupBy !== "none") return { rows: await funnelGroups(p, groupBy, ctx) };
      const before = previousPeriod(p);
      const [current, previous] = await Promise.all([funnelTotals(p, ctx), funnelTotals({ ...p, ...before }, ctx)]);
      return { ...current, previous, previousPeriod: before };
    },
  },
  {
    id: "patients.statusCounts",
    department: "patients",
    title: "Patients by status",
    description: "How many patients are in each status. Without from / to: all patients.",
    params: schema({ ...PERIOD_PROPS, ...BRANCH_PROP, ...DATE_FIELD, ...FILTER_PROPS }),
    ai: true,
    run: async ({ status: _ignored, ...p }, ctx) => {
      const found = await Patient.aggregate([{ $match: await patientMatch(p, ctx.entity) }, { $group: { _id: "$ops.status", n: { $sum: 1 } } }]);
      return {
        counts: Object.fromEntries(Object.keys(STATUS_LABELS).map((s) => [s, found.find((r) => r._id === s)?.n || 0])),
        total: found.reduce((s, r) => s + r.n, 0),
      };
    },
  },
  {
    id: "patients.newAdded",
    department: "patients",
    title: "New patients added",
    description: "Patients added to the system in the period (by the day they were added, not their visit date), in total and per day, with the total of the period before.",
    params: schema({ ...PERIOD_PROPS, ...BRANCH_PROP }, ["from", "to"]),
    ai: true,
    maxRows: 400,
    run: async (p, ctx) => {
      const match = (period) => periodMatch({ ...p, ...period, dateField: "createdAt" }, ctx.entity);
      const [found, previous] = await Promise.all([
        Patient.aggregate([{ $match: match(p) }, { $group: { _id: istDayBucket("$createdAt"), n: { $sum: 1 } } }]),
        Patient.countDocuments(match(previousPeriod(p))),
      ]);
      const byDay = new Map(found.map((r) => [r._id, r.n]));
      return { total: found.reduce((s, r) => s + r.n, 0), previous: { total: previous }, rows: bucketsOf(p, "day").map((d) => ({ key: d, label: formatBucket(d), count: byDay.get(d) || 0 })) };
    },
  },
  {
    id: "patients.list",
    department: "patients",
    title: "List of patients",
    description: "Patients by period, branch, status, agent, counsellor, amount owed, or name / phone.",
    params: schema({ ...PERIOD_PROPS, ...BRANCH_PROP, ...DATE_FIELD, ...FILTER_PROPS, ...LIST_PROPS, sort: { type: "string", enum: ["visitDate", "createdAt", "surgeryDate", "name", "package", "pending"] } }),
    ai: true,
    run: async ({ page = 1, pageSize = 25, sort, dir = "desc", ...p }, ctx) => {
      const match = await patientMatch(p, ctx.entity);
      const way = dir === "asc" ? 1 : -1;
      const field = { ...DATE_FIELDS, name: "personal.name", package: "payments.totalAmount", pending: "payments.pendingAmount" }[sort || p.dateField || "visitDate"];
      const [docs, total] = await Promise.all([
        Patient.find(match).select(PATIENT_FIELDS).sort({ [field]: way, _id: way }).skip((page - 1) * pageSize).limit(pageSize).lean(),
        Patient.countDocuments(match),
      ]);
      return { rows: await patientRows(docs), total, allDates: !!p.q };
    },
  },
  {
    id: "patients.pendingDues",
    department: "patients",
    title: "Patients who owe money",
    description: "Patients who have booked (paid something, fully booked or had surgery) and still owe part of their package, as recorded on the patient, as of now. Only patients who visited on or after 1 Jan 2026. Sorted by amount, or by who paid longest ago (oldest).",
    params: schema({ ...BRANCH_PROP, minAmount: { type: "number", minimum: 0 }, limit: { type: "integer", minimum: 1, maximum: 200 }, sort: { type: "string", enum: ["amount", "oldest"] }, ...LIST_PROPS }),
    ai: true,
    run: async ({ page = 1, pageSize, limit, dir: _dir, ...p }, ctx) => {
      const size = pageSize || limit || 25;
      const [rows, [sum]] = await Promise.all([
        duesRows({ ...p, skip: (page - 1) * size, limit: size }, ctx),
        Patient.aggregate([{ $match: duesMatch(p, ctx.entity) }, { $group: { _id: null, n: { $sum: 1 }, amount: { $sum: "$payments.pendingAmount" } } }]),
      ]);
      return { rows, total: sum?.n || 0, totalAmount: money(sum?.amount) };
    },
  },
];
