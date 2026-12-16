// Shared read side of the PRP / GFC pages (api/reception/prp + api/collab/prp).
// A "session row" is either a paid service transaction or a scheduled session on a
// patient that has no matching payment yet, so the list is the union of two collections.
import Transactions from "@/models/Transactions";
// entity: exempt — branch filters are built by the callers with resolveBranchFilter({ finance: true }) / mergeBranchFilter
import Patient from "@/models/Patient";
import { unsettledMethodsSync } from "@/lib/masterData";
import { getISTStartOfDay, getISTEndOfDay } from "@/lib/dateHelpers";

export const PRP_PROCEDURES = ["PRP", "GFC", "Canacot", "Biotin", "Mesotherapy"];

// Day bounds in IST (servers run in UTC): ?date=YYYY-MM-DD or ?from=&to=.
export function prpRange(searchParams) {
  const from = searchParams.get("from");
  const to = searchParams.get("to");
  const date = searchParams.get("date");
  if (from && to) return { start: getISTStartOfDay(from), end: getISTEndOfDay(to) };
  return { start: getISTStartOfDay(date || null), end: getISTEndOfDay(date || null) };
}

export async function loadPrpSessions({ start, end, branchFilter, patientBranchFilter }) {
  const [paidTransactions, patientsWithSessions] = await Promise.all([
    Transactions.find(
      { procedure: { $in: PRP_PROCEDURES }, date: { $gte: start, $lte: end }, ...branchFilter },
      "patient patientName patientPhone branch procedure amount discount method paymentId remarks date isSettlement payableId reversalOf isReversed",
    )
      .populate("patient", "personal.name personal.phone personal.branch")
      .sort({ date: -1 })
      .lean(),
    Patient.find(
      { "afterSurgery.prp": { $elemMatch: { date: { $gte: start, $lte: end } } }, ...patientBranchFilter },
      { "personal.name": 1, "personal.phone": 1, "personal.branch": 1, "afterSurgery.prp": 1 },
    ).lean(),
  ]);

  const paidKeys = new Set(
    paidTransactions.filter((t) => t.patient?._id).map((t) => `${t.patient._id}-${t.procedure}`),
  );

  const unpaid = patientsWithSessions.flatMap((p) =>
    (p.afterSurgery?.prp || [])
      .filter((s) => { const d = new Date(s.date); return d >= start && d <= end; })
      .filter((s) => !paidKeys.has(`${p._id}-${s.type || "PRP"}`))
      .map((s) => ({
        patientId: p._id,
        patientName: p.personal?.name || "",
        patientPhone: p.personal?.phone || "",
        branch: p.personal?.branch || "",
        sessionNumber: s.prpNumber,
        sessionId: s._id,
        procedure: s.type || "PRP",
        date: s.date,
        status: "unpaid",
      })),
  );

  const paid = paidTransactions.map((t) => ({
    transactionId: t._id,
    patientId: t.patient?._id || null,
    patientName: t.patient?.personal?.name || t.patientName || "Walk-in",
    patientPhone: t.patient?.personal?.phone || t.patientPhone || "",
    branch: t.branch || "",
    procedure: t.procedure || "PRP",
    amount: t.amount || 0,
    discount: t.discount || 0,
    method: t.method || "",
    paymentId: t.paymentId || "",
    remarks: t.remarks || "",
    date: t.date,
    isSettlement: t.isSettlement === true,
    payableId: t.payableId || null,
    reversalOf: t.reversalOf || null,
    isReversed: t.isReversed === true,
    status: "paid",
  }));

  // Revenue counts settled money only (no credit methods, no settlement entries).
  const unsettled = unsettledMethodsSync();
  const settled = paid.filter((t) => !unsettled.includes(t.method) && !t.isSettlement);
  const byType = {};
  for (const proc of PRP_PROCEDURES) {
    byType[proc] = {
      paid: paid.filter((r) => r.procedure === proc).length,
      unpaid: unpaid.filter((r) => r.procedure === proc).length,
      revenue: settled.filter((r) => r.procedure === proc).reduce((s, t) => s + (t.amount || 0), 0),
    };
  }

  return {
    paid,
    unpaid,
    summary: {
      total: paid.length + unpaid.length,
      paid: paid.length,
      unpaid: unpaid.length,
      revenue: settled.reduce((s, t) => s + (t.amount || 0), 0),
      byType,
    },
  };
}

// Filter + page the merged list on the server, so the client only receives one page.
// ponytail: the union is built in memory per request; bounded by the chosen date range
// (a day is tens of rows). Move to an aggregation with $unionWith if ranges grow to years.
export function pagePrpSessions({ paid, unpaid }, searchParams) {
  const status = searchParams.get("status") || "all";
  const type = searchParams.get("type") || "all";
  const q = (searchParams.get("q") || "").trim().toLowerCase();
  const limit = Math.min(200, Math.max(1, parseInt(searchParams.get("limit") || "25", 10)));
  const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));

  const rows = [...paid, ...unpaid]
    .filter((r) => status === "all" || r.status === status)
    .filter((r) => type === "all" || (r.procedure || "PRP") === type)
    .filter((r) => !q || r.patientName?.toLowerCase().includes(q) || r.patientPhone?.includes(q))
    .sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));

  const total = rows.length;
  const pages = Math.max(1, Math.ceil(total / limit));
  const p = Math.min(page, pages);
  const pageRows = rows.slice((p - 1) * limit, p * limit);
  const unsettled = unsettledMethodsSync();
  const filteredRevenue = rows
    .filter((r) => r.status === "paid" && !unsettled.includes(r.method) && !r.isSettlement)
    .reduce((s, r) => s + (r.amount || 0), 0);

  return { rows: pageRows, total, page: p, limit, pages, filteredRevenue };
}
