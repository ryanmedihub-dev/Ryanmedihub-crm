// Collab clinics: patients and money in the collab cities, cases and settlements with the clinics.
// entity: date-field — filters collab clinics only (always Ryan's); patients / sales use their own books rules.
import CollabCase from "@/models/CollabCase";
import CollabSettlement from "@/models/CollabSettlement";
import Patient from "@/models/Patient";
import Transactions from "@/models/Transactions";
import { COLLAB_BRANCHES } from "@/lib/branches";
import { mergeBranchFilter } from "@/lib/entities";
import { computeBalances, computeCases } from "@/lib/finance/reports/collab";
import { LIST_PROPS, OwnerParamError, PERIOD_PROPS } from "@/lib/owner/params";
import { dateMatch, previousPeriod } from "@/lib/owner/periods";
import { PATIENT_METRICS } from "@/lib/owner/metrics/patients";
import { SALES_METRICS, kpisFor } from "@/lib/owner/metrics/sales";

const money = (n) => Math.round((n || 0) * 100) / 100;
export const TRACKING_FROM = "2026-11-01"; // collab case tracking restarted; earlier cases were closed
const run = (list, id) => list.find((m) => m.id === id).run;
const funnel = (p, ctx) => run(PATIENT_METRICS, "patients.funnel")(p, ctx);
const salesBy = (p, ctx) => run(SALES_METRICS, "sales.byGroup")(p, ctx);

export const city = (clinic) => {
  if (clinic && !COLLAB_BRANCHES.includes(clinic)) throw new OwnerParamError("Pick a collab city");
  return clinic || "";
};
// The clinic match the collab-settlement routes use (a La Dolce view matches nothing).
export const clinicMatch = (clinic, entity) => mergeBranchFilter(entity, { clinic: clinic || { $in: COLLAB_BRANCHES } }, "clinic").clinic;
export const txColl = () => Transactions.collection.name;

async function settlementTotals({ from, to, clinic }, entity) {
  const rows = await CollabSettlement.aggregate([
    { $match: { clinic: clinicMatch(clinic, entity), date: dateMatch({ from, to }) } },
    { $group: { _id: "$direction", amount: { $sum: "$amount" }, count: { $sum: 1 } } },
  ]);
  const of = (d) => rows.find((r) => r._id === d) || {};
  return { theyPaid: money(of("THEY_PAID").amount), wePaid: money(of("WE_PAID").amount), count: rows.reduce((s, r) => s + r.count, 0) };
}

export async function collabKpis({ from, to, clinic }, ctx) {
  clinic = city(clinic);
  const branch = clinic || "COLLAB";
  const prev = previousPeriod({ from, to });
  const [patients, sales, salesBefore, open, { totals }, settled] = await Promise.all([
    funnel({ from, to, branch }, ctx),
    kpisFor({ from, to, branch }, ctx),
    kpisFor({ ...prev, branch }, ctx),
    CollabCase.countDocuments({ clinic: clinicMatch(clinic, ctx.entity), status: "OPEN" }),
    computeBalances(clinicMatch(clinic, ctx.entity), txColl()),
    settlementTotals({ from, to, clinic }, ctx.entity),
  ]);
  return {
    appointments: patients.appointments, consulted: patients.consulted, converted: patients.converted, revenue: sales.revenue,
    openCases: open, theyOwe: money(totals.totalReceivable), weOwe: money(totals.totalPayable), net: money(totals.totalReceivable - totals.totalPayable),
    settlements: settled,
    previous: { appointments: patients.previous.appointments, consulted: patients.previous.consulted, converted: patients.previous.converted, revenue: salesBefore.revenue },
    previousPeriod: prev,
  };
}

// Every case row, with what was collected (the collab-settlement cases logic).
export async function caseRows(match, { page = 1, pageSize = 10_000, q = "" } = {}) {
  return computeCases({ match, search: String(q).trim().slice(0, 60), page, limit: pageSize, txCollection: txColl(), patientCollection: Patient.collection.name });
}
const caseMatch = ({ from, to, clinic, status, scope = "period" }, entity) => ({
  clinic: clinicMatch(city(clinic), entity),
  ...(scope === "open" ? { status: "OPEN" } : { createdAt: dateMatch({ from, to }), ...(status ? { status } : { status: { $ne: "CANCELLED" } }) }),
});
export const caseRow = (r) => ({
  id: String(r._id), patientId: r.patient ? String(r.patient) : null, patientName: r.patientName || "", phone: r.patientPhone || "", clinic: r.clinic, procedure: r.procedure,
  packageAmount: r.packageAmount, clinicShare: r.clinicShare, collectedByUs: money(r.collectedByUs), collectedByClinic: money(r.collectedByClinic), discount: money(r.totalDiscount),
  patientOwes: money(r.caseOutstanding), theyOwe: money(r.receivableValue || 0), weOwe: money(r.payableValue || 0), net: money((r.receivableValue || 0) - (r.payableValue || 0)),
  status: r.status, createdAt: r.createdAt,
});

export async function byClinic({ from, to }, ctx) {
  const [visits, sales, { rows: cases }, { balances }, lastSettled] = await Promise.all([
    funnel({ from, to, branch: "COLLAB", groupBy: "branch" }, ctx),
    salesBy({ from, to, branch: "COLLAB", groupBy: "branch" }, ctx),
    caseRows(caseMatch({ from, to }, ctx.entity)),
    computeBalances(clinicMatch("", ctx.entity), txColl()),
    CollabSettlement.aggregate([{ $match: { clinic: clinicMatch("", ctx.entity) } }, { $group: { _id: "$clinic", last: { $max: "$date" } } }]),
  ]);
  const v = new Map(visits.rows.map((r) => [r.key, r])), s = new Map(sales.rows.map((r) => [r.key, r])), b = new Map(balances.map((r) => [r.clinic, r]));
  const last = new Map(lastSettled.map((r) => [r._id, r.last]));
  return COLLAB_BRANCHES.map((c) => {
    const mine = cases.filter((r) => r.clinic === c);
    const sum = (k) => money(mine.reduce((t, r) => t + (r[k] || 0), 0));
    const bal = b.get(c) || {};
    return {
      key: c, label: c,
      appointments: v.get(c)?.appointments || 0, consulted: v.get(c)?.consulted || 0, converted: v.get(c)?.converted || 0, revenue: s.get(c)?.revenue || 0,
      cases: mine.length, packageTotal: sum("packageAmount"), collectedByUs: sum("collectedByUs"), collectedByClinic: sum("collectedByClinic"), clinicShare: sum("clinicShare"),
      openCases: bal.openCaseCount || 0, theyOwe: money(bal.outstandingReceivable), weOwe: money(bal.outstandingPayable), net: money(bal.netPosition),
      lastSettlement: last.get(c) || null,
    };
  });
}

export async function caseList({ page = 1, pageSize = 25, q, ...p }, ctx) {
  const { rows, total } = await caseRows(caseMatch(p, ctx.entity), { page, pageSize, q });
  return { rows: rows.map(caseRow), total };
}

export const DIRECTION = { THEY_PAID: "They paid us", WE_PAID: "We paid them" };
export async function settlementRows({ from, to, clinic, page = 1, pageSize = 25 }, ctx) {
  const match = { clinic: clinicMatch(city(clinic), ctx.entity), date: dateMatch({ from, to }) };
  const [rows, total, totals] = await Promise.all([
    CollabSettlement.find(match).sort({ date: -1 }).skip((page - 1) * pageSize).limit(pageSize).lean(),
    CollabSettlement.countDocuments(match),
    settlementTotals({ from, to, clinic }, ctx.entity),
  ]);
  const caseIds = rows.flatMap((r) => (r.coveredCases || []).map((c) => c.case)).filter(Boolean);
  const cases = caseIds.length ? await CollabCase.find({ _id: { $in: caseIds } }).select("patient procedure").populate("patient", "personal.name").lean() : [];
  const caseBy = new Map(cases.map((c) => [String(c._id), c]));
  return {
    rows: rows.map((r) => ({
      id: String(r._id), date: r.date, clinic: r.clinic, direction: DIRECTION[r.direction], amount: r.amount, mode: r.mode || "", reference: r.reference || "", cases: r.coveredCases?.length || 0, remarks: r.remarks || "", by: r.createdBy?.name || "",
      covered: (r.coveredCases || []).map((c) => { const k = caseBy.get(String(c.case)); return { caseId: String(c.case), patientId: k?.patient?._id ? String(k.patient._id) : null, patient: k?.patient?.personal?.name || "", procedure: k?.procedure || "", amount: c.amount ?? null }; }),
      transactions: (r.generatedTransactions || []).map(String),
    })),
    total, totals,
  };
}

const schema = (properties, required = []) => ({ type: "object", properties, required, additionalProperties: false });
const CLINIC = { clinic: { type: "string", enum: COLLAB_BRANCHES } };
export const NOTE = "Collab case tracking restarted on 1 Nov 2026: earlier cases were closed, so case and settlement figures before then are not reliable. Patient and revenue counts are unaffected.";

export const COLLAB_METRICS = [
  {
    id: "collab.kpis", department: "collab", title: "Collab clinics summary",
    description: `Collab cities (one city or all): appointments, came, converted (visit date in the period), money earned (sales), open cases now, what clinics owe us / we owe clinics now (net = theyOwe − weOwe; positive = they owe us), settlements in the period. ${NOTE}`,
    params: schema({ ...PERIOD_PROPS, ...CLINIC }, ["from", "to"]), ai: true,
    run: collabKpis,
  },
  {
    id: "collab.byClinic", department: "collab", title: "Collab cities",
    description: `One row per collab city: appointments, came, converted, money earned (period); cases created in the period with package total, collected by us, collected by the clinic, clinic share; open cases and balance with the clinic now. ${NOTE}`,
    params: schema({ ...PERIOD_PROPS }, ["from", "to"]), ai: true,
    run: async (p, ctx) => ({ rows: await byClinic(p, ctx) }),
  },
  {
    id: "collab.cases", department: "collab", title: "Collab cases",
    description: "Collab cases: patient, city, procedure, package, clinic share, collected by us / the clinic, what the patient still owes, balance with the clinic, status. scope 'period' (default) = created in the period; 'open' = every case open now.",
    params: schema({ ...PERIOD_PROPS, ...CLINIC, status: { type: "string", enum: ["OPEN", "SETTLED", "CANCELLED"] }, scope: { type: "string", enum: ["period", "open"] }, q: { type: "string" }, ...LIST_PROPS }, ["from", "to"]), ai: true, maxRows: 50,
    run: caseList,
  },
  {
    id: "collab.settlements", department: "collab", title: "Collab settlements",
    description: "Settlements with collab clinics dated in the period: date, city, who paid whom, amount, mode, cases covered; with totals they paid / we paid.",
    params: schema({ ...PERIOD_PROPS, ...CLINIC, ...LIST_PROPS }, ["from", "to"]), ai: true, maxRows: 50,
    run: settlementRows,
  },
];
