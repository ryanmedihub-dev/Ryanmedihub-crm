// Surgery department: OT schedule, who waits for a date, the surgical team, aftercare and photo reviews.
// Surgeries done, grafts and PRP sessions come from surgery.js. The branch filter is the patient's branch.
import Employee from "@/models/Employee";
import Patient from "@/models/Patient";
import PatientAiReview from "@/models/PatientAiReview";
import Transactions from "@/models/Transactions";
import { toISTDateKey, todayISTKey } from "@/lib/dates";
import { PRP_PROCEDURES } from "@/lib/prpSessions";
import { DIRECT_CLINIC_EMPLOYEE_IDS, isPlaceholder, roleGroupOf } from "@/lib/owner/definitions";
import { branchMatch, revenueTxnMatch, withBooks } from "@/lib/owner/matches";
import { canonicalId } from "@/lib/owner/merged";
import { counsellorOptions, isCounsellor, matchesText, pageOf, sorted } from "@/lib/owner/metrics/clinic";
import { duesRows, periodMatch } from "@/lib/owner/metrics/patients";
import { inBranch } from "@/lib/owner/metrics/salesOrg";
import { LIST_FIELDS, missingDetails, surgeryMatch, surgeryRows, waitingMatch } from "@/lib/owner/metrics/surgery";
import { SLOTS, TEAM_STAGES, findEmployee } from "@/lib/owner/metrics/team";
import { BRANCH_PROP, LIST_PROPS, OwnerParamError, PERIOD_PROPS } from "@/lib/owner/params";
import { employeeIds, employeeLookup, mergedMap } from "@/lib/owner/people";
import { addDays, bucketOf, dateMatch, daysBetween } from "@/lib/owner/periods";

const NONE = "none";
const runner = async (ctx) => { const { runMetric } = await import("@/lib/owner/registry"); return (id, p) => runMetric(id, p, ctx); }; // registry lists this file's metrics
const paged = (d, p) => ({ ...d, rows: pageOf(d.rows, p), total: d.rows.length });
const options = (rows, of) => [...new Map(rows.flatMap(of).map((o) => [String(o.value), o])).values()].sort((a, b) => String(a.label).localeCompare(String(b.label), undefined, { numeric: true }));

// ── OT schedule ──
// The location is free text ("GD", "gd "); none recorded: the branch's name.
const placeOf = (r) => (r.location || r.branch || "No branch").toUpperCase().replace(/\s+/g, " ");
export const CALENDAR_DAYS = 42; // a month's grid
// Every surgery dated in the range, past and future.
export async function scheduleRows({ from, to, branch, location, ot, doctorId, state, q }, ctx) {
  const today = todayISTKey();
  const docs = await Patient.find(periodMatch({ from, to, branch, dateField: "surgeryDate" }, ctx.entity)).select(LIST_FIELDS).sort({ "surgery.surgeryDate": 1, "surgery.OT": 1, _id: 1 }).lean();
  const all = (await surgeryRows(docs)).map((r) => {
    const day = toISTDateKey(r.date);
    return { ...r, day, place: placeOf(r), state: day > today ? "scheduled" : day === today ? "today" : "done", noDoctor: !r.doctors.length };
  });
  const rows = all.filter((r) => (!location || r.place === location) && (!ot || r.ot === ot) && (!doctorId || (doctorId === NONE ? r.noDoctor : r.doctors.some((d) => d.id === doctorId)))
    && (!state || (state === "noDoctor" ? r.noDoctor : r.state === state)) && matchesText(r, q));
  const count = (fn) => rows.filter(fn).length;
  return {
    rows, counts: { scheduled: count((r) => r.state === "scheduled"), today: count((r) => r.state === "today"), done: count((r) => r.state === "done"), noDoctor: count((r) => r.noDoctor) },
    options: {
      locations: options(all, (r) => [{ value: r.place, label: r.place }]), ots: options(all, (r) => (r.ot === null ? [] : [{ value: r.ot, label: `OT ${r.ot}` }])),
      doctors: options(all, (r) => r.doctors.map((d) => ({ value: d.id, label: d.name }))),
    },
  };
}
async function schedule({ all, page, pageSize, sort, dir, ...p }, ctx) {
  const d = await scheduleRows(p, ctx);
  if (all) {
    if (daysBetween(p.from, p.to) > CALENDAR_DAYS) throw new OwnerParamError(`The calendar shows at most ${CALENDAR_DAYS} days`);
    return { ...d, total: d.rows.length };
  }
  return paged({ ...d, rows: sorted(d.rows, sort, dir) }, { page, pageSize });
}

// ── Waiting for a date (shared with the alert rule surgery.bookedNoDate) ──
const SESSION_ONLY = ["GFC", "PRP", "Mesotherapy"]; // treatments without a surgery
/*
 * Pure. Why a paid patient may have no surgery date:
 * operated: a head wash, bandage removal, OT team or grafts are recorded, or PRP / GFC sessions for someone a
 *   transplant was suggested to. The surgery probably happened and its date was never entered.
 * sessions: only PRP / GFC / mesotherapy was suggested, so no surgery is expected.
 * surgery: nothing explains it.
 */
export function waitingKind({ technique, sessions = 0, headwash, bandage, grafts, team }) {
  if (headwash || bandage || grafts > 0 || team) return "operated";
  if (SESSION_ONLY.includes(technique)) return "sessions";
  return sessions > 0 ? "operated" : "surgery";
}
export const isOlderThan = (days) => (r) => r.daysSincePayment === null || r.daysSincePayment > days;
export const WAIT_BUCKETS = [{ key: "0-14", label: "0–14 days" }, { key: "15-30", label: "15–30 days" }, { key: "31-60", label: "31–60 days" }, { key: "60+", label: "Over 60 days" }, { key: NONE, label: "No payment on record" }];
export const waitBucket = (days) => (days === null ? NONE : days <= 14 ? "0-14" : days <= 30 ? "15-30" : days <= 60 ? "31-60" : "60+");
const teamPaths = SLOTS.map(([s]) => `surgery.${s}`).join(" ");
export async function waitingAll({ branch }, ctx) {
  const rows = await duesRows({
    match: waitingMatch({ branch }, ctx.entity), sort: "oldest", fields: `afterSurgery.prp.type afterSurgery.headwashDate afterSurgery.bandageRemovalDate ${teamPaths}`,
    extend: ({ afterSurgery: a = {}, surgery = {}, counselling }) => {
      const sessions = (a.prp || []).length;
      return { sessions, kind: waitingKind({ technique: counselling?.techniqueSuggested, sessions, headwash: a.headwashDate, bandage: a.bandageRemovalDate, grafts: surgery.graftsImplanted, team: SLOTS.some(([s]) => surgery[s]?.length) }) };
    },
  }, ctx);
  return rows.map((r) => ({ ...r, bucket: waitBucket(r.daysSincePayment) }));
}
export async function waitingRows({ branch, kind, bucket, status, counsellorId, olderThan, q, sort, dir }, ctx) {
  const all = await waitingAll({ branch }, ctx);
  const rows = all.filter((r) => (!kind || r.kind === kind) && (!bucket || r.bucket === bucket) && (!status || r.status === status) && isCounsellor(counsellorId)(r) && (!olderThan || isOlderThan(olderThan)(r)) && matchesText(r, q));
  const count = (fn) => all.filter(fn).length;
  return {
    rows: sorted(rows, sort, dir), all: all.length, kinds: Object.fromEntries(["surgery", "operated", "sessions"].map((k) => [k, count((r) => r.kind === k)])),
    buckets: WAIT_BUCKETS.map((b) => ({ ...b, count: count((r) => r.bucket === b.key) })), counsellors: counsellorOptions(all),
  };
}

// ── Surgeries done: splits ──
const GRAFTS = [[1500, "Under 1,500"], [2500, "1,500–2,499"], [3500, "2,500–3,499"], [4500, "3,500–4,499"], [Infinity, "4,500 and above"]];
export const graftBand = (n) => (n > 0 ? GRAFTS.findIndex(([top]) => n < top) : -1);
async function doneStats(p, ctx) {
  const run = await runner(ctx), match = await surgeryMatch(p, ctx.entity);
  const split = async (groupBy) => (await run("surgery.byGroup", { ...p, groupBy })).rows;
  const [found, missing, technique, location, doctor] = await Promise.all([
    Patient.aggregate([{ $match: match }, { $group: { _id: { $ifNull: ["$surgery.graftsImplanted", 0] }, n: { $sum: 1 } } }]),
    Patient.countDocuments({ $and: [match, missingDetails()] }), split("technique"), split("location"), split("doctor"),
  ]);
  const inBand = (i) => found.filter((r) => graftBand(r._id) === i).reduce((s, r) => s + r.n, 0);
  return {
    total: found.reduce((s, r) => s + r.n, 0), missing, byTechnique: technique, byLocation: location, byDoctor: doctor,
    grafts: [...GRAFTS.map(([, label], i) => ({ key: String(i), label, count: inBand(i) })), { key: NONE, label: "Not recorded", count: inBand(-1) }],
  };
}

// ── Surgical team ──
// Folds merged duplicates. One surgery counts once per person, and once in each slot they filled.
function foldTeam(found, map) {
  const out = new Map();
  for (const r of found.filter((x) => x._id)) {
    const id = canonicalId(map, r._id), t = out.get(id) || { surgeries: 0, grafts: 0, last: null, slots: {} };
    t.surgeries += r.surgeries; t.grafts += r.grafts;
    if (!t.last || r.last > t.last) t.last = r.last;
    for (const s of r.slots.flat()) t.slots[s] = (t.slots[s] || 0) + 1;
    out.set(id, t);
  }
  return out;
}
const TEAM_GROUPS = ["doctors", "technicians"];
// Everyone in an OT team in the period, plus active doctors and technicians of the branch.
export async function teamAll(p, ctx) {
  const ever = periodMatch({ from: "2000-01-01", to: todayISTKey(), branch: "All", dateField: "surgeryDate" }, ctx.entity);
  const [found, lasts, staff, map] = await Promise.all([
    Patient.aggregate([{ $match: await surgeryMatch(p, ctx.entity) }, ...TEAM_STAGES]), Patient.aggregate([{ $match: ever }, ...TEAM_STAGES]),
    Employee.find({ mergedInto: null, _id: { $nin: DIRECT_CLINIC_EMPLOYEE_IDS } }).select("name employeeId role branch isactive").lean(), mergedMap(),
  ]);
  const now = foldTeam(found, map), ever_ = foldTeam(lasts, map), people = new Map(staff.map((e) => [String(e._id), e]));
  const ids = new Set([...now.keys(), ...staff.filter((e) => e.isactive && TEAM_GROUPS.includes(roleGroupOf(e.role)) && inBranch(p.branch, e.branch)).map((e) => String(e._id))]);
  return [...ids].map((id) => {
    const e = people.get(id), t = now.get(id), placeholder = isPlaceholder(id);
    return {
      id, placeholder, name: placeholder ? `Other ${(e?.role || "").toLowerCase()} (name not recorded)` : e?.name || "Deleted employee", employeeId: e?.employeeId || "", role: e?.role || "", roleGroup: e ? roleGroupOf(e.role) : "",
      branch: e?.branch || "", active: !!e?.isactive, surgeries: t?.surgeries || 0, grafts: t?.grafts || 0, ...Object.fromEntries(SLOTS.map(([s]) => [s, t?.slots[s] || 0])), last: ever_.get(id)?.last || null,
    };
  }).sort((a, b) => a.placeholder - b.placeholder || b.surgeries - a.surgeries || a.name.localeCompare(b.name));
}
async function teamMembers({ roleGroup, status, q, sort, dir, page, pageSize, ...p }, ctx) {
  const text = String(q || "").trim().toLowerCase();
  const rows = sorted((await teamAll(p, ctx)).filter((r) => (!roleGroup || r.roleGroup === roleGroup) && (!status || r.active === (status === "active")) && (!text || r.name.toLowerCase().includes(text) || r.employeeId.toLowerCase().includes(text))), sort, dir);
  return paged({ rows: [...rows.filter((r) => !r.placeholder), ...rows.filter((r) => r.placeholder)] }, { page, pageSize }); // "Other" stays last, whatever the sort
}

const WEEKS = 12;
async function memberDetail({ id, ...p }, ctx) {
  const { employee: e } = await findEmployee({ id });
  const ids = await employeeIds(e.id), today = todayISTKey(), from = addDays(bucketOf(today, "week"), -7 * (WEEKS - 1));
  const inSlot = { $or: SLOTS.map(([s]) => ({ [`surgery.${s}`]: { $in: ids } })) };
  const [mine, recent, [last], map] = await Promise.all([
    Patient.find({ $and: [await surgeryMatch(p, ctx.entity), inSlot] }).select("surgery").lean(),
    Patient.find({ $and: [periodMatch({ from, to: today, branch: "All", dateField: "surgeryDate" }, ctx.entity), inSlot] }).select("surgery.surgeryDate").lean(),
    Patient.find({ $and: [periodMatch({ from: "2000-01-01", to: today, branch: "All", dateField: "surgeryDate" }, ctx.entity), inSlot] }).select("surgery.surgeryDate").sort({ "surgery.surgeryDate": -1 }).limit(1).lean(),
    mergedMap(),
  ]);
  const own = new Set(ids.map(String)), slots = {}, with_ = new Map();
  let grafts = 0, withGrafts = 0;
  for (const { surgery } of mine) {
    if (surgery.graftsImplanted > 0) { grafts += surgery.graftsImplanted; withGrafts += 1; }
    const partners = new Map();
    for (const [s, label] of SLOTS) {
      const here = (surgery[s] || []).map(String);
      if (here.some((x) => own.has(x))) slots[s] = (slots[s] || 0) + 1;
      for (const x of here.filter((y) => !own.has(y) && !isPlaceholder(y))) { const k = canonicalId(map, x); partners.set(k, (partners.get(k) || new Set()).add(label)); }
    }
    for (const [k, labels] of partners) { const w = with_.get(k) || { count: 0, as: {} }; w.count += 1; for (const l of labels) w.as[l] = (w.as[l] || 0) + 1; with_.set(k, w); }
  }
  const people = await employeeLookup([...with_.keys()]);
  const perDay = {};
  for (const { surgery } of recent) { const d = toISTDateKey(surgery.surgeryDate); perDay[d] = (perDay[d] || 0) + 1; }
  return {
    id: e.id, name: e.name, figures: { surgeries: mine.length, grafts, avgGrafts: withGrafts ? Math.round(grafts / withGrafts) : null, withGrafts, last: last?.surgery.surgeryDate || null },
    slots: SLOTS.map(([key, label]) => ({ key, label, count: slots[key] || 0 })),
    weeks: Array.from({ length: WEEKS }, (_, w) => { const start = addDays(from, w * 7), days = Array.from({ length: 7 }, (_x, d) => { const day = addDays(start, d); return { day, count: perDay[day] || 0, future: day > today }; }); return { start, days, total: days.reduce((s, d) => s + d.count, 0) }; }),
    coworkers: [...with_].map(([k, w]) => ({ id: k, name: people.of(k)?.name || "Deleted employee", count: w.count, as: Object.entries(w.as).sort((a, b) => b[1] - a[1]).map(([l]) => l).join(", ") })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).slice(0, 20),
  };
}

// ── Aftercare ── No planned dates exist in the CRM, so nothing here is "due": only what is recorded, and what is not.
export const SESSION_WINDOW = { from: 30, to: 120 }, WASH_WINDOW = { from: 1, to: 14 }; // days since surgery
async function aftercareWindow({ from, to }, { branch }, ctx) {
  const today = todayISTKey();
  const docs = await Patient.find(periodMatch({ from: addDays(today, -to), to: addDays(today, -from), branch, dateField: "surgeryDate" }, ctx.entity)).select(`${LIST_FIELDS} afterSurgery`).sort({ "surgery.surgeryDate": 1, _id: 1 }).lean();
  // A session is one on the patient or a paid PRP / GFC entry (as the PRP pages count), after the surgery day, in any books.
  const paid = await Transactions.find({ ...revenueTxnMatch(), patient: { $in: docs.map((d) => d._id) }, procedure: { $in: PRP_PROCEDURES } }).select("patient date").lean();
  const payments = new Map();
  for (const t of paid) payments.set(String(t.patient), [...(payments.get(String(t.patient)) || []), t.date]);
  const rows = await surgeryRows(docs);
  return rows.map((r, i) => {
    const a = docs[i].afterSurgery || {}, day = toISTDateKey(r.date);
    const after = [...(a.prp || []).map((s) => s.date), ...(payments.get(r.id) || [])].filter((d) => d && toISTDateKey(d) > day).map((d) => new Date(d).getTime());
    return { ...r, daysSince: daysBetween(day, today) - 1, lastSession: after.length ? new Date(Math.max(...after)) : null, headwash: a.headwashDate || null, bandage: a.bandageRemovalDate || null };
  });
}
export async function aftercareRows({ branch, view = "noSession", q, sort = "daysSince", dir = "desc" }, ctx) {
  const [late, recent] = await Promise.all([aftercareWindow(SESSION_WINDOW, { branch }, ctx), aftercareWindow(WASH_WINDOW, { branch }, ctx)]);
  const list = view === "wash" ? recent.filter((r) => !r.headwash || !r.bandage) : view === "washAll" ? recent : view === "sessions" ? late : late.filter((r) => !r.lastSession);
  return {
    rows: sorted(list.filter((r) => matchesText(r, q)), sort, dir),
    sessions: { surgeries: late.length, none: late.filter((r) => !r.lastSession).length }, wash: { surgeries: recent.length, headwash: recent.filter((r) => r.headwash).length, bandage: recent.filter((r) => r.bandage).length },
  };
}

// ── Photo quality ── A review with a rating is finished; verdicts are free sentences, so the split is by rating.
export async function qualityRows({ from, to, branch, rating, q, sort = "reviewedAt", dir = "desc" }, ctx) {
  const found = await PatientAiReview.find({ rating: { $gte: 1 }, reviewedAt: dateMatch({ from, to }) }).select("patient rating verdict summary confidence issues reviewedAt").lean();
  const by = new Map(found.map((r) => [String(r.patient), r]));
  const docs = await Patient.find(withBooks(ctx.entity, { _id: { $in: found.map((r) => r.patient) }, ...branchMatch(branch, "personal.branch") }, "personal.branch", "PatientSurgery")).select(LIST_FIELDS).lean();
  const all = (await surgeryRows(docs)).map((r) => { const v = by.get(r.id); return { ...r, rating: v.rating, verdict: v.verdict || "", summary: v.summary || "", confidence: v.confidence || "", issues: (v.issues || []).map((x) => ({ title: x.title, severity: x.severity })), issueText: (v.issues || []).map((x) => x.title).join(", "), reviewedAt: v.reviewedAt }; });
  return { all, rows: sorted(all.filter((r) => (!rating || r.rating === rating) && matchesText(r, q)), sort, dir) };
}
async function quality({ page, pageSize, ...p }, ctx) {
  const [{ all, rows }, failed, running] = await Promise.all([qualityRows(p, ctx), PatientAiReview.countDocuments({ status: "failed" }), PatientAiReview.countDocuments({ status: "processing" })]);
  const avg = (list) => (list.length ? Math.round((list.reduce((s, r) => s + r.rating, 0) / list.length) * 10) / 10 : null);
  const group = (namesOf) => {
    const m = new Map();
    for (const r of all) for (const name of new Set(namesOf(r))) m.set(name, [...(m.get(name) || []), r]);
    return [...m].map(([key, list]) => ({ key, label: key, reviews: list.length, rating: avg(list) })).sort((a, b) => b.reviews - a.reviews || a.label.localeCompare(b.label));
  };
  const names = (...slots) => (r) => slots.flatMap((s) => (r[s] ? r[s].split(", ") : []));
  const issues = new Map();
  for (const x of all.flatMap((r) => r.issues)) { const k = (x.title || "").trim().toLowerCase(), t = issues.get(k) || { key: k, label: x.title, count: 0, major: 0 }; t.count += 1; if (x.severity === "major") t.major += 1; issues.set(k, t); }
  return paged({
    reviews: all.length, average: avg(all), ratings: [5, 4, 3, 2, 1].map((n) => ({ rating: n, count: all.filter((r) => r.rating === n).length })), issues: [...issues.values()].sort((a, b) => b.count - a.count || b.major - a.major).slice(0, 12),
    byDoctor: group(names("doctor")), byTechnician: group(names("seniorTech", "implanterRight", "implanterLeft")), failed, running, rows,
  }, { page, pageSize });
}

// ── Overview ──
export async function surgeryOverview({ from, to, branch }, ctx) {
  const run = await runner(ctx), P = { from, to, branch }, today = todayISTKey(), tomorrow = addDays(today, 1);
  const [kpis, days, ahead, waiting, team] = await Promise.all([
    run("surgery.kpis", P), run("surgery.byGroup", { ...P, groupBy: "day" }), scheduleRows({ from: today, to: addDays(today, 7), branch }, ctx), run("surgery.upcoming", { branch, pageSize: 8 }), teamAll(P, ctx),
  ]);
  const card = ({ id, name, place, ot, technique, doctor, pending }) => ({ id, name, place, ot, technique, doctor, pending });
  return {
    kpis, next7: ahead.counts.scheduled, trend: days.rows.map((r) => ({ key: r.key, surgeries: r.surgeries, grafts: r.grafts })),
    today: { date: today, rows: ahead.rows.filter((r) => r.day === today).map(card) }, tomorrow: { date: tomorrow, rows: ahead.rows.filter((r) => r.day === tomorrow).map(card) },
    waiting: waiting.rows, team: team.filter((r) => r.surgeries && !r.placeholder).slice(0, 8),
  };
}

// ── Registry ──
const schema = (properties, required = []) => ({ type: "object", properties, required, additionalProperties: false });
const P = { ...PERIOD_PROPS, ...BRANCH_PROP }, NEED = ["from", "to"];
const Q = { q: { type: "string", description: "Name or phone" } };
export const SURGERY_DEPT_METRICS = [
  {
    id: "surgery.schedule", department: "surgery", title: "OT schedule",
    description: "Every surgery dated in the period, past and future: patient, location and OT, technique, grafts needed, OT team, pending money, state (scheduled, today, done) and noDoctor. Only the day is recorded, not the time.",
    params: schema({
      ...P, ...Q, location: { type: "string", description: "In capitals, as returned in place" }, ot: { type: "integer" }, doctorId: { type: "string", description: 'Employee id, or "none"' }, state: { type: "string", enum: ["scheduled", "today", "done", "noDoctor"] },
      all: { type: "boolean", description: `No paging; at most ${CALENDAR_DAYS} days` }, ...LIST_PROPS, sort: { type: "string", enum: ["date", "name", "place", "ot", "graftsNeeded", "pending"] },
    }, NEED),
    ai: true, maxRows: 2000, run: schedule,
  },
  {
    id: "surgery.waiting", department: "surgery", title: "Waiting for a date, with reasons",
    description: "Paid patients with no surgery date, as of now, by days since their last payment. kind: operated = aftercare, an OT team or sessions are recorded, so the surgery probably happened and the date is missing; sessions = only PRP / GFC was suggested; surgery = nothing explains it. kinds and buckets count everyone before the other filters.",
    params: schema({
      ...BRANCH_PROP, ...Q, kind: { type: "string", enum: ["surgery", "operated", "sessions"] }, bucket: { type: "string", enum: WAIT_BUCKETS.map((b) => b.key) }, status: { type: "string", enum: ["BOOKING_DONE", "SURGERY_BOOKED"] },
      counsellorId: { type: "string", description: 'Employee id, or "none"' }, olderThan: { type: "integer", minimum: 0, description: "Last payment more than this many days ago, or none" }, ...LIST_PROPS, sort: { type: "string", enum: ["name", "branch", "daysSincePayment", "package", "received", "pending"] },
    }),
    ai: true, run: async ({ page, pageSize, ...p }, ctx) => paged(await waitingRows(p, ctx), { page, pageSize }),
  },
  {
    id: "surgery.doneStats", department: "surgery", title: "Surgeries done, split",
    description: "Surgeries done in the period by technique, location, doctor and number of grafts, and how many lack grafts or technique (missing).",
    params: schema(P, NEED), ai: true, run: doneStats,
  },
  {
    id: "surgery.teamMembers", department: "surgery", title: "Surgical team",
    description: "Everyone in an OT team in the period, plus active doctors and technicians: surgeries (each counted once per person), surgeries per slot, grafts implanted in their surgeries, last surgery date. placeholder: \"Other\" was chosen instead of a name; don't rank it.",
    params: schema({ ...P, ...Q, roleGroup: { type: "string", enum: TEAM_GROUPS }, status: { type: "string", enum: ["active", "left"] }, ...LIST_PROPS, sort: { type: "string", enum: ["name", "branch", "surgeries", "grafts", "last", ...SLOTS.map(([s]) => s)] } }, NEED),
    ai: true, run: teamMembers,
  },
  {
    id: "surgery.memberDetail", department: "surgery", title: "One surgical team member",
    description: "One doctor or technician by employee id: surgeries and grafts in the period, by slot, who they work with most, and surgeries per day for the last 12 weeks.",
    params: schema({ ...P, id: { type: "string" } }, [...NEED, "id"]), ai: true, run: memberDetail,
  },
  {
    id: "surgery.aftercare", department: "surgery", title: "Aftercare recorded",
    description: "As of now. noSession (default): surgery 30–120 days ago and no PRP / GFC session recorded or paid since; sessions: all those surgeries with the last session; wash: surgery 1–14 days ago with no head wash or bandage removal recorded; washAll: all of those. The CRM has no planned dates, so nothing is overdue.",
    params: schema({ ...BRANCH_PROP, ...Q, view: { type: "string", enum: ["noSession", "sessions", "wash", "washAll"] }, ...LIST_PROPS, sort: { type: "string", enum: ["name", "branch", "daysSince", "lastSession"] } }),
    ai: true, run: async ({ page, pageSize, ...p }, ctx) => paged(await aftercareRows(p, ctx), { page, pageSize }),
  },
  {
    id: "surgery.quality", department: "surgery", title: "AI photo reviews",
    description: "AI photo reviews finished in the period (surgeries from 1 Dec 2026): average rating out of 5, how many of each rating, common issues, average by doctor and technician, and each reviewed patient. failed and running count all reviews now.",
    params: schema({ ...P, ...Q, rating: { type: "integer", minimum: 1, maximum: 5 }, ...LIST_PROPS, sort: { type: "string", enum: ["reviewedAt", "rating", "name", "date"] } }, NEED), ai: true, run: quality,
  },
];
