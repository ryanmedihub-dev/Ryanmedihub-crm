// Collab department pages (v2 part 11): overview, one clinic, its balance statement, one case.
// Balances come from the collab settlement libraries (computeBalances, the payable / receivable stages);
// the statement only lays the same documents out by date.
// entity: date-field — collab documents are matched by clinic through clinicMatch (mergeBranchFilter); collab cities are Ryan's.
import CollabCase from "@/models/CollabCase";
import CollabSettlement from "@/models/CollabSettlement";
import Payable from "@/models/Payable";
import Receivable from "@/models/Receivable";
import Transactions from "@/models/Transactions";
import { COLLAB_BRANCHES } from "@/lib/branches";
import { computeBalances } from "@/lib/finance/reports/collab";
import { unsettledMethodsSync } from "@/lib/masterData";
import { buildPayableAggregationStages } from "@/lib/payableAggregation";
import { buildReceivableAggregationStages } from "@/lib/receivableAggregation";
import { DIRECTION, NOTE, byClinic, caseRow, caseRows, city, clinicMatch, collabKpis, txColl } from "@/lib/owner/metrics/collab";
import { objectId } from "@/lib/owner/metrics/marketing";
import { SALES_METRICS } from "@/lib/owner/metrics/sales";
import { OwnerParamError, PERIOD_PROPS } from "@/lib/owner/params";
import { autoGroup } from "@/lib/owner/periods";

const money = (n) => Math.round((n || 0) * 100) / 100;
const schema = (properties, required = []) => ({ type: "object", properties, required, additionalProperties: false });
const CLINIC = { clinic: { type: "string", enum: COLLAB_BRANCHES } };
const salesBy = (p, ctx) => SALES_METRICS.find((m) => m.id === "sales.byGroup").run(p, ctx);
const ADJ_REMARK = /^\[PAYSYNC-ADJ\] case ([a-f0-9]{24})/; // the collab sheet sync's adjustment documents (lib/finance/reports/collab)
const needCity = (clinic) => { if (!clinic) throw new OwnerParamError("Pick a collab city"); return city(clinic); };

async function overview(p, ctx) {
  const [kpis, cities] = await Promise.all([collabKpis(p, ctx), byClinic(p, ctx)]);
  return { ...kpis, cities };
}

async function clinicDetail({ clinic, from, to }, ctx) {
  clinic = needCity(clinic);
  const group = autoGroup({ from, to });
  const [kpis, trend, { balances }, last] = await Promise.all([
    collabKpis({ from, to, clinic }, ctx),
    salesBy({ from, to, branch: clinic, groupBy: group }, ctx),
    computeBalances(clinicMatch(clinic, ctx.entity), txColl()),
    CollabSettlement.findOne({ clinic: clinicMatch(clinic, ctx.entity) }).sort({ date: -1 }).select("date direction amount").lean(),
  ]);
  const b = balances[0] || {};
  return {
    clinic, ...kpis, group,
    trend: trend.rows.map((r) => ({ bucket: r.key, revenue: r.revenue || 0 })),
    cases: b.caseCount || 0, raisedTheyOwe: money(b.totalReceivable), raisedWeOwe: money(b.totalPayable),
    lastSettlement: last ? { date: last.date, direction: DIRECTION[last.direction], amount: last.amount } : null,
  };
}

// Running statement with one clinic: every collab receivable (+, they owe us) and payable (−, we owe them)
// on the day it was raised, every payment against them, newest last. Closing = Σ receivable pending −
// Σ payable pending = the clinic's balance (computeBalances). Money paid beyond a document's amount
// doesn't count in that balance: it gets its own line so the sum still agrees.
export function statementRows(docs, lines) {
  const rows = [];
  for (const d of docs) {
    const s = d.side === "R" ? 1 : -1;
    rows.push({ date: d.createdAt, kind: d.side === "R" ? "They owe us (raised)" : "We owe them (raised)", doc: d, amount: s * d.total });
    const mine = lines.filter((l) => l.docId === d.id);
    let listed = 0;
    for (const l of mine) { rows.push({ date: l.date, kind: l.kind, doc: d, amount: -s * l.amount, line: l }); listed += l.amount; }
    const other = money(d.done - listed);
    if (Math.abs(other) > 0.005) rows.push({ date: d.createdAt, kind: "Settled another way (advance / borrowing)", doc: d, amount: -s * other });
    const beyond = money(d.done - d.total);
    if (beyond > 0.005) rows.push({ date: mine.at(-1)?.date || d.createdAt, kind: d.side === "R" ? "Received beyond the amount (not in the balance)" : "Paid beyond the amount (not in the balance)", doc: d, amount: s * beyond });
  }
  rows.sort((a, b) => new Date(a.date) - new Date(b.date) || (a.line ? 1 : 0) - (b.line ? 1 : 0));
  let run = 0;
  return rows.map((r) => { run = money(run + r.amount); return { ...r, amount: money(r.amount), balance: run }; });
}

async function balanceStatement({ clinic }, ctx) {
  clinic = needCity(clinic);
  const cm = clinicMatch(clinic, ctx.entity);
  const base = (who) => ({ [`${who}.kind`]: "COLLAB_CLINIC", [`${who}.label`]: cm, branch: { $in: COLLAB_BRANCHES }, isCancelled: { $ne: true } });
  const project = { $project: { totalAmount: 1, received: 1, paid: 1, pending: 1, createdAt: 1, remarks: 1, revenueCategory: 1, expenseCategory: 1 } };
  const [recs, pays, cases, { balances }] = await Promise.all([
    Receivable.aggregate([{ $match: base("payer") }, ...buildReceivableAggregationStages(txColl()), project]),
    Payable.aggregate([{ $match: base("payee") }, ...buildPayableAggregationStages(txColl()), project]),
    CollabCase.find({ clinic: cm }).select("patient procedure clinicSharePayable clinicShareReceivable").populate("patient", "personal.name").lean(),
    computeBalances(cm, txColl()),
  ]);
  const caseOf = new Map();
  for (const c of cases) for (const k of [c.clinicSharePayable, c.clinicShareReceivable]) if (k) caseOf.set(String(k), c);
  const byId = new Map(cases.map((c) => [String(c._id), c]));
  const doc = (d, side) => {
    const c = caseOf.get(String(d._id)) || byId.get(String(d.remarks || "").match(ADJ_REMARK)?.[1]);
    return { id: String(d._id), side, createdAt: d.createdAt, total: money(d.totalAmount), done: money(side === "R" ? d.received : d.paid), case: c ? { id: String(c._id), patientId: c.patient?._id ? String(c.patient._id) : null, patient: c.patient?.personal?.name || "", procedure: c.procedure } : null };
  };
  const docs = [...recs.map((d) => doc(d, "R")), ...pays.map((d) => doc(d, "P"))];
  const recIds = recs.map((d) => d._id), payIds = pays.map((d) => d._id);
  const [txns, settlements] = await Promise.all([
    docs.length ? Transactions.find({ $or: [{ receivableId: { $in: recIds } }, { "receivableAllocations.receivableId": { $in: recIds } }, { payableId: { $in: payIds } }] })
      .select("date amount method costType approvalStatus receivableId receivableAllocations payableId").lean() : [],
    CollabSettlement.find({ clinic: cm }).select("generatedTransactions mode date").lean(),
  ]);
  const viaSettlement = new Map(settlements.flatMap((s) => (s.generatedTransactions || []).map((t) => [String(t), s])));
  const unsettled = unsettledMethodsSync();
  const recSet = new Set(recIds.map(String)), paySet = new Set(payIds.map(String));
  const lines = [];
  // The rows the receivable / payable stages count (receivableAggregation receiptJoins, payableAggregation paymentJoins).
  for (const t of txns) {
    const s = viaSettlement.get(String(t._id));
    const kind = s ? `Settlement${s.mode ? ` (${s.mode})` : ""}` : "Payment";
    if (t.payableId && paySet.has(String(t.payableId)) && t.approvalStatus === "APPROVED") lines.push({ id: String(t._id), docId: String(t.payableId), date: t.date, amount: t.amount, kind });
    if (t.costType !== "Revenue" || t.approvalStatus !== "APPROVED" || unsettled.includes(t.method)) continue;
    if (t.receivableAllocations?.length) for (const a of t.receivableAllocations) { if (recSet.has(String(a.receivableId))) lines.push({ id: String(t._id), docId: String(a.receivableId), date: t.date, amount: a.amount, kind }); }
    else if (t.receivableId && recSet.has(String(t.receivableId))) lines.push({ id: String(t._id), docId: String(t.receivableId), date: t.date, amount: t.amount, kind });
  }
  const rows = statementRows(docs, lines);
  const b = balances[0] || {};
  return {
    clinic, balance: money(b.netPosition), theyOwe: money(b.outstandingReceivable), weOwe: money(b.outstandingPayable),
    rows: rows.map((r) => ({
      date: r.date, what: r.kind, docType: r.doc.side === "R" ? "receivable" : "payable", docId: r.doc.id, transactionId: r.line?.id || null,
      caseId: r.doc.case?.id || null, patientId: r.doc.case?.patientId || null, patient: r.doc.case?.patient || "", procedure: r.doc.case?.procedure || "",
      amount: r.amount, balance: r.balance,
    })),
  };
}

async function caseDetail({ id }, ctx) {
  const _id = objectId(id, "id");
  const { rows: [r] } = await caseRows({ _id, clinic: clinicMatch("", ctx.entity) }, { pageSize: 1 });
  if (!r) throw new OwnerParamError("Collab case not found", 404);
  const [k, txns, settlements] = await Promise.all([
    CollabCase.findById(_id).select("clinicCollections clinicSharePayable clinicShareReceivable clinicShareSettledAt remarks log").lean(),
    Transactions.find({ "collabRef.caseId": _id }).select("date amount method furtherMode costType approvalStatus transactionCategory procedure receivableId payableId isReversed createdBy.name").sort({ date: 1 }).lean(),
    CollabSettlement.find({ "coveredCases.case": _id }).select("date direction amount mode coveredCases reference").sort({ date: 1 }).lean(),
  ]);
  return {
    ...caseRow(r), patientPackage: r.patientPackage ?? null, patientPending: r.patientOutstanding ?? null,
    payable: k.clinicSharePayable ? { id: String(k.clinicSharePayable), total: r.payableTotal, pending: r.payableValue, status: r.payableStatus } : null,
    receivable: k.clinicShareReceivable ? { id: String(k.clinicShareReceivable), total: r.receivableTotal, pending: r.receivableValue, status: r.receivableStatus } : null,
    shareSettledAt: k.clinicShareSettledAt || null, remarks: k.remarks || "",
    collections: (k.clinicCollections || []).map((c) => ({ date: c.date, amount: c.amount, discount: c.discount || 0, by: c.collectedBy === "US" ? "Us" : "Clinic", mode: c.mode || "", reference: c.reference || "", note: c.note || "", recordedBy: c.recordedBy?.name || "" })),
    transactions: txns.map((t) => ({ id: String(t._id), date: t.date, amount: money(t.amount), method: t.method || "", account: t.furtherMode || "", kind: t.costType === "Revenue" ? "Received" : "Paid", category: t.transactionCategory || "", status: t.isReversed ? "Reversed" : t.approvalStatus || "", by: t.createdBy?.name || "" })),
    settlements: settlements.map((s) => ({ id: String(s._id), date: s.date, direction: DIRECTION[s.direction], amount: s.amount, mode: s.mode || "", forThisCase: (s.coveredCases || []).find((c) => String(c.case) === id)?.amount ?? null, reference: s.reference || "" })),
    log: (k.log || []).map((l) => ({ action: l.action || "", from: l.previousValue || "", to: l.newValue || "", note: l.note || "", by: l.performedBy?.name || "", at: l.performedAt || null })),
  };
}

export const COLLAB_DEPT_METRICS = [
  {
    id: "collab.overview", department: "collab", title: "Collab overview",
    description: `The collab summary (collab.kpis) and one row per city (collab.byClinic) in one call. ${NOTE}`,
    params: schema({ ...PERIOD_PROPS }, ["from", "to"]), ai: false,
    run: overview,
  },
  {
    id: "collab.clinicDetail", department: "collab", title: "One collab clinic",
    description: `One collab city: appointments, came, converted, money earned in the period (and the previous period), money earned per day / week, open cases now, balance with the clinic now (net: + they owe us, − we owe them), all-time amounts raised each way, settlements in the period and the last settlement. ${NOTE}`,
    params: schema({ ...PERIOD_PROPS, ...CLINIC }, ["from", "to", "clinic"]), ai: true,
    run: clinicDetail,
  },
  {
    id: "collab.balanceStatement", department: "collab", title: "Balance statement with a collab clinic",
    description: "A running statement with one collab clinic, like a ledger: each amount the clinic owes us (receivable) or we owe them (payable) on the day it was raised, each payment / settlement against it, and the running balance (+ they owe us). The closing balance equals the clinic's balance now.",
    params: schema({ ...CLINIC }, ["clinic"]), ai: true, maxRows: 2000,
    run: balanceStatement,
  },
  {
    id: "collab.caseDetail", department: "collab", title: "One collab case",
    description: "One collab case: patient, city, procedure, package, clinic share, collected by us / the clinic, what the patient owes, the clinic-share payable / receivable and their status, collections, linked finance entries and settlements covering it.",
    params: schema({ id: { type: "string" } }, ["id"]), ai: true,
    run: caseDetail,
  },
];
