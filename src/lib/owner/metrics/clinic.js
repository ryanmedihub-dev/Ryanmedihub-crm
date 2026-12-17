// Clinic & counselling: the day's board, consultations, counsellors, follow-ups and dues by age.
// followUps and dues share their queries with the alert rules (alerts/rules/clinic.js), so counts match.
// The branch filter is the patient's branch.
import Employee from "@/models/Employee";
import Patient from "@/models/Patient";
import Transactions from "@/models/Transactions";
import { COLLAB_BRANCHES, MAIN_BRANCHES } from "@/lib/branches";
import { istDayBucket, todayISTKey } from "@/lib/dates";
import { DIRECT_CLINIC_EMPLOYEE_IDS, STATUS_LABELS, duesSinceMatch, isDirectClinic, isPlaceholder, roleGroupOf } from "@/lib/owner/definitions";
import { percentOf } from "@/lib/owner/format";
import { CONSULTED_STATUS_MATCH, CONVERTED_STATUSES, NOT_CONSULTED_STATUSES, branchMatch, revenueTxnMatch, withBooks } from "@/lib/owner/matches";
import { foldMerged } from "@/lib/owner/merged";
import { PATIENT_FIELDS, STEP_KEYS, duesRows, funnelRow, isConverted, patientMatch, patientRows, periodMatch, steps } from "@/lib/owner/metrics/patients";
import { leaderboard } from "@/lib/owner/metrics/sales";
import { parseBooks, parseMonth, targetsWithProgress } from "@/lib/owner/metrics/targets";
import { COUNSELLING_SUMS, findEmployee } from "@/lib/owner/metrics/team";
import { BRANCH_PROP, LIST_PROPS, OwnerParamError, PERIOD_PROPS } from "@/lib/owner/params";
import { employeeIds, employeeLookup, mergedMap } from "@/lib/owner/people";
import { bucketsOf, isDayKey } from "@/lib/owner/periods";

const DAY = 86_400_000;
const NONE = "none";
const money = (n) => Math.round((n || 0) * 100) / 100;
const sum = (rows, k) => rows.reduce((t, r) => t + (r[k] || 0), 0);
const runner = async (ctx) => { const { runMetric } = await import("@/lib/owner/registry"); return (id, p) => runMetric(id, p, ctx); }; // registry lists this file's metrics
export const pageOf = (rows, { page: n = 1, pageSize = 25 }) => rows.slice((n - 1) * pageSize, n * pageSize);
export const matchesText = (r, q) => { const t = String(q || "").trim().toLowerCase(); return !t || r.name.toLowerCase().includes(t) || r.phone.replace(/\D/g, "").includes(t.replace(/\D/g, "") || "\0"); };
export const counsellorOptions = (rows) => [...new Map(rows.filter((r) => r.counsellorId).map((r) => [r.counsellorId, r.counsellor]))].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label));
// "Other" is a name nobody entered: flagged, so a page keeps it below the ranking.
const OTHER = "Other (name not recorded)";
const flagOther = (rows) => rows.map((r) => (isPlaceholder(r.key) ? { ...r, label: OTHER, placeholder: true } : r));
export const isCounsellor = (id) => (r) => !id || (id === NONE ? !r.counsellorId : r.counsellorId === id);
export const sorted = (rows, key, dir) => {
  if (!key) return rows;
  const way = (dir || (["name", "branch"].includes(key) ? "asc" : "desc")) === "asc" ? 1 : -1;
  const val = (r) => (typeof r[key] === "string" ? r[key].toLowerCase() : r[key] instanceof Date ? r[key].getTime() : r[key] ?? null);
  return [...rows].sort((a, b) => { const x = val(a), y = val(b); return x === y ? a.name.localeCompare(b.name) : x === null ? 1 : y === null ? -1 : x > y ? way : -way; });
};

// ── Day board ──
// Pure. Today's patients are stored as "not visited" until they are seen: on the board they are waiting.
export function boardState(status, day, today) {
  if (CONVERTED_STATUSES.includes(status)) return "converted";
  if (!NOT_CONSULTED_STATUSES.includes(status)) return "came";
  return day >= today ? "waiting" : "missed";
}
const tally = (rows) => ({
  booked: rows.length, came: rows.filter((r) => r.state === "came" || r.state === "converted").length, converted: rows.filter((r) => r.state === "converted").length,
  waiting: rows.filter((r) => r.state === "waiting").length, missed: rows.filter((r) => r.state === "missed").length,
});
export async function dayBoard({ date, branch = "All" }, ctx) {
  const today = todayISTKey(), day = date || today;
  if (!isDayKey(day)) throw new OwnerParamError("date is not a real date");
  const docs = await Patient.find(periodMatch({ from: day, to: day, branch }, ctx.entity)).select(PATIENT_FIELDS).sort({ "personal.name": 1, _id: 1 }).lean();
  const rows = (await patientRows(docs)).map(({ id, name, phone, branch: b, agent, counsellor, status, package: pkg, received, pending }) => ({ id, name, phone, branch: b, agent, counsellor, status, state: boardState(status, day, today), package: pkg, received, pending }));
  const names = branch === "All" || branch === "MAIN" ? MAIN_BRANCHES : MAIN_BRANCHES.filter((b) => b === branch);
  const known = new Set([...MAIN_BRANCHES, ...COLLAB_BRANCHES]);
  const column = (key, label, list) => ({ key, label, ...tally(list), patients: list });
  const collab = rows.filter((r) => COLLAB_BRANCHES.includes(r.branch)), other = rows.filter((r) => !known.has(r.branch));
  return {
    date: day, today, totals: tally(rows),
    columns: [
      ...names.map((b) => column(b, b, rows.filter((r) => r.branch === b))),
      ...(branch === "All" || branch === "COLLAB" || COLLAB_BRANCHES.includes(branch) ? [column("COLLAB", COLLAB_BRANCHES.includes(branch) ? branch : "Collab", collab)] : []),
      ...(other.length ? [column("OTHER", "Other branch", other)] : []),
    ],
  };
}

// ── Consultations ──
export const CONSULT_FIELDS = `${PATIENT_FIELDS} personal.packageQuoted counselling.finlpackage counselling.readyForSurgery`;
async function firstPayments(ids, ctx) {
  const found = await Transactions.aggregate([{ $match: withBooks(ctx.entity, { ...revenueTxnMatch(), patient: { $in: ids } }, "branch", "Transactions") }, { $group: { _id: "$patient", date: { $min: "$date" } } }]);
  return new Map(found.map((r) => [String(r._id), r.date]));
}
// Patient docs (with CONSULT_FIELDS) → rows.
export async function consultRows(docs, ctx) {
  const [rows, first] = await Promise.all([patientRows(docs), firstPayments(docs.map((d) => d._id), ctx)]);
  return rows.map((r, i) => ({
    ...r, quoted: docs[i].personal?.packageQuoted || null, finalPackage: docs[i].counselling?.finlpackage || null, ready: docs[i].counselling?.readyForSurgery ? "Yes" : "", firstPaymentDate: first.get(r.id) || null,
  }));
}
export async function consultMatch({ technique, ...p }, entity) {
  return { $and: [await patientMatch(p, entity), CONSULTED_STATUS_MATCH, ...(technique ? [{ "counselling.techniqueSuggested": technique === NONE ? { $in: ["", null] } : technique }] : [])] };
}
async function consultations({ page: n = 1, pageSize = 25, sort = "visitDate", dir = "desc", ...p }, ctx) {
  const match = await consultMatch(p, ctx.entity), way = dir === "asc" ? 1 : -1;
  const field = { visitDate: "personal.visitDate", name: "personal.name", finalPackage: "counselling.finlpackage", graftsSuggested: "counselling.graftsSuggested", received: "payments.amountReceived" }[sort];
  const [docs, total] = await Promise.all([Patient.find(match).select(CONSULT_FIELDS).sort({ [field]: way, _id: way }).skip((n - 1) * pageSize).limit(pageSize).lean(), Patient.countDocuments(match)]);
  return { rows: await consultRows(docs, ctx), total, allDates: !!p.q };
}

// Final package, in bands. Pure.
const BANDS = [[25_000, "Under ₹25,000"], [50_000, "₹25,000–50,000"], [75_000, "₹50,000–75,000"], [1_00_000, "₹75,000–1 lakh"], [1_50_000, "₹1–1.5 lakh"], [Infinity, "₹1.5 lakh and above"]];
export const packageBand = (v) => (v > 0 ? BANDS.findIndex(([top]) => v < top) : -1);
async function consultationStats(p, ctx) {
  const base = { $and: [periodMatch(p, ctx.entity), CONSULTED_STATUS_MATCH] };
  const run = await runner(ctx);
  const [techniques, packages, counsellors] = await Promise.all([
    Patient.aggregate([{ $match: base }, { $group: { _id: { $ifNull: ["$counselling.techniqueSuggested", ""] }, consulted: { $sum: 1 }, converted: { $sum: { $cond: [isConverted, 1, 0] } } } }]),
    Patient.aggregate([{ $match: base }, { $group: { _id: { $ifNull: ["$counselling.finlpackage", 0] }, consulted: { $sum: 1 }, converted: { $sum: { $cond: [isConverted, 1, 0] } } } }]),
    run("patients.funnel", { ...p, groupBy: "counsellor" }),
  ]);
  const bands = BANDS.map(([, label], i) => { const rows = packages.filter((r) => packageBand(r._id) === i); return { key: String(i), label, consulted: sum(rows, "consulted"), converted: sum(rows, "converted") }; });
  const none = packages.filter((r) => packageBand(r._id) < 0);
  const consulted = sum(techniques, "consulted"), converted = sum(techniques, "converted");
  return {
    consulted, converted, conversionRate: percentOf(converted, consulted),
    byTechnique: techniques.map((r) => ({ key: r._id || NONE, label: r._id || "None recorded", consulted: r.consulted, converted: r.converted, conversionRate: percentOf(r.converted, r.consulted) })).sort((a, b) => b.consulted - a.consulted),
    byCounsellor: flagOther(counsellors.rows.filter((r) => r.consulted).map((r) => ({ key: r.key, label: r.label, consulted: r.consulted, converted: r.converted, conversionRate: r.convertedRate })).sort((a, b) => b.consulted - a.consulted)),
    packages: [...bands, { key: NONE, label: "No package recorded", consulted: sum(none, "consulted"), converted: sum(none, "converted") }],
  };
}

// ── Counsellors ──
const C_SUMS = ["counselled", "counselConverted", "packageValue"];
const cFigures = (r = {}) => ({
  counselled: r.counselled || 0, converted: r.counselConverted || 0, conversionRate: percentOf(r.counselConverted || 0, r.counselled || 0),
  packageValue: money(r.packageValue), avgPackage: r.counselConverted ? money(r.packageValue / r.counselConverted) : null,
});
// Everyone who counselled in the period, plus active counsellors of the branch.
export async function counsellorsAll(p, ctx) {
  const { inBranch, periodTargets, targetView } = await import("@/lib/owner/metrics/salesOrg");
  const [found, board, staff, map, targets] = await Promise.all([
    Patient.aggregate([{ $match: periodMatch(p, ctx.entity) }, { $group: { _id: "$counselling.counsellor", ...COUNSELLING_SUMS } }]),
    leaderboard({ from: p.from, to: p.to, branch: p.branch, role: "counsellor" }, ctx),
    Employee.find({ mergedInto: null, _id: { $nin: DIRECT_CLINIC_EMPLOYEE_IDS } }).select("name employeeId role branch isactive").lean(),
    mergedMap(), periodTargets(p, ctx),
  ]);
  const per = new Map(foldMerged(found.filter((r) => r._id).map((r) => ({ ...r, who: r._id })), map, "who", C_SUMS).map((r) => [String(r.who), r]));
  const paid = new Map(board.rows.map((r) => [String(r.employeeId), r.revenue]));
  const people = new Map(staff.map((e) => [String(e._id), e]));
  const ids = new Set([...[...per].filter(([, r]) => r.counselled).map(([id]) => id), ...paid.keys(), ...staff.filter((e) => e.isactive && roleGroupOf(e.role) === "counsellors" && inBranch(p.branch, e.branch)).map((e) => String(e._id))]);
  const rows = [...ids].map((id) => {
    const e = people.get(id);
    return { id, placeholder: isPlaceholder(id), name: isPlaceholder(id) ? OTHER : e?.name || (isDirectClinic(id) ? "Direct clinic" : "Deleted employee"), employeeId: e?.employeeId || "", role: e?.role || "", branch: e?.branch || "", active: !!e?.isactive, ...cFigures(per.get(id)), revenue: money(paid.get(id)), ...targetView(targets.counsellor.get(id)) };
  }).sort((a, b) => a.placeholder - b.placeholder || b.converted - a.converted || b.revenue - a.revenue || a.name.localeCompare(b.name));
  return { rows, none: { ...cFigures(found.find((r) => !r._id)), revenue: board.unattributed.revenue }, hasTargets: targets.counsellor.size > 0, targetMonth: targets.month };
}
async function counsellorsList({ sort, dir, status, q, ...p }, ctx) {
  const d = await counsellorsAll(p, ctx);
  const text = String(q || "").trim().toLowerCase();
  const rows = d.rows.filter((r) => (!status || r.active === (status === "active")) && (!text || r.name.toLowerCase().includes(text) || r.employeeId.toLowerCase().includes(text)));
  const t = { counselled: sum(rows, "counselled"), converted: sum(rows, "converted"), packageValue: money(sum(rows, "packageValue")), revenue: money(sum(rows, "revenue")) };
  const list = sorted(rows, sort, dir); // the "Other" placeholder stays last, whatever the sort
  return { ...d, rows: pageOf([...list.filter((r) => !r.placeholder), ...list.filter((r) => r.placeholder)], p), total: rows.length, totals: { ...t, conversionRate: percentOf(t.converted, t.counselled), avgPackage: t.converted ? money(t.packageValue / t.converted) : null } };
}

// One counsellor: figures, journey by technique and by who brought the patient, packages, 12 months.
async function counsellor({ id, ...p }, ctx) {
  const { employee: e } = await findEmployee({ id });
  const { monthsBack } = await import("@/lib/owner/metrics/salesOrg");
  const { targetMonth } = await import("@/lib/owner/metrics/branches");
  const ids = await employeeIds(e.id), run = await runner(ctx), today = todayISTKey();
  const year = { from: monthsBack(today, 11), to: today, branch: "All" }, tm = targetMonth(p) || parseMonth({});
  const mine = (period) => ({ $and: [periodMatch(period, ctx.entity), { "counselling.counsellor": { $in: ids } }] });
  const split = (expr, period = p, more = {}) => Patient.aggregate([{ $match: mine(period) }, { $group: { _id: { $ifNull: [expr, ""] }, ...steps(), ...more } }]);
  const both = { $and: [{ $gt: ["$personal.packageQuoted", 0] }, { $gt: ["$counselling.finlpackage", 0] }] }, ifBoth = (v) => ({ $sum: { $cond: [both, v, 0] } });
  const [techniques, agents, [pk = {}], months, paidNow, paid, target] = await Promise.all([
    split("$counselling.techniqueSuggested"), split("$personal.reference"),
    Patient.aggregate([{ $match: { $and: [mine(p), CONSULTED_STATUS_MATCH] } }, { $group: {
      _id: null, withBoth: ifBoth(1), quoted: ifBoth("$personal.packageQuoted"), final: ifBoth("$counselling.finlpackage"),
      discount: { $sum: { $ifNull: ["$payments.discount", 0] } }, discounted: { $sum: { $cond: [{ $gt: ["$payments.discount", 0] }, 1, 0] } }, received: { $sum: { $ifNull: ["$payments.amountReceived", 0] } }, ...COUNSELLING_SUMS,
    } }]),
    split({ $substrBytes: [istDayBucket("$personal.visitDate"), 0, 7] }, year, { packageValue: COUNSELLING_SUMS.packageValue }),
    leaderboard({ from: p.from, to: p.to, branch: p.branch, role: "counsellor" }, ctx),
    run("sales.byGroup", { ...year, groupBy: "month", counsellorId: e.id }),
    targetsWithProgress({ ...tm, books: parseBooks(undefined, ctx.entity), scope: "counsellor", scopeId: e.id }),
  ]);
  const people = await employeeLookup(agents.map((r) => r._id));
  const byAgent = new Map();
  for (const r of agents) {
    const who = people.of(r._id), key = !who ? NONE : isDirectClinic(who.id) ? "direct" : who.id;
    const t = byAgent.get(key) || { key, label: key === NONE ? "Nobody recorded" : key === "direct" ? "Direct clinic" : who.name };
    for (const k of STEP_KEYS) t[k] = (t[k] || 0) + r[k];
    byAgent.set(key, t);
  }
  const rate = (r) => ({ consulted: r.consulted, converted: r.converted, conversionRate: percentOf(r.converted, r.consulted) });
  const monthOf = new Map(months.map((r) => [r._id, r])), earned = new Map(paid.rows.map((r) => [r.key, r.revenue]));
  return {
    id: e.id, name: e.name, figures: { ...cFigures(pk), revenue: money(paidNow.rows.find((r) => String(r.employeeId) === e.id)?.revenue) },
    funnel: funnelRow(Object.fromEntries(STEP_KEYS.map((k) => [k, sum(techniques, k)]))),
    byTechnique: techniques.filter((r) => r.consulted).map((r) => ({ key: r._id || NONE, label: r._id || "None recorded", ...rate(r) })).sort((a, b) => b.consulted - a.consulted),
    byAgent: [...byAgent.values()].filter((r) => r.consulted).map((r) => ({ key: r.key, label: r.label, ...rate(r) })).sort((a, b) => b.consulted - a.consulted),
    packages: { withBoth: pk.withBoth || 0, avgQuoted: pk.withBoth ? money(pk.quoted / pk.withBoth) : null, avgFinal: pk.withBoth ? money(pk.final / pk.withBoth) : null, discount: money(pk.discount), discounted: pk.discounted || 0, received: money(pk.received) },
    months: bucketsOf(year, "month").map((m) => { const r = monthOf.get(m) || {}; return { key: m, consulted: r.consulted || 0, converted: r.converted || 0, packageValue: money(r.packageValue), revenue: money(earned.get(m)) }; }),
    targets: target.rows, targetMonth: tm,
  };
}

// ── Follow-ups (shared with the alert rules) ──
export const FOLLOW_UP = { minDays: 3, maxDays: 60, payDays: 30 };
export const FOLLOW_UP_LABELS = { notConverted: "Consulted, not converted", booking: "Booking not completed" };
const ago = (now, n) => new Date(new Date(now).getTime() - n * DAY);
// Came minDays–maxDays ago and has paid nothing.
const notConvertedStages = ({ minDays = FOLLOW_UP.minDays, maxDays = FOLLOW_UP.maxDays, branch, now = new Date() }, ctx) => [
  { $match: withBooks(ctx.entity, { ...branchMatch(branch, "personal.branch"), "ops.status": "NOT_CONVERTED", "personal.visitDate": { $gte: ago(now, maxDays), $lt: ago(now, minDays) } }, "personal.branch", "Patient") },
  { $lookup: { from: Transactions.collection.name, localField: "_id", foreignField: "patient", as: "_paid", pipeline: [{ $match: revenueTxnMatch() }, { $limit: 1 }, { $project: { _id: 1 } }] } },
  { $match: { _paid: { $size: 0 } } },
];
export async function notConvertedRows(p, ctx) {
  const now = p.now || new Date();
  const docs = await Patient.aggregate([...notConvertedStages(p, ctx), { $sort: { "personal.visitDate": 1, _id: 1 } }, { $project: Object.fromEntries(PATIENT_FIELDS.split(" ").map((f) => [f, 1])) }]);
  return (await patientRows(docs)).map((r) => ({ ...r, days: Math.floor((now - new Date(r.visitDate)) / DAY) }));
}
export const notConvertedCount = async (p, ctx) => (await Patient.aggregate([...notConvertedStages(p, ctx), { $count: "n" }]))[0]?.n || 0;
// Part paid, still owes, and the last payment was more than payDays days ago (or none is on record).
export async function bookingRows({ payDays = FOLLOW_UP.payDays, branch }, ctx) {
  const match = { $and: [withBooks(ctx.entity, { ...branchMatch(branch, "personal.branch"), "ops.status": "BOOKING_DONE", "payments.pendingAmount": { $gt: 0 } }, "personal.branch", "Patient"), duesSinceMatch()] };
  return (await duesRows({ match, sort: "oldest" }, ctx)).filter((r) => r.daysSincePayment === null || r.daysSincePayment > payDays).map((r) => ({ ...r, days: r.daysSincePayment }));
}
export async function followUpRows({ reason, sort, dir, counsellorId, minDays, maxDays, payDays, age, branch, q }, ctx) {
  const tag = (key) => (r) => ({ ...r, reason: key, reasonLabel: FOLLOW_UP_LABELS[key] });
  const [consulted, bookings] = await Promise.all([
    reason === "booking" ? [] : notConvertedRows({ minDays, maxDays, branch }, ctx), reason === "notConverted" ? [] : bookingRows({ payDays, branch }, ctx),
  ]);
  // The spec's priority: consulted patients first, then bookings; the longest wait first in each.
  const all = [...consulted.map(tag("notConverted")), ...bookings.map(tag("booking")).sort((a, b) => (b.days ?? Infinity) - (a.days ?? Infinity))];
  const [lo, hi] = age ? age.split("-").map(Number) : [];
  const rows = all.filter((r) => isCounsellor(counsellorId)(r) && matchesText(r, q) && (!age || (r.days !== null && r.days >= lo && r.days <= hi)));
  return { rows: sorted(rows, sort, dir), counts: { notConverted: consulted.length, booking: bookings.length }, pending: money(sum(bookings, "pending")), counsellors: counsellorOptions(all) };
}

// ── Dues by age ──
export const AGE_BUCKETS = [{ key: "0-30", label: "0–30 days" }, { key: "31-60", label: "31–60 days" }, { key: "61-90", label: "61–90 days" }, { key: "90+", label: "Over 90 days" }, { key: "none", label: "No payment on record" }];
export const ageBucket = (days) => (days === null ? "none" : days <= 30 ? "0-30" : days <= 60 ? "31-60" : days <= 90 ? "61-90" : "90+");
export const duesAll = async ({ branch }, ctx) => (await duesRows({ branch, sort: "oldest" }, ctx)).map((r) => ({ ...r, bucket: ageBucket(r.daysSincePayment) }));
async function duesAgeing({ branch }, ctx) {
  const rows = await duesAll({ branch }, ctx);
  const group = (keyOf, labelOf) => {
    const m = new Map();
    for (const r of rows) { const k = keyOf(r), t = m.get(k) || { key: k, label: labelOf(r), count: 0, amount: 0 }; t.count += 1; t.amount += r.pending; m.set(k, t); }
    return [...m.values()].map((t) => ({ ...t, amount: money(t.amount) })).sort((a, b) => b.amount - a.amount);
  };
  const by = new Map(group((r) => r.bucket, (r) => r.bucket).map((r) => [r.key, r]));
  return {
    count: rows.length, amount: money(sum(rows, "pending")), buckets: AGE_BUCKETS.map((b) => ({ ...b, count: by.get(b.key)?.count || 0, amount: by.get(b.key)?.amount || 0 })),
    byBranch: group((r) => r.branch || NONE, (r) => r.branch || "No branch"), byCounsellor: flagOther(group((r) => r.counsellorId || NONE, (r) => r.counsellor || "No counsellor recorded")),
  };
}
export async function duesList({ bucket, counsellorId, status, noPaymentDays, minPending, q, sort = "pending", dir, branch }, ctx) {
  const all = await duesAll({ branch }, ctx);
  const rows = all.filter((r) => (!bucket || r.bucket === bucket) && isCounsellor(counsellorId)(r) && (!status || r.status === status) && (!minPending || r.pending > minPending)
    && (!noPaymentDays || r.daysSincePayment === null || r.daysSincePayment > noPaymentDays) && matchesText(r, q));
  return { rows: sorted(rows, sort, dir), amount: money(sum(rows, "pending")), counsellors: counsellorOptions(all) };
}

// ── Overview ──
export async function clinicOverview({ from, to, branch }, ctx) {
  const run = await runner(ctx), P = { from, to, branch };
  const [funnel, days, followUps, board, dues, counsellors] = await Promise.all([
    run("patients.funnel", P), run("patients.funnel", { ...P, groupBy: "day" }), followUpRows({ reason: "notConverted", branch }, ctx),
    dayBoard({ branch }, ctx), run("patients.pendingDues", { branch, pageSize: 1 }), counsellorsAll(P, ctx),
  ]);
  return {
    funnel, trend: days.rows.map((r) => ({ key: r.key, appointments: r.appointments, consulted: r.consulted, converted: r.converted })),
    followUps: { count: followUps.counts.notConverted, rows: followUps.rows.slice(0, 8) }, dues: { count: dues.total, amount: dues.totalAmount },
    today: { date: board.date, totals: board.totals, columns: board.columns.map(({ patients: _p, ...c }) => c) }, counsellors: counsellors.rows.filter((r) => r.counselled && !r.placeholder).slice(0, 6),
  };
}

// ── Registry ──
const schema = (properties, required = []) => ({ type: "object", properties, required, additionalProperties: false });
const P = { ...PERIOD_PROPS, ...BRANCH_PROP }, NEED = ["from", "to"];
const Q = { q: { type: "string", description: "Name or phone" } };
const COUNSELLOR = { counsellorId: { type: "string", description: 'Employee id, or "none"' } };
const days = (description) => ({ type: "integer", minimum: 0, maximum: 730, description });
export const CLINIC_METRICS = [
  {
    id: "clinic.dayBoard", department: "clinic", title: "Appointments of one day",
    description: "One day's patients by branch (collab cities together): booked, came, converted, waiting (today, not seen yet) and missed (an earlier day, didn't come), with each patient. No appointment times are recorded. Default: today.",
    params: schema({ date: { ...PERIOD_PROPS.from, description: "The day, YYYY-MM-DD (IST)" }, ...BRANCH_PROP }), ai: true, run: dayBoard,
  },
  {
    id: "clinic.consultations", department: "clinic", title: "Consultations",
    description: "Patients who came for consultation with a visit date in the period: counsellor, technique and grafts suggested, package quoted and final package, status, first payment date. A name / phone search covers all dates.",
    params: schema({ ...P, ...COUNSELLOR, ...Q, agentId: { type: "string" }, technique: { type: "string", description: 'Technique suggested, or "none"' }, status: { type: "string", enum: Object.keys(STATUS_LABELS).filter((s) => !NOT_CONSULTED_STATUSES.includes(s)) }, ...LIST_PROPS, sort: { type: "string", enum: ["visitDate", "name", "finalPackage", "graftsSuggested", "received"] } }, NEED),
    ai: true, run: consultations,
  },
  {
    id: "clinic.consultationStats", department: "clinic", title: "Consultations split by",
    description: "Patients who came in the period and how many converted, by technique suggested, by counsellor and by size of the final package.",
    params: schema(P, NEED), ai: true, run: consultationStats,
  },
  {
    id: "clinic.counsellors", department: "clinic", title: "Counsellors",
    description: "Each counsellor: patients counselled in the period, converted, conversion %, package value sold (final package of those converted), average package, money their patients paid in the period, target and achievement. The branch is the patient's branch. none = no counsellor recorded. placeholder: \"Other\" was chosen instead of a name; not a person, don't rank it.",
    params: schema({ ...P, ...Q, status: { type: "string", enum: ["active", "left"] }, ...LIST_PROPS, sort: { type: "string", enum: ["name", "branch", "counselled", "converted", "conversionRate", "packageValue", "avgPackage", "revenue", "achievement"] } }, NEED), ai: true, run: counsellorsList,
  },
  {
    id: "clinic.counsellor", department: "clinic", title: "One counsellor",
    description: "One counsellor by employee id: figures, patient journey, conversion by technique and by who brought the patient, packages quoted against final, discounts, last 12 months, monthly targets.",
    params: schema({ ...P, id: { type: "string" } }, [...NEED, "id"]), ai: true, run: counsellor,
  },
  {
    id: "clinic.followUps", department: "clinic", title: "Patients to call back",
    description: `As of now. notConverted: came ${FOLLOW_UP.minDays}–${FOLLOW_UP.maxDays} days ago (minDays, maxDays) and paid nothing. booking: part paid, still owes, last payment more than ${FOLLOW_UP.payDays} days ago (payDays). days = since the visit, or since the last payment. Longest wait first. counts = both sets before the other filters.`,
    params: schema({ ...BRANCH_PROP, ...COUNSELLOR, ...Q, reason: { type: "string", enum: Object.keys(FOLLOW_UP_LABELS) }, minDays: days("Since the visit, at least"), maxDays: days("Since the visit, at most"), payDays: days("Since the last payment, more than"), age: { type: "string", pattern: "^\\d{1,4}-\\d{1,4}$", description: 'Days range, e.g. "8-14"' }, ...LIST_PROPS, sort: { type: "string", enum: ["name", "branch", "days", "package", "pending"] } }),
    ai: true, run: async ({ page: n, pageSize, ...p }, ctx) => { const d = await followUpRows(p, ctx); return { ...d, rows: pageOf(d.rows, { page: n, pageSize }), total: d.rows.length }; },
  },
  {
    id: "clinic.duesAgeing", department: "clinic", title: "Dues by age",
    description: "What booked patients still owe, as of now, by days since their last payment, by branch and by counsellor. Same patients as patients.pendingDues.",
    params: schema({ ...BRANCH_PROP }), ai: true, run: duesAgeing,
  },
  {
    id: "clinic.dues", department: "clinic", title: "Patients who owe, with filters",
    description: "Booked patients who still owe money, as of now, with days since their last payment; by age bucket, counsellor, status or amount. amount = total of the filter.",
    params: schema({ ...BRANCH_PROP, ...COUNSELLOR, ...Q, bucket: { type: "string", enum: AGE_BUCKETS.map((b) => b.key) }, status: { type: "string", enum: CONVERTED_STATUSES }, noPaymentDays: days("Last payment more than this many days ago, or none"), minPending: { type: "number", minimum: 0 }, ...LIST_PROPS, sort: { type: "string", enum: ["name", "branch", "pending", "package", "daysSincePayment"] } }),
    ai: true, run: async ({ page: n, pageSize, ...p }, ctx) => { const d = await duesList(p, ctx); return { ...d, rows: pageOf(d.rows, { page: n, pageSize }), total: d.rows.length }; },
  },
];
