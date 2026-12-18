// Finance documents for the owner (v2 part 10): receivables, payables, expenses drill-down, loans &
// advances, suspense, vendors. Paid / received / pending come from the shared payable / receivable
// aggregation (the admin figures); nothing here adds a formula.
import Advance from "@/models/Advance";
import Borrowing from "@/models/Borrowing";
import Patient from "@/models/Patient";
import Payable from "@/models/Payable";
import Receivable from "@/models/Receivable";
import Stock from "@/models/Stock";
import SuspenseEntry from "@/models/SuspenseEntry";
import Transactions from "@/models/Transactions";
import Vendor from "@/models/Vendor";
import { settlementLinesFor } from "@/lib/advanceSettlements";
import { getAccountRollup } from "@/lib/accountRollup";
import { AGEING_BUCKETS } from "@/lib/ageing";
import { PAYABLE_GROUP_PURPOSES, payableGroupForPurpose } from "@/constants/payableGroups";
import { istDayBucket, todayISTKey } from "@/lib/dates";
import { ENTITY, ENTITY_DATE_FIELD, mergeBranchFilter } from "@/lib/entities";
import { getInterCompanyDue, interCompanyLine } from "@/lib/interCompany";
import { accountsSync } from "@/lib/masterData";
import { buildPayableAggregationStages } from "@/lib/payableAggregation";
import { buildReceivableAggregationStages } from "@/lib/receivableAggregation";
import { advanceRemainingStages } from "@/lib/finance/reports/closeBookOverview";
import { formatBucket } from "@/lib/owner/format";
import { withBooks } from "@/lib/owner/matches";
import { expenseGroups, finBranch, paymentsMatch } from "@/lib/owner/metrics/finance";
import { inBooks, schema, textMatch } from "@/lib/owner/metrics/financeDept";
import { objectId } from "@/lib/owner/metrics/marketing";
import { BRANCH_PROP, LIST_PROPS, OwnerParamError, PERIOD_PROPS } from "@/lib/owner/params";
import { addDays, dateMatch, previousPeriod } from "@/lib/owner/periods";

const money = (n) => Math.round((n || 0) * 100) / 100;
const NEED = ["from", "to"];
const tx = () => Transactions.collection.name;
const notFound = (what) => new OwnerParamError(`${what} not found in these books`, 404);
const ids = (v) => (v ? String(v) : null);
const AGEING = AGEING_BUCKETS.map((b) => b.value);
const docsMatch = (entity, extra) => mergeBranchFilter(entity, extra, "branch", ENTITY_DATE_FIELD.Payable); // Payable + Receivable: createdAt

// One page of documents with the shared paid / pending stages, and totals over every match.
// net: Σ (amount − paid) of every document before the status / age filter, so a bill paid in excess
// offsets the others: the admin ledger figure (Liabilities / Assets overview).
async function docPage(Model, stages, { match, after, sort, page = 1, pageSize = 25, doneField }) {
  const only = after && Object.keys(after).length ? [{ $match: after }] : [];
  const [res] = await Model.aggregate([
    { $match: match }, ...stages,
    { $facet: {
      net: [{ $group: { _id: null, net: { $sum: "$netPending" } } }],
      rows: [...only, { $sort: { ...sort, _id: 1 } }, { $skip: (page - 1) * pageSize }, { $limit: pageSize }],
      totals: [...only, { $group: { _id: null, count: { $sum: 1 }, raised: { $sum: "$totalAmount" }, done: { $sum: { $min: [`$${doneField}`, "$totalAmount"] } }, pending: { $sum: "$pending" } } }],
      ageing: [...only, { $match: { pending: { $gt: 0.005 } } }, { $group: { _id: "$ageingBucket", count: { $sum: 1 }, totalPending: { $sum: "$pending" } } }],
    } },
  ]).allowDiskUse(true);
  const t = res?.totals?.[0];
  return { rows: res?.rows || [], total: t?.count || 0, totals: { raised: money(t?.raised), done: money(t?.done), pending: money(t?.pending), net: money(res?.net?.[0]?.net) }, ageing: res?.ageing || [] };
}
const STATUS_AFTER = {
  open: { pending: { $gt: 0.005 } }, overdue: { status: "Overdue" }, done: { pending: { $lte: 0.005 } },
};
const LIST_SORT = { pending: "pending", raised: "totalAmount", createdAt: "createdAt", dueDate: "dueDate", daysOverdue: "daysOverdue" };
const STATUS_PROP = { status: { type: "string", enum: ["open", "overdue", "done", "cancelled", "all"], description: "open (default): something pending; done: fully paid / received" } };
const DOC_PROPS = { ...BRANCH_PROP, ...STATUS_PROP, ageing: { type: "string", enum: AGEING }, q: { type: "string" }, ...LIST_PROPS, sort: { type: "string", enum: Object.keys(LIST_SORT) } };

// ── Receivables ──
const recRow = (r) => ({
  id: String(r._id), payer: r.payer?.label || "", payerKind: r.payer?.kind || "", purpose: r.purpose || "", category: r.revenueCategory || "", subType: r.revenueSubType || "",
  period: r.period?.month ? `${String(r.period.month).padStart(2, "0")}/${r.period.year}` : "", branch: r.branch || "", createdAt: r.createdAt, dueDate: r.dueDate || null,
  raised: money(r.totalAmount), received: money(Math.min(r.received ?? 0, r.totalAmount)), pending: money(r.pending), daysOverdue: r.daysOverdue ?? null, ageing: r.ageingBucket || "",
  status: r.isCancelled ? "Cancelled" : r.status || "", patientId: ids(r.relatedPatient) || (r.payer?.kind === "PATIENT" ? ids(r.payer.refId) : null),
});
async function receivableList({ status = "open", ageing, purpose, q, sort = "pending", dir = "desc", page, pageSize, branch }, ctx) {
  const b = finBranch(branch);
  const text = textMatch(q, ["payer.label", "remarks", "revenueCategory"]);
  const match = docsMatch(ctx.entity, { isCancelled: status === "cancelled", ...(b && { branch: b }), ...(purpose && { purpose }), ...(text || {}) });
  const after = { ...(STATUS_AFTER[status] || {}), ...(ageing && { ageingBucket: ageing }) };
  const r = await docPage(Receivable, buildReceivableAggregationStages(tx()), { match, after, sort: { [LIST_SORT[sort]]: dir === "asc" ? 1 : -1 }, page, pageSize, doneField: "received" });
  return { ...r, rows: r.rows.map(recRow), purposes: await Receivable.distinct("purpose", docsMatch(ctx.entity, {})) };
}
async function receivableDetail({ id }, ctx) {
  const _id = objectId(id, "id");
  const [r] = await Receivable.aggregate([{ $match: { _id } }, ...buildReceivableAggregationStages(tx())]);
  if (!r || !inBooks(ctx.entity, r)) throw notFound("Receivable");
  const patientId = r.relatedPatient || (r.payer?.kind === "PATIENT" ? r.payer.refId : null);
  const [txns, advances, borrowings, patient] = await Promise.all([
    Transactions.find({ $or: [{ receivableId: _id }, { "receivableAllocations.receivableId": _id }] }).select("date amount method furtherMode approvalStatus createdBy.name remarks receivableId receivableAllocations isReversed reversalOf collabRef.caseId").sort({ date: 1 }).lean(),
    Advance.find({ $or: [{ receivableId: _id }] }).select("direction amount date account party.label isCancelled settlements settlesPayableId settlesPayableAmount remarks").sort({ date: 1 }).lean(),
    Borrowing.find({ settlesReceivableId: _id }).select("direction amount date account party.label isCancelled").sort({ date: 1 }).lean(),
    patientId ? Patient.findById(patientId).select("personal.name personal.phone").lean() : null,
  ]);
  const history = [
    ...txns.map((t) => ({ kind: "Payment", id: String(t._id), href: `/owner/finance/transactions/${t._id}`, date: t.date, account: t.furtherMode || "", method: t.method || "", by: t.createdBy?.name || "", note: [t.approvalStatus !== "APPROVED" && t.approvalStatus, t.isReversed && "reversed", t.remarks].filter(Boolean).join(" · "),
      amount: money(String(t.receivableId) === id ? t.amount : (t.receivableAllocations || []).find((a) => String(a.receivableId) === id)?.amount) })),
    ...advances.map((a) => ({ kind: a.direction === "IN" ? "Advance recovered" : "Advance given", id: String(a._id), date: a.date, account: a.account, by: "", note: [a.isCancelled && "cancelled", a.party?.label].filter(Boolean).join(" · "), amount: money(a.amount) })),
    ...borrowings.map((x) => ({ kind: "Borrowing", id: String(x._id), date: x.date, account: x.account, by: "", note: [x.isCancelled && "cancelled", x.party?.label].filter(Boolean).join(" · "), amount: money(x.amount) })),
  ].sort((a, b) => new Date(a.date) - new Date(b.date));
  const caseId = txns.find((t) => t.collabRef?.caseId)?.collabRef.caseId;
  return {
    ...recRow(r), remarks: r.remarks || "", costAlreadyRecognised: !!r.costAlreadyRecognised, excludeFromPnl: !!r.excludeFromPnl,
    patient: patient ? { id: String(patient._id), name: patient.personal?.name || "", phone: patient.personal?.phone || "" } : null,
    collabCaseId: ids(caseId), createdBy: r.createdBy?.name || "", history,
    log: (r.log || []).map((l) => ({ action: l.action, from: l.previousValue || "", to: l.newValue || "", note: l.note || "", by: l.performedBy?.name || "", at: l.performedAt })),
    documents: (r.receipts || []).map((d) => ({ url: d.url, name: d.fileName || "Document", at: d.uploadedAt })),
  };
}

// ── Payables ──
const payRow = (r) => ({
  id: String(r._id), payee: r.payee?.label || "", payeeKind: r.payee?.kind || "", purpose: r.purpose || "", group: payableGroupForPurpose(r.purpose),
  category: r.expenseCategory || "", subType: r.expenseSubType || "", period: r.period?.month ? `${String(r.period.month).padStart(2, "0")}/${r.period.year}` : "",
  branch: r.branch || "", createdAt: r.createdAt, dueDate: r.dueDate || null, raised: money(r.totalAmount), paid: money(Math.min(r.paid ?? 0, r.totalAmount)), pending: money(r.pending),
  daysOverdue: r.daysOverdue ?? null, ageing: r.ageingBucket || "", status: r.isCancelled ? "Cancelled" : r.status || "",
  tax: r.tdsLink?.role === "TDS" ? "TDS part" : r.tdsLink?.role === "PARENT" ? `TDS ${r.tdsLink.tdsRate ?? ""}%`.replace(" %", "") : "",
});
async function payableList({ group, status = "open", ageing, category, q, sort = "dueDate", dir = "asc", page, pageSize, branch }, ctx) {
  const b = finBranch(branch);
  const purposes = PAYABLE_GROUP_PURPOSES[group];
  const text = textMatch(q, ["payee.label", "remarks", "expenseCategory", "expenseSubType"]);
  const match = docsMatch(ctx.entity, { isCancelled: status === "cancelled", ...(b && { branch: b }), ...(purposes && { purpose: { $in: purposes } }), ...(category && { expenseCategory: category }), ...(text || {}) });
  const after = { ...(STATUS_AFTER[status] || {}), ...(ageing && { ageingBucket: ageing }) };
  const r = await docPage(Payable, buildPayableAggregationStages(tx()), { match, after, sort: { [LIST_SORT[sort]]: dir === "asc" ? 1 : -1 }, page, pageSize, doneField: "paid" });
  return { ...r, rows: r.rows.map(payRow), categories: (await Payable.distinct("expenseCategory", docsMatch(ctx.entity, {}))).filter(Boolean).sort() };
}
async function payableDetail({ id }, ctx) {
  const _id = objectId(id, "id");
  const [p] = await Payable.aggregate([{ $match: { _id } }, ...buildPayableAggregationStages(tx())]);
  if (!p || !inBooks(ctx.entity, p)) throw notFound("Payable");
  const patientId = p.relatedPatient || (p.payee?.kind === "PATIENT" ? p.payee.refId : null);
  const [txns, borrowings, advances, linked, source, patient] = await Promise.all([
    Transactions.find({ payableId: _id }).select("date amount method furtherMode approvalStatus createdBy.name remarks isReversed").sort({ date: 1 }).lean(),
    Borrowing.find({ payableId: _id }).select("direction amount date account party.label isCancelled reference").sort({ date: 1 }).lean(),
    Advance.find({ $or: [{ "settlements.payableId": _id }, { settlesPayableId: _id }] }).select("amount date account party.label isCancelled settlements settlesPayableId settlesPayableAmount remarks direction").lean(),
    p.tdsLink?.linkedId ? Payable.findById(p.tdsLink.linkedId).select("payee.label totalAmount tdsLink isCancelled").lean() : null,
    p.sourceTransaction ? Transactions.findById(p.sourceTransaction).select("date amount taxDetails").lean() : null,
    patientId ? Patient.findById(patientId).select("personal.name personal.phone").lean() : null,
  ]);
  const history = [
    ...txns.map((t) => ({ kind: "Payment", id: String(t._id), href: `/owner/finance/transactions/${t._id}`, date: t.date, account: t.furtherMode || "", method: t.method || "", by: t.createdBy?.name || "", note: [t.approvalStatus !== "APPROVED" && t.approvalStatus, t.isReversed && "reversed", t.remarks].filter(Boolean).join(" · "), amount: money(t.amount), counts: t.approvalStatus === "APPROVED" })),
    ...borrowings.map((x) => ({ kind: x.direction === "OUT" ? "Loan repayment" : "Borrowed", id: String(x._id), date: x.date, account: x.account, by: "", note: [x.isCancelled && "cancelled", x.party?.label, x.reference].filter(Boolean).join(" · "), amount: money(x.amount), counts: x.direction === "OUT" && !x.isCancelled })),
    ...advances.flatMap((a) => settlementLinesFor(a).filter((l) => String(l.payableId) === id).map((l) => ({ kind: "Advance settled", id: String(a._id), date: l.settledAt, account: a.account, by: "", note: [a.isCancelled && "cancelled", a.party?.label, l.note].filter(Boolean).join(" · "), amount: money(l.amount), counts: !a.isCancelled }))),
  ].sort((a, b) => new Date(a.date) - new Date(b.date));
  const cancelled = (p.log || []).filter((l) => l.action === "Cancelled").pop();
  return {
    ...payRow(p), remarks: p.remarks || "", createdBy: p.createdBy?.name || "", costAlreadyRecognised: !!p.costAlreadyRecognised, excludeFromPnl: !!p.excludeFromPnl,
    netPending: money(p.netPending), advanceInHand: money(p.advanceInHand),
    tax: {
      tds: p.tdsLink?.role ? { role: p.tdsLink.role, rate: p.tdsLink.tdsRate ?? null, gross: money(p.tdsLink.grossAmount), linked: linked ? { id: String(linked._id), label: linked.payee?.label || "", amount: money(linked.totalAmount), cancelled: !!linked.isCancelled } : null } : null,
      gst: source?.taxDetails?.gstAmount || source?.taxDetails?.tdsApplied ? { ...source.taxDetails, transactionId: String(source._id) } : null,
    },
    patient: patient ? { id: String(patient._id), name: patient.personal?.name || "", phone: patient.personal?.phone || "" } : null,
    sourceTransactionId: ids(p.sourceTransaction),
    cancellation: p.isCancelled ? { by: cancelled?.performedBy?.name || "", at: cancelled?.performedAt || null, note: cancelled?.note || cancelled?.newValue || "" } : null,
    history,
    log: (p.log || []).map((l) => ({ action: l.action, from: l.previousValue || "", to: l.newValue || "", note: l.note || "", by: l.performedBy?.name || "", at: l.performedAt })),
    documents: (p.receipts || []).map((d) => ({ url: d.url, name: d.fileName || "Document", at: d.uploadedAt })),
  };
}

// ── Expenses: head → sub-type → payments, against the previous period ──
// Same payments as "Money spent" (the cash-flow payments).
export function expenseTreeOf(current, previous) {
  const heads = new Map();
  const add = (rows, field) => rows.forEach(({ _id, amount, count }) => {
    const h = heads.get(_id.h) || { key: _id.h, amount: 0, count: 0, previous: 0, subTypes: new Map() };
    const s = h.subTypes.get(_id.s) || { key: _id.s, amount: 0, count: 0, previous: 0 };
    h[field] += amount; s[field] += amount;
    if (field === "amount") { h.count += count; s.count += count; }
    h.subTypes.set(_id.s, s); heads.set(_id.h, h);
  });
  add(current, "amount"); add(previous, "previous");
  const tidy = (r) => ({ ...r, amount: money(r.amount), previous: money(r.previous) });
  const desc = (a, b) => b.amount - a.amount || b.previous - a.previous || String(a.key).localeCompare(String(b.key));
  return [...heads.values()].map((h) => ({ ...tidy(h), subTypes: [...h.subTypes.values()].map(tidy).sort(desc) })).sort(desc);
}
async function expenseTree(p, ctx) {
  const prev = previousPeriod(p);
  const group = (q) => Transactions.aggregate([
    { $match: paymentsMatch(q, ctx.entity) },
    { $group: { _id: { h: { $ifNull: ["$expense", "Uncategorised"] }, s: { $ifNull: ["$expenseType", "Unspecified"] } }, amount: { $sum: "$amount" }, count: { $sum: 1 } } },
  ]);
  const sixBack = new Date(`${p.to.slice(0, 7)}-01T00:00:00Z`); sixBack.setUTCMonth(sixBack.getUTCMonth() - 5); // six months up to the period's month
  const [cur, before, months, vendors] = await Promise.all([
    group(p), group({ ...p, ...prev }),
    expenseGroups({ ...p, from: sixBack.toISOString().slice(0, 10), groupBy: "month" }, ctx),
    expenseGroups({ ...p, groupBy: "vendor", limit: 100 }, ctx),
  ]);
  const heads = expenseTreeOf(cur, before);
  return {
    heads, total: money(heads.reduce((s, h) => s + h.amount, 0)), previousTotal: money(heads.reduce((s, h) => s + h.previous, 0)), previousPeriod: prev,
    trend: months.rows, vendors: vendors.rows.map((r) => r.key), accounts: accountsSync(),
  };
}

// ── Loans & advances ──
async function loansFinanceCompanies({ from, to, branch }, ctx) {
  const b = finBranch(branch);
  const due = await getInterCompanyDue({ to: new Date().toISOString(), branch: b });
  if (ctx.entity === ENTITY.LADOLCE) return { rows: [], note: "Bajaj and Fibe are Ryan Medihub accounts. Mumbai money on them is due from Ryan.", interCompany: interCompanyLine(ctx.entity, due) };
  const [period, now] = await Promise.all([getAccountRollup({ filter: "loans", from, to, branch: b, entity: ctx.entity }), getAccountRollup({ filter: "loans", branch: b, entity: ctx.entity })]);
  const nowBy = new Map(now.map((r) => [r.key, r.closing]));
  return {
    rows: period.map((r) => ({ account: r.key, opening: r.opening, drawn: r.movement, repaid: r.settled, closing: r.closing, entries: r.count, balanceNow: money(nowBy.get(r.key)) })),
    interCompany: interCompanyLine(ctx.entity, due),
  };
}
const advRow = (a) => ({
  id: String(a._id), date: a.date, party: a.party?.label || "", partyKind: a.party?.kind || "", branch: a.branch || "", account: a.account || "",
  amount: money(a.amount), settled: money(a.settledTotal), recovered: money(a.cashRecovered), remaining: money(a.remaining), reference: a.reference || "", remarks: a.remarks || "",
  settlements: settlementLinesFor(a).map((l) => ({ payableId: ids(l.payableId), amount: money(l.amount), note: l.note || "", at: l.settledAt })),
});
async function advances({ status = "open", branch, q, page = 1, pageSize = 25 }, ctx) {
  const stages = advanceRemainingStages({ branch: finBranch(branch), entity: ctx.entity });
  // "all": the same stages without the last one (remaining > 0).
  const pipeline = [...(status === "all" ? stages.slice(0, -1) : stages), ...(textMatch(q, ["party.label", "remarks", "reference"]) ? [{ $match: textMatch(q, ["party.label", "remarks", "reference"]) }] : [])];
  const [res] = await Advance.aggregate([...pipeline, { $facet: {
    rows: [{ $sort: { date: -1, _id: 1 } }, { $skip: (page - 1) * pageSize }, { $limit: pageSize }],
    totals: [{ $group: { _id: null, count: { $sum: 1 }, amount: { $sum: "$amount" }, remaining: { $sum: "$remaining" } } }],
  } }]);
  const t = res?.totals?.[0];
  return { rows: (res?.rows || []).map(advRow), total: t?.count || 0, totals: { amount: money(t?.amount), remaining: money(t?.remaining) } };
}
async function borrowings({ status = "open", branch, q, page = 1, pageSize = 25 }, ctx) {
  const b = finBranch(branch);
  const text = textMatch(q, ["payee.label", "remarks"]);
  const match = docsMatch(ctx.entity, { isCancelled: false, expenseCategory: "Borrowings", ...(b && { branch: b }), ...(text || {}) });
  const r = await docPage(Payable, buildPayableAggregationStages(tx()), { match, after: STATUS_AFTER[status], sort: { createdAt: -1 }, page, pageSize, doneField: "paid" });
  const entries = await Borrowing.find({ payableId: { $in: r.rows.map((x) => x._id) } }).select("payableId direction amount date account reference isCancelled").sort({ date: 1 }).lean();
  return { ...r, rows: r.rows.map((x) => ({ ...payRow(x), entries: entries.filter((e) => String(e.payableId) === String(x._id)).map((e) => ({ id: String(e._id), direction: e.direction, amount: money(e.amount), date: e.date, account: e.account, reference: e.reference || "", cancelled: !!e.isCancelled })) })) };
}

// ── Suspense ──
async function suspense({ status = "open", branch, q, page = 1, pageSize = 25 }, ctx) {
  const b = finBranch(branch);
  const base = withBooks(ctx.entity, { isCancelled: { $ne: true }, ...(b && { branch: b }), ...(textMatch(q, ["reference", "remarks", "account"]) || {}) }, "branch", "SuspenseEntry");
  const match = { ...base, ...(status === "open" && { isResolved: { $ne: true } }), ...(status === "resolved" && { isResolved: true }) };
  const [rows, total, sums] = await Promise.all([
    SuspenseEntry.find(match).sort({ isResolved: 1, date: -1, _id: 1 }).skip((page - 1) * pageSize).limit(pageSize).lean(),
    SuspenseEntry.countDocuments(match),
    SuspenseEntry.aggregate([{ $match: base }, { $group: { _id: { resolved: { $eq: ["$isResolved", true] }, dir: "$direction" }, amount: { $sum: "$amount" }, count: { $sum: 1 } } }]),
  ]);
  const sum = (resolved, dir) => sums.filter((s) => s._id.resolved === resolved && (!dir || s._id.dir === dir));
  const tile = (list) => ({ amount: money(list.reduce((t, s) => t + s.amount, 0)), count: list.reduce((t, s) => t + s.count, 0) });
  return {
    rows: rows.map((e) => ({ id: String(e._id), date: e.date, account: e.account, direction: e.direction === "OUT" ? "Out" : "In", amount: money(e.amount), branch: e.branch || "", reference: e.reference || "", remarks: e.remarks || "",
      resolved: !!e.isResolved, resolvedAt: e.resolvedAt || null, resolvedBy: e.resolvedBy?.name || "", resolvedTransactionId: ids(e.resolvedTransactionId), by: e.createdBy?.name || "" })),
    total, open: { in: tile(sum(false, "IN")), out: tile(sum(false, "OUT")), all: tile(sum(false)) }, resolved: tile(sum(true)),
  };
}

// ── Vendors ──
const vendorKey = { $ifNull: ["$expenseGiver.vendorId", "$vendor"] };
async function vendorFigures(p, ctx, vendorIds) {
  const only = vendorIds ? { $in: vendorIds } : { $ne: null };
  const [paid, owed] = await Promise.all([
    Transactions.aggregate([{ $match: paymentsMatch(p, ctx.entity) }, { $addFields: { _v: vendorKey } }, { $match: { _v: only } }, { $group: { _id: "$_v", paid: { $sum: "$amount" }, payments: { $sum: 1 }, last: { $max: "$date" } } }]),
    Payable.aggregate([
      { $match: docsMatch(ctx.entity, { isCancelled: false, "payee.kind": "VENDOR", "payee.refId": only }) },
      ...buildPayableAggregationStages(tx()),
      { $group: { _id: "$payee.refId", pending: { $sum: "$pending" }, raised: { $sum: "$totalAmount" }, open: { $sum: { $cond: [{ $gt: ["$pending", 0.005] }, 1, 0] } } } },
    ]),
  ]);
  return { paid: new Map(paid.map((r) => [String(r._id), r])), owed: new Map(owed.map((r) => [String(r._id), r])) };
}
const VENDOR_SORT = ["name", "paid", "pending", "last"];
async function vendors({ q, sort = "paid", dir = "desc", page = 1, pageSize = 25, ...p }, ctx) {
  const text = textMatch(q, ["name", "DealsIn", "gstNumber"]);
  const [list, f] = await Promise.all([Vendor.find(text || {}).select("name contact email DealsIn gstNumber").lean(), vendorFigures(p, ctx)]);
  const rows = list.map((v) => {
    const pd = f.paid.get(String(v._id)), ow = f.owed.get(String(v._id));
    return { id: String(v._id), name: v.name || "", dealsIn: v.DealsIn || "", gst: v.gstNumber || "", contact: v.contact ? String(v.contact) : "", paid: money(pd?.paid), payments: pd?.payments || 0, last: pd?.last || null, pending: money(ow?.pending), openPayables: ow?.open || 0 };
  });
  const k = VENDOR_SORT.includes(sort) ? sort : "paid", s = dir === "asc" ? 1 : -1;
  rows.sort((a, b) => (k === "name" ? s * a.name.localeCompare(b.name) : s * ((k === "last" ? new Date(a.last || 0) - new Date(b.last || 0) : a[k] - b[k]) || 0)) || a.name.localeCompare(b.name));
  return { rows: rows.slice((page - 1) * pageSize, page * pageSize), total: rows.length, totals: { paid: money(rows.reduce((t, r) => t + r.paid, 0)), pending: money(rows.reduce((t, r) => t + r.pending, 0)) } };
}
async function vendorDetail({ id, from, to }, ctx) {
  const _id = objectId(id, "id");
  const v = await Vendor.findById(_id).select("name contact email address gstNumber DealsIn createdBy").lean();
  if (!v) throw new OwnerParamError("Vendor not found", 404);
  const yearFrom = addDays(todayISTKey(), -364);
  const byVendor = (q) => ({ $and: [paymentsMatch(q, ctx.entity), { $or: [{ "expenseGiver.vendorId": _id }, { vendor: _id }] }] });
  const [payments, monthly, payablesRes, stock, f] = await Promise.all([
    Transactions.find(byVendor({ from, to })).select("date amount expense expenseType method furtherMode branch createdBy.name remarks payableId").sort({ date: -1 }).limit(200).lean(),
    Transactions.aggregate([{ $match: byVendor({ from: yearFrom, to: todayISTKey() }) }, { $group: { _id: { $substrBytes: [istDayBucket("$date"), 0, 7] }, amount: { $sum: "$amount" } } }]),
    Payable.aggregate([{ $match: docsMatch(ctx.entity, { "payee.kind": "VENDOR", "payee.refId": _id }) }, ...buildPayableAggregationStages(tx()), { $sort: { pending: -1, createdAt: -1 } }, { $limit: 200 }]),
    Stock.find({ vendors: _id }).select("name location quantity unit").limit(200).lean(),
    vendorFigures({ from, to }, ctx, [_id]),
  ]);
  const by = new Map(monthly.map((m) => [m._id, m.amount]));
  const months = [];
  for (let d = new Date(`${yearFrom.slice(0, 7)}-01T00:00:00Z`); d.toISOString().slice(0, 7) <= todayISTKey().slice(0, 7); d.setUTCMonth(d.getUTCMonth() + 1)) {
    const k = d.toISOString().slice(0, 7);
    months.push({ key: k, label: formatBucket(k, "month"), amount: money(by.get(k)) });
  }
  const pd = f.paid.get(id), ow = f.owed.get(id);
  return {
    id, name: v.name || "", contact: v.contact ? String(v.contact) : "", email: v.email || "", address: v.address || "", gst: v.gstNumber || "", dealsIn: v.DealsIn || "",
    paid: money(pd?.paid), paymentsCount: pd?.payments || 0, pending: money(ow?.pending), raised: money(ow?.raised),
    payments: payments.map((t) => ({ id: String(t._id), date: t.date, head: t.expense || "", subType: t.expenseType || "", amount: money(t.amount), method: t.method || "", account: t.furtherMode || "", branch: t.branch || "", by: t.createdBy?.name || "", remarks: t.remarks || "", againstPayable: !!t.payableId })),
    payables: payablesRes.map(payRow), monthly: months,
    stock: stock.map((s) => ({ id: String(s._id), name: s.name || "", location: s.location || "", quantity: s.quantity ?? null, unit: s.unit || "" })),
  };
}

const ID = { id: { type: "string", description: "Record id" } };
export const FINANCE_DOC_METRICS = [
  {
    id: "finance.receivableList", department: "finance", title: "Receivables list",
    description: "Receivables one row each (payer, purpose, category, period, branch, raised, received, pending, due date, days overdue, status) with totals and ageing. status open (default) / overdue / done / cancelled / all; ageing bucket; purpose; q.",
    params: schema({ ...DOC_PROPS, purpose: { type: "string" } }), ai: true, maxRows: 200,
    run: (p, ctx) => receivableList(p, ctx),
  },
  {
    id: "finance.receivableDetail", department: "finance", title: "One receivable",
    description: "One receivable: amount, received, pending, status, age, every receipt (payments, allocations, advances, borrowings), linked patient and collab case, history log.",
    params: schema(ID, ["id"]), ai: true,
    run: (p, ctx) => receivableDetail(p, ctx),
  },
  {
    id: "finance.payableList", department: "finance", title: "Payables list",
    description: "Payables one row each (payee, purpose, category / sub-type, period, branch, raised, paid, pending, due date, days overdue, status, TDS) with totals and ageing. group rent / employees / other; status open (default) / overdue / done / cancelled / all; ageing; category; q.",
    params: schema({ ...DOC_PROPS, group: { type: "string", enum: Object.keys(PAYABLE_GROUP_PURPOSES) }, category: { type: "string" } }), ai: true, maxRows: 200,
    run: (p, ctx) => payableList(p, ctx),
  },
  {
    id: "finance.payableDetail", department: "finance", title: "One payable",
    description: "One payable: amount, paid, pending, status, TDS / GST, payment history (payments, loan repayments, advances settled), linked patient, cost-already-recognised flag, cancellation, history log.",
    params: schema(ID, ["id"]), ai: true,
    run: (p, ctx) => payableDetail(p, ctx),
  },
  {
    id: "finance.expenseTree", department: "finance", title: "Expenses: head → sub-type",
    description: "Payments made in the period by expense head and sub-type, each with the previous period of the same length, and paid out per month for the last six months. Filters: branch, head, subType, vendor (payee name), method, account.",
    params: schema({ ...PERIOD_PROPS, ...BRANCH_PROP, head: { type: "string" }, subType: { type: "string" }, vendor: { type: "string" }, method: { type: "string" }, account: { type: "string" } }, NEED), ai: true, maxRows: 400,
    run: (p, ctx) => expenseTree(p, ctx),
  },
  {
    id: "finance.loansFinanceCompanies", department: "finance", title: "Bajaj / Fibe",
    description: "The finance-company accounts (Bajaj, Fibe): opening, drawn (money that came in through them), repaid, closing for the period, entries, and the balance now with the finance company.",
    params: schema({ ...PERIOD_PROPS, ...BRANCH_PROP }, NEED), ai: true,
    run: (p, ctx) => loansFinanceCompanies(p, ctx),
  },
  {
    id: "finance.advances", department: "finance", title: "Advances given",
    description: "Advances given (staff, vendors…): amount, settled against payables, recovered, still open, settlement lines. status open (default) / all; q.",
    params: schema({ ...BRANCH_PROP, status: { type: "string", enum: ["open", "all"] }, q: { type: "string" }, ...LIST_PROPS }), ai: true, maxRows: 200,
    run: (p, ctx) => advances(p, ctx),
  },
  {
    id: "finance.borrowings", department: "finance", title: "Borrowings",
    description: "Money we borrowed (Borrowings payables): lender, amount, repaid, pending, each borrowing / repayment entry. status open (default) / done / all.",
    params: schema({ ...BRANCH_PROP, status: { type: "string", enum: ["open", "done", "all"] }, q: { type: "string" }, ...LIST_PROPS }), ai: true, maxRows: 200,
    run: (p, ctx) => borrowings(p, ctx),
  },
  {
    id: "finance.suspense", department: "finance", title: "Suspense entries",
    description: "Money in or out of an account not yet matched to what it was for: open first, then resolved (who resolved, which entry). Totals open in / out and resolved. status open (default) / resolved / all.",
    params: schema({ ...BRANCH_PROP, status: { type: "string", enum: ["open", "resolved", "all"] }, q: { type: "string" }, ...LIST_PROPS }), ai: true, maxRows: 200,
    run: (p, ctx) => suspense(p, ctx),
  },
  {
    id: "finance.vendors", department: "finance", title: "Vendors",
    description: "Every vendor: paid in the period, payments, last payment, pending payables now.",
    params: schema({ ...PERIOD_PROPS, ...BRANCH_PROP, q: { type: "string" }, ...LIST_PROPS, sort: { type: "string", enum: VENDOR_SORT } }, NEED), ai: true, maxRows: 200,
    run: (p, ctx) => vendors(p, ctx),
  },
  {
    id: "finance.vendorDetail", department: "finance", title: "One vendor",
    description: "One vendor: contact, paid in the period, pending, payments (latest 200), payables, paid per month for 12 months, stock items they supply.",
    params: schema({ ...ID, ...PERIOD_PROPS }, ["id", ...NEED]), ai: true,
    run: (p, ctx) => vendorDetail(p, ctx),
  },
];
