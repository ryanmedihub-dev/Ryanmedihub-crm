// Surgeries (by surgery date, IST), the OT team, grafts, and PRP / GFC sessions.
import mongoose from "mongoose";
import Patient from "@/models/Patient";
import { istDayBucket, toISTDateKey } from "@/lib/dates";
import { mergeBranchFilter } from "@/lib/entities";
import { PRP_PROCEDURES, loadPrpSessions } from "@/lib/prpSessions";
import { PRP_LABELS, duesSinceMatch } from "@/lib/owner/definitions";
import { formatBucket } from "@/lib/owner/format";
import { branchMatch, withBooks } from "@/lib/owner/matches";
import { canonicalId } from "@/lib/owner/merged";
import { duesRows, periodMatch } from "@/lib/owner/metrics/patients";
import { SLOTS } from "@/lib/owner/metrics/team";
import { BRANCH_PROP, LIST_PROPS, OwnerParamError, PERIOD_PROPS } from "@/lib/owner/params";
import { employeeIds, employeeLookup, mergedMap } from "@/lib/owner/people";
import { bucketOf, bucketsOf, previousPeriod, toUtcRange } from "@/lib/owner/periods";

const money = (n) => Math.round((n || 0) * 100) / 100;
const WAITING_STATUSES = ["BOOKING_DONE", "SURGERY_BOOKED"];
// Free-text fields: "fue", "FUE " and "FUE" are one group.
const clean = (field) => ({ $toUpper: { $trim: { input: { $ifNull: [field, ""] } } } });

const NO_DOCTOR = { $or: [{ "surgery.doctor": { $size: 0 } }, { "surgery.doctor": null }] };
// Grafts implanted or technique not recorded (also the alert rule surgery.doneNoDetails).
export const missingDetails = () => ({ $or: [{ "surgery.graftsImplanted": { $in: [null, 0] } }, { "surgery.technique": { $in: [null, ""] } }] });
// Surgeries done: surgery date in the period and not in the future (a future date is a booking).
export async function surgeryMatch(p, entity) {
  const and = [periodMatch({ ...p, dateField: "surgeryDate" }, entity), { "surgery.surgeryDate": { $lte: new Date() } }];
  for (const k of ["technique", "location"]) if (p[k]) and.push({ $expr: { $eq: [clean(`$surgery.${k}`), p[k] === "none" ? "" : p[k].trim().toUpperCase()] } });
  if (p.missing) and.push(missingDetails());
  if (p.doctorId === "none") and.push(NO_DOCTOR);
  else if (p.doctorId) {
    if (!mongoose.isValidObjectId(p.doctorId)) throw new OwnerParamError("doctorId is not valid");
    and.push({ "surgery.doctor": { $in: await employeeIds(p.doctorId) } });
  }
  return { $and: and };
}

const SUMS = {
  surgeries: { $sum: 1 },
  grafts: { $sum: { $ifNull: ["$surgery.graftsImplanted", 0] } },
  withGrafts: { $sum: { $cond: [{ $gt: ["$surgery.graftsImplanted", 0] }, 1, 0] } },
  // No doctor recorded. Works before and after $unwind of the doctor list.
  noTeam: { $sum: { $cond: [{ $in: [{ $ifNull: ["$surgery.doctor", []] }, [[]]] }, 1, 0] } },
};
const figures = (r = {}) => ({
  surgeries: r.surgeries || 0, grafts: r.grafts || 0, withGrafts: r.withGrafts || 0, noTeam: r.noTeam || 0,
  avgGrafts: r.withGrafts ? Math.round(r.grafts / r.withGrafts) : null,
});

// Patients who visited before DUES_SINCE are legacy records and aren't counted (definitions.js).
export const waitingMatch = ({ branch }, entity) => ({
  $and: [withBooks(entity, { ...branchMatch(branch, "personal.branch"), "ops.status": { $in: WAITING_STATUSES }, "surgery.surgeryDate": null }, "personal.branch", "Patient"), duesSinceMatch()],
});

async function prp({ from, to, branch }, ctx) {
  const { start, end } = toUtcRange({ from, to });
  const byBranch = branchMatch(branch, "branch");
  return loadPrpSessions({
    start, end: new Date(end.getTime() - 1),
    branchFilter: mergeBranchFilter(ctx.entity, byBranch, "branch", "date"),
    patientBranchFilter: mergeBranchFilter(ctx.entity, branchMatch(branch, "personal.branch"), "personal.branch", "afterSurgery.prp.date"),
  });
}

async function kpisFor(p, ctx) {
  const [[r], waiting, sessions, scheduled] = await Promise.all([
    Patient.aggregate([{ $match: await surgeryMatch(p, ctx.entity) }, { $group: { _id: null, ...SUMS } }]),
    Patient.countDocuments(waitingMatch(p, ctx.entity)),
    prp(p, ctx),
    Patient.countDocuments({ $and: [periodMatch({ ...p, dateField: "surgeryDate" }, ctx.entity), { "surgery.surgeryDate": { $gt: new Date() } }] }),
  ]);
  return { ...figures(r), scheduled, waiting, prpSessions: sessions.summary.total, prpPaid: sessions.summary.paid };
}

async function groupRows({ groupBy, ...p }, ctx) {
  const match = await surgeryMatch(p, ctx.entity);
  if (groupBy === "doctor") {
    const found = await Patient.aggregate([
      { $match: match },
      { $unwind: { path: "$surgery.doctor", preserveNullAndEmptyArrays: true } },
      { $group: { _id: { $ifNull: ["$surgery.doctor", null] }, ...SUMS } },
    ]);
    const map = await mergedMap();
    const merged = new Map();
    for (const r of found) {
      const id = r._id ? canonicalId(map, r._id) : null;
      const m = merged.get(id) || { _id: id, surgeries: 0, grafts: 0, withGrafts: 0, noTeam: 0 };
      for (const k of ["surgeries", "grafts", "withGrafts", "noTeam"]) m[k] += r[k];
      merged.set(id, m);
    }
    const people = await employeeLookup([...merged.keys()].filter(Boolean));
    return [...merged.values()].map((r) => ({ key: r._id || "none", label: r._id ? people.of(r._id)?.name || "Unknown" : "Not recorded", ...figures(r) }))
      .sort((a, b) => b.surgeries - a.surgeries || a.label.localeCompare(b.label));
  }
  const expr = { branch: "$personal.branch", technique: clean("$surgery.technique"), location: clean("$surgery.location") }[groupBy] || istDayBucket("$surgery.surgeryDate");
  const found = await Patient.aggregate([{ $match: match }, { $group: { _id: expr, ...SUMS } }]);
  if (["day", "week", "month"].includes(groupBy)) {
    const per = new Map();
    for (const r of found) {
      const b = bucketOf(r._id, groupBy);
      const m = per.get(b) || {};
      for (const k of Object.keys(SUMS)) m[k] = (m[k] || 0) + r[k];
      per.set(b, m);
    }
    return bucketsOf(p, groupBy).map((b) => ({ key: b, label: formatBucket(b, groupBy), ...figures(per.get(b)) }));
  }
  return found.map((r) => ({ key: r._id || "none", label: r._id || "Not recorded", ...figures(r) })).sort((a, b) => b.surgeries - a.surgeries || a.label.localeCompare(b.label));
}

// ── List ──
export const LIST_FIELDS = `personal.name personal.phone personal.branch surgery payments.totalAmount payments.amountReceived payments.pendingAmount`;
export async function surgeryRows(docs) {
  const map = await mergedMap();
  const people = await employeeLookup(docs.flatMap((d) => SLOTS.flatMap(([s]) => d.surgery?.[s] || [])));
  const names = (ids) => [...new Set((ids || []).map((id) => people.of(canonicalId(map, id))?.name).filter(Boolean))].join(", ");
  return docs.map((d) => ({
    id: String(d._id), name: d.personal?.name || "", phone: d.personal?.phone || "", branch: d.personal?.branch || "",
    date: d.surgery?.surgeryDate || null, location: (d.surgery?.location || "").trim(), ot: d.surgery?.OT ?? null, technique: (d.surgery?.technique || "").trim(),
    graftsNeeded: d.surgery?.graftsneed ?? null, graftsImplanted: d.surgery?.graftsImplanted ?? null, donorCondition: (d.surgery?.donorCondition || "").trim(),
    ...Object.fromEntries(SLOTS.map(([s]) => [s, names(d.surgery?.[s])])),
    doctors: [...new Set((d.surgery?.doctor || []).map((id) => canonicalId(map, id)))].map((id) => ({ id, name: people.of(id)?.name || "Unknown" })),
    package: money(d.payments?.totalAmount), received: money(d.payments?.amountReceived), pending: money(d.payments?.pendingAmount),
  }));
}
export async function surgeryList({ page = 1, pageSize = 25, sort = "date", dir = "desc", ...p }, ctx) {
  const match = await surgeryMatch(p, ctx.entity);
  const field = { date: "surgery.surgeryDate", grafts: "surgery.graftsImplanted", name: "personal.name", pending: "payments.pendingAmount" }[sort] || "surgery.surgeryDate";
  const [docs, total] = await Promise.all([
    Patient.find(match).select(LIST_FIELDS).sort({ [field]: dir === "asc" ? 1 : -1, _id: 1 }).skip((page - 1) * pageSize).limit(pageSize).lean(),
    Patient.countDocuments(match),
  ]);
  return { rows: await surgeryRows(docs), total };
}

const schema = (properties, required = []) => ({ type: "object", properties, required, additionalProperties: false });
const FILTERS = { technique: { type: "string", description: "e.g. FUE, DHI INDIAN, DHI TURKEY, SAPPHIRE, HYBRID" }, location: { type: "string" }, doctorId: { type: "string", description: 'Employee id of the doctor, or "none"' }, missing: { type: "string", enum: ["details"], description: "Only surgeries without grafts or technique" } };

export const SURGERY_METRICS = [
  {
    id: "surgery.kpis",
    department: "surgery",
    title: "Surgery summary",
    description: "Surgeries done in the period (surgery date in the period, up to now), grafts implanted, average grafts per surgery (of those with grafts recorded), surgeries with no OT team recorded, surgeries booked later in the period, paid patients waiting for a surgery date (now, not period-bound), and PRP/GFC sessions; with the previous period.",
    params: schema({ ...PERIOD_PROPS, ...BRANCH_PROP }, ["from", "to"]),
    ai: true,
    run: async (p, ctx) => {
      const prev = previousPeriod(p);
      const [now, before] = await Promise.all([kpisFor(p, ctx), kpisFor({ ...p, ...prev }, ctx)]);
      return { ...now, previous: before, previousPeriod: prev };
    },
  },
  {
    id: "surgery.byGroup",
    department: "surgery",
    title: "Surgeries split by",
    description: "Surgeries done and grafts implanted, split by day, week, month, branch, technique, location (OT) or doctor.",
    params: schema({ ...PERIOD_PROPS, ...BRANCH_PROP, groupBy: { type: "string", enum: ["day", "week", "month", "branch", "technique", "location", "doctor"] }, ...FILTERS }, ["from", "to", "groupBy"]),
    ai: true,
    maxRows: 400,
    run: async (p, ctx) => ({ rows: await groupRows(p, ctx) }),
  },
  {
    id: "surgery.list",
    department: "surgery",
    title: "Surgeries",
    description: "Surgeries done in the period, one row each: patient, branch, location/OT, technique, grafts, donor condition, the OT team by slot, package, paid, pending.",
    params: schema({ ...PERIOD_PROPS, ...BRANCH_PROP, ...FILTERS, ...LIST_PROPS, sort: { type: "string", enum: ["date", "grafts", "name", "pending"] } }, ["from", "to"]),
    ai: true,
    run: (p, ctx) => surgeryList(p, ctx),
  },
  {
    id: "surgery.upcoming",
    department: "surgery",
    title: "Waiting for a surgery date",
    description: "Paid patients (full payment or booking amount) with no surgery date yet, who visited on or after 1 Jan 2026: name, phone, branch, status, package, received, pending, counsellor, days since last payment. Oldest last payment first.",
    params: schema({ ...BRANCH_PROP, ...LIST_PROPS, sort: { type: "string", enum: ["oldest", "amount"] } }),
    ai: true,
    run: async ({ branch, page = 1, pageSize = 25, sort = "oldest" }, ctx) => {
      const match = waitingMatch({ branch }, ctx.entity);
      const [rows, total] = await Promise.all([duesRows({ match, sort, skip: (page - 1) * pageSize, limit: pageSize }, ctx), Patient.countDocuments(match)]);
      return { rows, total };
    },
  },
  {
    id: "surgery.prpSessions",
    department: "surgery",
    title: "PRP and GFC sessions",
    description: "PRP / GFC / Canacot / Biotin / Mesotherapy sessions in the period: paid (a payment) or unpaid (scheduled on the patient with no payment), per day and type, and the session rows.",
    params: schema({ ...PERIOD_PROPS, ...BRANCH_PROP, type: { type: "string", enum: [...PRP_PROCEDURES, "all"] }, status: { type: "string", enum: ["paid", "unpaid", "all"] }, ...LIST_PROPS }, ["from", "to"]),
    ai: true,
    run: async ({ type = "all", status = "all", page = 1, pageSize = 25, ...p }, ctx) => {
      const { paid, unpaid, summary } = await prp(p, ctx);
      const rows = prpRows({ paid, unpaid }, { type, status });
      const days = new Map(bucketsOf(p, "day").map((d) => [d, { key: d, label: formatBucket(d, "day") }]));
      for (const r of rows) {
        const d = days.get(r.day);
        if (d) d[r.type] = (d[r.type] || 0) + 1;
      }
      return { summary, byDay: [...days.values()], rows: rows.slice((page - 1) * pageSize, page * pageSize), total: rows.length };
    },
  },
];

export function prpRows({ paid, unpaid }, { type = "all", status = "all" } = {}) {
  return [...paid, ...unpaid]
    .filter((r) => (type === "all" || r.procedure === type) && (status === "all" || r.status === status))
    .sort((a, b) => new Date(b.date) - new Date(a.date))
    .map((r) => ({
      patientId: r.patientId ? String(r.patientId) : null, name: r.patientName, phone: r.patientPhone, branch: r.branch, type: r.procedure,
      typeLabel: PRP_LABELS[r.procedure] || r.procedure, status: r.status, amount: r.status === "paid" ? money(r.amount) : null, method: r.method || "",
      number: r.sessionNumber ?? null, date: r.date, day: toISTDateKey(r.date),
    }));
}
export const prpSessionRows = async (p, ctx) => prpRows(await prp(p, ctx), p);
