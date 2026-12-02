// ===========================================================================
// scripts/audit-collab-rollback.mjs   —   READ-ONLY (DB mein kuch nahi likhta)
//
// rollback-and-close-collab.mjs ne jo kiya, use DB se padh ke Excel report:
//   1. Summary          — kitni entries hatin, kitne cases band, har account pe asar
//   2. Rollback Cases   — har case: patient, clinic, kitni entries hatin, cash asar
//   3. Deleted Entries  — rollback ne jo transactions delete kiye (DeleteLog se)
//   4. Restored         — wapas zinda hui purani entries + wapas lage settlements
//   5. Closed Cases     — [FRESH START] se band hue cases + cancel hue payable/receivable
//   6. Script Left      — "Collab Sheet Import" ki entries jo abhi bhi DB mein hain (skip hue cases)
//   7. Closed Periods   — closed periods jinka hisaab ab ledger se match nahi karta
//
// RUN (project root se):
//   node --env-file=.env scripts/audit-collab-rollback.mjs
// Output: scripts/reports/collab-rollback-audit-<time>.xlsx
// ===========================================================================

import { register } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import XLSX from "xlsx";

const HOOKS_SOURCE = `
let SRC = "";
export async function initialize(data) { SRC = data.src; }
const STUB = "data:text/javascript," + encodeURIComponent(\`
const pending = (globalThis.__afterTasks ||= []);
export function after(task) {
  const p = typeof task === "function" ? Promise.resolve().then(task) : Promise.resolve(task);
  pending.push(p.catch(() => {}));
}
export const NextResponse = { json: (body, init) => ({ body, init }) };
\`);
const RETRY = new Set(["ERR_MODULE_NOT_FOUND", "ERR_UNSUPPORTED_DIR_IMPORT"]);
async function withExt(spec, ctx, next) {
  let last;
  for (const c of [spec, spec + ".js", spec + ".mjs", spec + "/index.js"]) {
    try { return await next(c, ctx); } catch (e) { last = e; if (!RETRY.has(e && e.code)) throw e; }
  }
  throw last;
}
export async function resolve(spec, ctx, next) {
  if (spec === "next/server") return { url: STUB, shortCircuit: true };
  if (spec.startsWith("@/")) return withExt(new URL(spec.slice(2), SRC).href, ctx, next);
  if ((spec.startsWith("./") || spec.startsWith("../")) && ctx.parentURL && ctx.parentURL.startsWith(SRC)) {
    return withExt(spec, ctx, next);
  }
  return next(spec, ctx);
}
`;
register("data:text/javascript," + encodeURIComponent(HOOKS_SOURCE), import.meta.url, {
  data: { src: new URL("../src/", import.meta.url).href },
});

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");

const ROLLBACK = "Collab Rollback";
const SCRIPT = "Collab Sheet Import";
const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const sid = (x) => (x ? String(x) : "");
const d = (x) => (x ? new Date(x).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" }) : "");

async function main() {
  if (!process.env.MONGODB_URI) {
    console.error("MONGODB_URI set nahi. Aise chalao: node --env-file=.env scripts/audit-collab-rollback.mjs");
    process.exit(1);
  }
  const [db, PatientM, CaseM, SetM, TxM, PayM, RecM, DelM, PerM, routing] = await Promise.all([
    import("@/lib/db"),
    import("@/models/Patient"),
    import("@/models/CollabCase"),
    import("@/models/CollabSettlement"),
    import("@/models/Transactions"),
    import("@/models/Payable"),
    import("@/models/Receivable"),
    import("@/models/DeleteLog"),
    import("@/models/AccountPeriod"),
    import("@/constants/bankRouting"),
  ]);
  const Patient = PatientM.default;
  const CollabCase = CaseM.default;
  const CollabSettlement = SetM.default;
  const Transactions = TxM.default;
  const Payable = PayM.default;
  const Receivable = RecM.default;
  const DeleteLog = DelM.default;
  const AccountPeriod = PerM.default;
  const NON_CASH = routing.NON_CASH_METHODS || [];

  const conn = await db.default();
  console.log(`\nREAD-ONLY audit · Database: ${conn.connection.db.databaseName}`);

  const cashOf = (t) => {
    if (!t.furtherMode || NON_CASH.includes(t.method)) return null;
    if (["PENDING", "REJECTED"].includes(t.approvalStatus)) return null;
    return { account: t.furtherMode, signed: t.costType === "Revenue" ? t.amount : -t.amount };
  };

  // ---------- Data ----------
  const [txLogs, setLogs, payLogs, recLogs] = await Promise.all([
    DeleteLog.find({ entityType: "Transaction", "deletedBy.name": ROLLBACK }).lean(),
    DeleteLog.find({ entityType: "CollabSettlement", "deletedBy.name": ROLLBACK }).lean(),
    DeleteLog.find({ entityType: "Payable", "deletedBy.name": ROLLBACK }).lean(),
    DeleteLog.find({ entityType: "Receivable", "deletedBy.name": ROLLBACK }).lean(),
  ]);
  const restoredOriginals = await Transactions.find({ "editors.name": ROLLBACK }).select("amount costType method furtherMode date patient collabRef isReversed paymentId").lean();
  const restoredSettlementTx = await Transactions.find({ remarks: /\[ROLLBACK\] wapas/ }).lean();
  const rolledCases = await CollabCase.find({ "log.note": /^\[ROLLBACK\]/ }).lean();
  const closedCases = await CollabCase.find({ "log.note": /^\[FRESH START\]/ }).lean();
  const cancelledPay = await Payable.find({ "log.note": /^\[FRESH START\]/ }).lean();
  const cancelledRec = await Receivable.find({ "log.note": /^\[FRESH START\]/ }).lean();
  const scriptLeft = await Transactions.find({ "createdBy.name": SCRIPT }).lean();
  const scriptSetLeft = await CollabSettlement.find({ "createdBy.name": SCRIPT }).lean();

  const patientIds = new Set([...rolledCases, ...closedCases].map((c) => sid(c.patient)));
  for (const t of scriptLeft) if (t.patient) patientIds.add(sid(t.patient));
  const patients = await Patient.find({ _id: { $in: [...patientIds] } }).select("personal.name personal.phone").lean();
  const pMap = new Map(patients.map((p) => [sid(p._id), p.personal || {}]));
  const caseMap = new Map([...rolledCases, ...closedCases].map((c) => [sid(c._id), c]));

  // ---------- Cash asar ----------
  const cashTotal = {};
  const addCash = (acc, v) => (cashTotal[acc] = round2((cashTotal[acc] || 0) + v));
  const perCaseCash = new Map();
  const deletedRows = [];
  for (const lg of txLogs) {
    const caseId = lg.entityId;
    for (const t of lg.entityDetails?.transactions || []) {
      const e = cashOf({ ...t, approvalStatus: "APPROVED" });
      if (e) {
        addCash(e.account, -e.signed);
        const m = perCaseCash.get(caseId) || {};
        m[e.account] = round2((m[e.account] || 0) - e.signed);
        perCaseCash.set(caseId, m);
      }
      const c = caseMap.get(caseId);
      const p = c ? pMap.get(sid(c.patient)) || {} : {};
      deletedRows.push([caseId.slice(-6), p.name || "", p.phone || "", c?.clinic || "", t.costType, t.method, t.furtherMode || "", t.amount, t.discount || 0, d(t.date), t.paymentId || "", t.reversalOf ? `reversal of ${t.reversalOf.slice(-6)}` : "", d(lg.createdAt)]);
    }
  }
  for (const t of restoredSettlementTx) {
    const e = cashOf(t);
    if (!e) continue;
    addCash(e.account, e.signed);
    const caseId = sid(t.collabRef?.caseId);
    const m = perCaseCash.get(caseId) || {};
    m[e.account] = round2((m[e.account] || 0) + e.signed);
    perCaseCash.set(caseId, m);
  }

  // ---------- Closed periods check ----------
  const periodRows = [];
  const accounts = [...new Set([...Object.keys(cashTotal), ...scriptLeft.map((t) => t.furtherMode).filter(Boolean)])];
  if (accounts.length) {
    const periods = await AccountPeriod.find({ account: { $in: accounts }, isClosed: true, periodEnd: { $gte: new Date("2026-09-30T18:30:00Z") } }).lean();
    for (const p of periods) {
      if (new Date(p.periodStart).getTime() === new Date(p.periodEnd).getTime()) continue; // opening seed
      const [agg] = await Transactions.aggregate([
        {
          $match: {
            furtherMode: p.account,
            date: { $gte: new Date(p.periodStart), $lte: new Date(p.periodEnd) },
            approvalStatus: { $nin: ["PENDING", "REJECTED"] },
            method: { $nin: NON_CASH },
          },
        },
        { $group: { _id: null, net: { $sum: { $cond: [{ $eq: ["$costType", "Revenue"] }, "$amount", { $multiply: ["$amount", -1] }] } } } },
      ]);
      const stored = round2((p.totalIn || 0) - (p.totalOut || 0));
      const now = round2(agg?.net || 0);
      periodRows.push([p.account, p.branch || "", d(p.periodStart), d(p.periodEnd), d(p.closedAt), p.closingBalance, stored, now, round2(now - stored), Math.abs(now - stored) > 1 ? "FARAK — reopen karke dobara close karo" : "OK"]);
    }
  }

  // ---------- Sheets ----------
  const cashRows = Object.entries(cashTotal).filter(([, v]) => Math.abs(v) > 0.005).map(([a, v]) => [a, v]);
  const summary = [
    ["Collab rollback audit (read-only)", ""],
    ["Report bana", new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })],
    ["", ""],
    ["ROLLBACK (Part 1)", ""],
    ["Cases jin pe rollback hua", rolledCases.length],
    ["Script ki entries delete hui", deletedRows.length],
    ["Purani entries wapas zinda (isReversed false)", restoredOriginals.filter((t) => !t.isReversed).length],
    ["Script ke settlements delete hue", setLogs.length],
    ["Purane settlements wapas lage (entries)", restoredSettlementTx.length],
    ["Script ke payables delete", payLogs.length],
    ["Script ke receivables delete", recLogs.length],
    ["Script ki entries jo ABHI BHI DB mein hain (skip hue cases)", scriptLeft.length],
    ["Script ke settlements jo ABHI BHI DB mein hain", scriptSetLeft.length],
    ["", ""],
    ["CLOSE (Part 2)", ""],
    ["Cases band (SETTLED) — [FRESH START]", closedCases.length],
    ["Payables cancel", cancelledPay.length],
    ["Receivables cancel", cancelledRec.length],
    ["", ""],
    ["CASH BOOK pe rollback ka asar (account → kitna badla)", ""],
    ...(cashRows.length ? cashRows : [["(koi nahi)", ""]]),
    ["Part 2 (cases band) ka cash book pe asar", 0],
    ["", ""],
    ["Closed periods mein farak", periodRows.filter((r) => r[9] !== "OK").length],
  ];

  const caseRows = rolledCases.map((c) => {
    const p = pMap.get(sid(c.patient)) || {};
    const rb = [...(c.log || [])].reverse().find((l) => /^\[ROLLBACK\]/.test(l.note || ""));
    const cash = perCaseCash.get(sid(c._id)) || {};
    const deleted = txLogs.filter((lg) => lg.entityId === sid(c._id)).reduce((s, lg) => s + (lg.entityDetails?.transactions || []).length, 0);
    return [sid(c._id).slice(-6), p.name || "", p.phone || "", c.clinic, c.status, c.packageAmount, c.clinicShare, deleted, Object.entries(cash).filter(([, v]) => Math.abs(v) > 0.005).map(([a, v]) => `${a} ${v > 0 ? "+" : ""}${v}`).join(", "), rb?.note || "", d(rb?.performedAt)];
  });

  const restoredRows = [
    ...restoredOriginals.filter((t) => !t.isReversed).map((t) => ["Purani entry wapas zinda", sid(t.collabRef?.caseId).slice(-6), t.costType, t.method, t.furtherMode || "", t.amount, d(t.date), t.paymentId || ""]),
    ...restoredSettlementTx.map((t) => ["Purana settlement wapas", sid(t.collabRef?.caseId).slice(-6), t.costType, t.method, t.furtherMode || "", t.amount, d(t.date), t.paymentId || ""]),
  ];

  const closedRows = closedCases.map((c) => {
    const p = pMap.get(sid(c.patient)) || {};
    const fs1 = [...(c.log || [])].reverse().find((l) => /^\[FRESH START\]/.test(l.note || ""));
    const pay = cancelledPay.find((x) => sid(x._id) === sid(c.clinicSharePayable));
    const rec = cancelledRec.find((x) => sid(x._id) === sid(c.clinicShareReceivable));
    const payNote = pay ? (pay.log || []).find((l) => /^\[FRESH START\]/.test(l.note || ""))?.note || "" : "";
    const recNote = rec ? (rec.log || []).find((l) => /^\[FRESH START\]/.test(l.note || ""))?.note || "" : "";
    return [sid(c._id).slice(-6), p.name || "", p.phone || "", c.clinic, d(c.createdAt), c.packageAmount, c.clinicShare, fs1?.previousValue || "", c.status, payNote, recNote, d(fs1?.performedAt)];
  });

  const leftRows = scriptLeft.map((t) => {
    const p = pMap.get(sid(t.patient)) || {};
    return [sid(t.collabRef?.caseId).slice(-6), p.name || "", t.costType, t.method, t.furtherMode || "", t.amount, d(t.date), t.paymentId || "", t.reversalOf ? "reversal" : ""];
  });

  const wb = XLSX.utils.book_new();
  const add = (name, header, rows, widths) => {
    const ws = XLSX.utils.aoa_to_sheet(header ? [header, ...rows] : rows);
    ws["!cols"] = widths.map((w) => ({ wch: w }));
    XLSX.utils.book_append_sheet(wb, ws, name);
  };
  add("Summary", null, summary, [55, 22]);
  add("Rollback Cases", ["Case", "Patient", "Phone", "Clinic", "Status ab", "Package", "Clinic Share", "Entries delete", "Cash asar", "Rollback note", "Kab"], caseRows, [8, 22, 13, 12, 10, 10, 10, 8, 40, 60, 11]);
  add("Deleted Entries", ["Case", "Patient", "Phone", "Clinic", "Type", "Method", "Account", "Amount", "Discount", "Date", "Payment ID", "Reversal", "Delete kab"], deletedRows, [8, 22, 13, 12, 10, 14, 16, 11, 9, 11, 22, 18, 11]);
  add("Restored", ["Kya", "Case", "Type", "Method", "Account", "Amount", "Date", "Payment ID"], restoredRows, [26, 8, 10, 14, 16, 11, 11, 22]);
  add("Closed Cases", ["Case", "Patient", "Phone", "Clinic", "Bana", "Package", "Clinic Share", "Pehle status", "Ab status", "Payable cancel", "Receivable cancel", "Kab"], closedRows, [8, 22, 13, 12, 11, 10, 10, 11, 10, 50, 50, 11]);
  add("Script Left", ["Case", "Patient", "Type", "Method", "Account", "Amount", "Date", "Payment ID", "Reversal"], leftRows, [8, 22, 10, 14, 16, 11, 11, 22, 9]);
  add("Closed Periods", ["Account", "Branch", "Start", "End", "Close kab", "Closing balance (saved)", "Net saved (In−Out)", "Net ab ledger mein", "Farak", "Status"], periodRows, [18, 10, 11, 11, 11, 18, 16, 16, 10, 34]);

  const dir = path.join(ROOT_DIR, "scripts", "reports");
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `collab-rollback-audit-${Date.now()}.xlsx`);
  XLSX.writeFile(wb, file);

  console.log(`\nRollback cases: ${rolledCases.length} · entries delete: ${deletedRows.length} · purani wapas: ${restoredRows.length} · cases band: ${closedCases.length}`);
  console.log(`Script ki entries abhi bhi DB mein: ${scriptLeft.length}`);
  console.log("Cash book pe rollback ka asar:");
  if (!cashRows.length) console.log("  (koi nahi)");
  for (const [a, v] of cashRows) console.log(`  ${a.padEnd(22)} ${v > 0 ? "+" : ""}₹${v.toLocaleString("en-IN")}`);
  const bad = periodRows.filter((r) => r[9] !== "OK");
  if (bad.length) console.log(`⚠  ${bad.length} closed period ka hisaab ab ledger se match nahi karta — "Closed Periods" sheet dekho`);
  console.log(`\nReport: ${path.relative(ROOT_DIR, file)}\n`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await Promise.allSettled(globalThis.__afterTasks || []);
    try {
      const mongoose = (await import("mongoose")).default;
      await mongoose.disconnect();
    } catch {
      // ignore
    }
  });
