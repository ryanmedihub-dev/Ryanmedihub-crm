// ===========================================================================
// scripts/rollback-and-close-collab.mjs   —   SINGLE FILE
//
// Do kaam:
//
// PART 1 — ROLLBACK: settle-collab-sheet.mjs ("Collab Sheet Import") ne jo
//   kuch kiya tha, use hatao, taaki CASH BOOK 30 Nov se pehle jaisa ho jaye:
//   • script ke banaye saare transactions delete (collections, crystallisation
//     offsets, settlements, 31-Oct wale pre-Nov settlements, reversals) —
//     har case ke liye DeleteLog ke saath
//   • script ne jo purani entries REVERSE ki thi, woh wapas zinda (isReversed=false)
//   • patient ka amountReceived / discount / pending wapas
//   • script ke CollabSettlements delete; script ne jo purane settlements
//     delete kiye the, woh DeleteLog se wapas (account pata ho tab)
//   • script ke banaye payables/receivables delete; jo cancel / resize kiye
//     the, woh wapas
//   • case ka package / share / clinic / status case log se wapas; script ke
//     banaye cases CANCELLED
//   Patients (naye bane ya update hue) aur unki details NAHI chhedi jaati —
//   un mein paisa nahi hai.
//
// PART 2 — CLOSE: November se pehle bane saare collab cases → status SETTLED,
//   open payable / receivable CANCEL. Koi transaction nahi banta → cash book
//   pe ZERO asar.
//
// SAFETY
//   • Default DRY RUN — kuch nahi likhta, poori list + har account pe asar dikhata hai.
//   • --commit ke saath --confirm=ROLLBACK_AND_CLOSE zaroori.
//   • DB name check (default "test").
//   • Script ke baad kisi ne (UI se) us case pe nayi entry daali ho → woh case
//     SKIP (REVIEW), taaki aapki asli entry na bigde.
//   • Har case ek DB transaction mein — ya poora, ya kuch nahi.
//
// RUN (project root se, ek hi line — PowerShell)
//   node --env-file=.env scripts/rollback-and-close-collab.mjs
//   node --env-file=.env scripts/rollback-and-close-collab.mjs --commit --confirm=ROLLBACK_AND_CLOSE
//
// FLAGS
//   --deleted-settlement-account="<Account>"  Script ne jo purane settlements delete
//                                             kiye the aur jinka account pata nahi,
//                                             unhe is account se wapas lagao
//                                             (na do toh woh list mein REVIEW)
//   --only=rollback | --only=close            Sirf ek part
//   --close-before=01-11-2026                 Is date se pehle bane cases band
//   --expect-db=test
//   --verbose
// ===========================================================================

import { register } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// ---- "@/..." imports ke loader hooks (settle-collab-sheet.mjs jaisa) ----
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

// ================================ CLI =====================================
const args = process.argv.slice(2);
const flag = (n) => args.includes(`--${n}`);
const opt = (n, f = "") => {
  const hit = [...args].reverse().find((a) => a.startsWith(`--${n}=`));
  return hit ? hit.slice(n.length + 3) : f;
};
const COMMIT = flag("commit");
const CONFIRM = "ROLLBACK_AND_CLOSE";
const VERBOSE = flag("verbose");
const ONLY = opt("only");
const EXPECT_DB = opt("expect-db", "test");
const DELETED_SETTLEMENT_ACCOUNT = opt("deleted-settlement-account", "");

const SCRIPT_ACTOR = "Collab Sheet Import"; // settle-collab-sheet.mjs ka createdBy.name
const ACTOR = { name: "Collab Rollback", email: "admin@ryanclinic.com", branch: "All" };
const PERFORMED_BY = { name: ACTOR.name, email: ACTOR.email };
const TAG = "[ROLLBACK]";
// Script 30 Nov 2026 ko chala — iske baad kisi aur ki entry → case skip
const SCRIPT_RUN_START = new Date(Date.UTC(2026, 10, 30) - 330 * 60 * 1000);

const closeBefore = (() => {
  const m = opt("close-before", "01-11-2026").match(/^(\d{1,2})-(\d{1,2})-(\d{4})$/);
  if (!m) {
    console.error("--close-before DD-MM-YYYY format mein do");
    process.exit(1);
  }
  return new Date(Date.UTC(Number(m[3]), Number(m[2]) - 1, Number(m[1])) - 330 * 60 * 1000);
})();

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const rupee = (n) => `₹${Number(n || 0).toLocaleString("en-IN")}`;
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" }) : "—");
const csvCell = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
const sid = (x) => (x ? String(x) : "");
const short = (x) => `#${sid(x).slice(-6)}`;

// ================================ APP =====================================
let M;
async function loadApp() {
  const [db, Patient, CollabCase, CollabSettlement, Transactions, Payable, Receivable, DeleteLog, AccountPeriod, routing, cache] = await Promise.all([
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
    import("@/lib/cache"),
  ]);
  return {
    dbConnect: db.default,
    Patient: Patient.default,
    CollabCase: CollabCase.default,
    CollabSettlement: CollabSettlement.default,
    Transactions: Transactions.default,
    Payable: Payable.default,
    Receivable: Receivable.default,
    DeleteLog: DeleteLog.default,
    AccountPeriod: AccountPeriod.default,
    NON_CASH: routing.NON_CASH_METHODS || [],
    cacheInvalidate: cache.cacheInvalidate,
  };
}

// Cash book pe asar: account + method cash-type + approved
function cashEffect(t) {
  if (!t.furtherMode) return null;
  if (M.NON_CASH.includes(t.method)) return null;
  if (["PENDING", "REJECTED"].includes(t.approvalStatus)) return null;
  return { account: t.furtherMode, signed: t.costType === "Revenue" ? t.amount : -t.amount };
}

// ============================ PART 1: ROLLBACK ============================

async function inventory() {
  const { Transactions, CollabSettlement, Payable, Receivable, CollabCase, DeleteLog } = M;
  const [txs, settlements, payables, receivables, delLogs] = await Promise.all([
    Transactions.find({ "createdBy.name": SCRIPT_ACTOR }).lean(),
    CollabSettlement.find({ "createdBy.name": SCRIPT_ACTOR }).lean(),
    Payable.find({ $or: [{ "createdBy.name": SCRIPT_ACTOR }, { "log.performedBy.name": SCRIPT_ACTOR }] }).lean(),
    Receivable.find({ $or: [{ "createdBy.name": SCRIPT_ACTOR }, { "log.performedBy.name": SCRIPT_ACTOR }] }).lean(),
    DeleteLog.find({ entityType: "CollabSettlement", "deletedBy.name": SCRIPT_ACTOR }).lean(),
  ]);
  const cases = await CollabCase.find({ $or: [{ "createdBy.name": SCRIPT_ACTOR }, { "log.performedBy.name": SCRIPT_ACTOR }] }).lean();

  const caseIds = new Set(cases.map((c) => sid(c._id)));
  for (const t of txs) if (t.collabRef?.caseId) caseIds.add(sid(t.collabRef.caseId));
  for (const s of settlements) for (const c of s.coveredCases || []) caseIds.add(sid(c.case));
  for (const d of delLogs) for (const c of d.entityDetails?.coveredCases || []) caseIds.add(sid(c.case));

  const orphanTx = txs.filter((t) => !t.collabRef?.caseId);
  return { txs, settlements, payables, receivables, delLogs, caseIds: [...caseIds], orphanTx };
}

async function planCase(caseId, inv) {
  const { CollabCase, Transactions, CollabSettlement } = M;
  const r = { caseId, name: "", phone: "", clinic: "", status: "NO_CHANGE", actions: [], review: [], notes: [], errors: [], cashByAccount: {} };
  const kc = await CollabCase.findById(caseId).lean();
  if (!kc) {
    r.review.push("Case DB mein nahi mila");
    r.status = "REVIEW";
    return { r, plan: null };
  }
  const patient = await M.Patient.findById(kc.patient).select("personal.name personal.phone").lean();
  r.name = patient?.personal?.name || "?";
  r.phone = patient?.personal?.phone || "";
  r.clinic = kc.clinic;

  const scriptTx = inv.txs.filter((t) => sid(t.collabRef?.caseId) === caseId);
  const scriptTxIds = new Set(scriptTx.map((t) => sid(t._id)));
  const scriptSettlements = inv.settlements.filter((s) => (s.coveredCases || []).some((c) => sid(c.case) === caseId));
  const delLogs = inv.delLogs.filter((d) => (d.entityDetails?.coveredCases || []).some((c) => sid(c.case) === caseId));
  const isScriptCase = kc.createdBy?.name === SCRIPT_ACTOR;
  // Ek patient ke kai cases (duplicate) → payable/receivable sirf ek case ke saath process
  inv.claimed = inv.claimed || new Set();
  const scriptPayables = inv.payables.filter((p) => sid(p.relatedPatient) === sid(kc.patient) && !inv.claimed.has(sid(p._id)));
  const scriptReceivables = inv.receivables.filter((p) => sid(p.relatedPatient) === sid(kc.patient) && !inv.claimed.has(sid(p._id)));

  // Safety: script ke baad kisi aur ki entry is case pe?
  const foreign = await Transactions.find({
    "collabRef.caseId": kc._id,
    "createdBy.name": { $ne: SCRIPT_ACTOR },
    $or: [{ createdAt: { $gte: SCRIPT_RUN_START } }, { "createdBy.date": { $gte: SCRIPT_RUN_START } }],
  })
    .select("amount date createdBy")
    .lean();
  const foreignSettlements = await CollabSettlement.find({
    "coveredCases.case": kc._id,
    "createdBy.name": { $ne: SCRIPT_ACTOR },
    $or: [{ createdAt: { $gte: SCRIPT_RUN_START } }, { "createdBy.date": { $gte: SCRIPT_RUN_START } }],
  })
    .select("amount direction createdBy")
    .lean();
  if (foreign.length || foreignSettlements.length) {
    r.review.push(
      `Script ke baad is case pe ${foreign.length} entry / ${foreignSettlements.length} settlement kisi aur ne daale (${[...foreign, ...foreignSettlements]
        .map((x) => `${x.createdBy?.name || "?"} ${rupee(x.amount)}`)
        .join(", ")}) — case SKIP, haath se dekho`,
    );
    r.status = "REVIEW";
    return { r, plan: null };
  }
  const multi = scriptSettlements.filter((s) => (s.coveredCases || []).length > 1);
  if (multi.length) {
    r.review.push("Script ka settlement kai cases cover karta hai — skip");
    r.status = "REVIEW";
    return { r, plan: null };
  }

  // Reversals → originals jo wapas zinda honge
  const reversals = scriptTx.filter((t) => t.reversalOf);
  const originalIds = [...new Set(reversals.map((t) => sid(t.reversalOf)))];
  const originals = originalIds.length ? await Transactions.find({ _id: { $in: originalIds } }).lean() : [];
  for (const o of originals) {
    if ((o.advanceSettlementIds || []).length) r.review.push(`Original entry ${short(o._id)} ka advance settlement tha — reverse hone pe advance unlink hua tha, haath se check karo`);
  }

  // Delete hue settlements wapas — account?
  const restore = [];
  for (const d of delLogs) {
    const det = d.entityDetails || {};
    const carry = scriptTx.find((t) => t.paymentId === `CARRY-${d.entityId}` || (t.collabRef?.settlementId && inv.settlements.some((s) => sid(s._id) === sid(t.collabRef.settlementId) && s.reference === `CARRY-${d.entityId}`)));
    const account = carry?.furtherMode || DELETED_SETTLEMENT_ACCOUNT || "";
    if (!account) {
      r.review.push(
        `Script ne purana ${det.direction} settlement ${rupee(det.amount)} (${fmtDate(det.date)}, mode ${det.mode || "?"}) delete kiya tha — account pata nahi. --deleted-settlement-account="<Account>" do, warna ye wapas nahi lagega`,
      );
      continue;
    }
    restore.push({ log: d, det, account });
  }

  // Cash book asar
  const add = (acc, v) => (r.cashByAccount[acc] = round2((r.cashByAccount[acc] || 0) + v));
  for (const t of scriptTx) {
    const e = cashEffect(t);
    if (e) add(e.account, -e.signed); // delete → ulta
  }
  for (const x of restore) {
    for (const t of x.det.deletedTransactions || []) {
      if (M.NON_CASH.includes(x.det.mode)) continue;
      add(x.account, t.costType === "Revenue" ? t.amount : -t.amount);
    }
  }

  // Case revert (log se, ulte kram mein)
  const scriptLogs = (kc.log || []).filter((l) => l.performedBy?.name === SCRIPT_ACTOR);
  const revert = {};
  for (const l of [...scriptLogs].sort((a, b) => new Date(b.performedAt) - new Date(a.performedAt))) {
    if (l.action === "Package Revised") revert.packageAmount = Number(l.previousValue);
    if (l.action === "Share Revised") revert.clinicShare = Number(l.previousValue);
    if (l.action === "Cancelled" && l.previousValue) revert.status = l.previousValue;
    if (l.action === "Note Added" && l.newValue === "SETTLED" && l.previousValue) revert.status = l.previousValue;
    const m = (l.note || "").match(/clinic (\S+) → (\S+)/);
    if (l.action === "Note Added" && m) revert.clinic = m[1];
  }
  const lastOwnCryst = [...(kc.log || [])]
    .filter((l) => l.action === "Clinic Share Crystallised" && l.performedBy?.name !== SCRIPT_ACTOR)
    .sort((a, b) => new Date(b.performedAt) - new Date(a.performedAt))[0];

  // Payables / receivables
  const delPayables = scriptPayables.filter((p) => p.createdBy?.name === SCRIPT_ACTOR);
  const fixPayables = scriptPayables.filter((p) => p.createdBy?.name !== SCRIPT_ACTOR);
  const delReceivables = scriptReceivables.filter((p) => p.createdBy?.name === SCRIPT_ACTOR);
  const fixReceivables = scriptReceivables.filter((p) => p.createdBy?.name !== SCRIPT_ACTOR);

  // Actions
  if (isScriptCase) r.actions.push(`Case script ne banaya tha → CANCELLED`);
  if (scriptTx.length) r.actions.push(`${scriptTx.length} script entry delete (${reversals.length} reversal)`);
  if (originals.length) r.actions.push(`${originals.length} purani entry wapas zinda`);
  if (scriptSettlements.length) r.actions.push(`${scriptSettlements.length} script settlement delete (${scriptSettlements.map((s) => `${s.direction} ${rupee(s.amount)} ${fmtDate(s.date)}`).join(", ")})`);
  for (const x of restore) r.actions.push(`Purana ${x.det.direction} settlement ${rupee(x.det.amount)} (${fmtDate(x.det.date)}) wapas — ${x.account}`);
  if (delPayables.length || delReceivables.length) r.actions.push(`Script ke ${delPayables.length} payable / ${delReceivables.length} receivable delete`);
  if (fixPayables.length || fixReceivables.length) r.actions.push(`${fixPayables.length} payable / ${fixReceivables.length} receivable purani state mein`);
  const rv = [];
  if (revert.packageAmount !== undefined) rv.push(`package → ${rupee(revert.packageAmount)}`);
  if (revert.clinicShare !== undefined) rv.push(`share → ${rupee(revert.clinicShare)}`);
  if (revert.clinic !== undefined) rv.push(`clinic → ${revert.clinic}`);
  if (revert.status !== undefined && !isScriptCase) rv.push(`status → ${revert.status}`);
  if (rv.length) r.actions.push(`Case wapas: ${rv.join(", ")}`);
  const cashLine = Object.entries(r.cashByAccount).filter(([, v]) => Math.abs(v) > 0.005);
  if (cashLine.length) r.notes.push(`Cash book pe rollback ka asar: ${cashLine.map(([a, v]) => `${a} ${v > 0 ? "+" : ""}${rupee(v)}`).join(", ")}`);

  r.status = r.actions.length ? (r.review.length ? "PARTIAL" : "WOULD_APPLY") : r.review.length ? "REVIEW" : "NO_CHANGE";
  for (const p of [...scriptPayables, ...scriptReceivables]) inv.claimed.add(sid(p._id));
  return {
    r,
    plan: { kc, scriptTx, scriptTxIds, scriptSettlements, originals, restore, delPayables, fixPayables, delReceivables, fixReceivables, revert, lastOwnCryst, isScriptCase },
  };
}

async function applyCase(plan, r) {
  const { CollabCase, Transactions, CollabSettlement, Payable, Receivable, DeleteLog, Patient } = M;
  const mongoose = (await import("mongoose")).default;
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const { kc } = plan;
      const caseId = kc._id;

      // 1. Script ke settlements (docs) — unke transactions script entries mein hi hain
      for (const s of plan.scriptSettlements) {
        await DeleteLog.create(
          [
            {
              entityType: "CollabSettlement",
              entityId: sid(s._id),
              entityName: `${s.clinic} — ${s.direction}`,
              entityDetails: { clinic: s.clinic, direction: s.direction, amount: s.amount, date: s.date, mode: s.mode, reference: s.reference, remarks: `${TAG} collab sheet script ka settlement hataya`, coveredCases: (s.coveredCases || []).map((c) => ({ case: sid(c.case), amount: c.amount })) },
              deletedBy: ACTOR,
              branch: s.clinic,
            },
          ],
          { session },
        );
        await CollabSettlement.deleteOne({ _id: s._id }, { session });
      }

      // 2. Patient wapas (entry delete se pehle hisaab)
      const patientDelta = new Map(); // patientId → { received, pullIds }
      const originalsById = new Map(plan.originals.map((o) => [sid(o._id), o]));
      for (const t of plan.scriptTx) {
        if (t.costType !== "Revenue") continue;
        let pid = null;
        let delta = 0;
        if (t.reversalOf) {
          const o = originalsById.get(sid(t.reversalOf));
          if (o?.patient && o.costType === "Revenue") {
            pid = sid(o.patient);
            delta = Math.abs(t.amount); // reverse ne ghataya tha → wapas jodo
          } else if (t.patient) pid = sid(t.patient);
        } else if (t.patient && !t.collabRef?.crystallisation && !t.collabRef?.settlementId && !t.receivableId) {
          pid = sid(t.patient);
          delta = -t.amount; // collection ne joda tha → ghatao
        } else if (t.patient) pid = sid(t.patient);
        if (!pid) continue;
        const cur = patientDelta.get(pid) || { received: 0, pullIds: [] };
        cur.received = round2(cur.received + delta);
        cur.pullIds.push(t._id);
        patientDelta.set(pid, cur);
      }

      // 3. Script entries delete (DeleteLog ek case ka)
      if (plan.scriptTx.length) {
        await DeleteLog.create(
          [
            {
              entityType: "Transaction",
              entityId: sid(caseId),
              entityName: `Collab case ${short(caseId)} — collab sheet script ki ${plan.scriptTx.length} entries`,
              entityDetails: {
                reason: `${TAG} collab sheet script (30 Nov) ka asar hataya`,
                transactions: plan.scriptTx.map((t) => ({ id: sid(t._id), costType: t.costType, method: t.method, furtherMode: t.furtherMode, amount: t.amount, discount: t.discount, date: t.date, paymentId: t.paymentId, reversalOf: sid(t.reversalOf) })),
              },
              deletedBy: ACTOR,
              branch: kc.clinic,
            },
          ],
          { session },
        );
        await Transactions.deleteMany({ _id: { $in: plan.scriptTx.map((t) => t._id) } }, { session });
      }

      // 4. Originals wapas zinda (agar ab koi aur reversal unhe poora reverse nahi karta)
      for (const o of plan.originals) {
        const [agg] = await Transactions.aggregate([{ $match: { reversalOf: o._id } }, { $group: { _id: null, total: { $sum: "$amount" } } }]).session(session);
        const stillReversed = Math.abs(agg?.total || 0) >= (o.amount || 0) - 0.01;
        if (o.isReversed && !stillReversed) {
          await Transactions.updateOne(
            { _id: o._id },
            { $set: { isReversed: false }, $push: { editors: { ...ACTOR, date: new Date(), updatedFields: [{ name: "isReversed", previousValue: "true", newValue: "false" }] } } },
            { session },
          );
        }
      }

      // 5. Patients
      for (const [pid, d] of patientDelta) {
        const p = await Patient.findById(pid).session(session);
        if (!p) continue;
        p.payments = p.payments || {};
        p.payments.amountReceived = Math.max(0, round2((p.payments.amountReceived || 0) + d.received));
        const pull = new Set(d.pullIds.map(sid));
        p.payments.transactions = (p.payments.transactions || []).filter((x) => !pull.has(sid(x)));
        const linked = await Transactions.find({ _id: { $in: p.payments.transactions }, costType: "Revenue" }).select("discount").session(session).lean();
        p.payments.discount = round2(linked.reduce((s, t) => s + (t.discount || 0), 0));
        const total = p.payments.totalAmount || p.counselling?.finlpackage || 0;
        p.payments.pendingAmount = Math.max(0, total - p.payments.amountReceived - (p.payments.discount || 0));
        p.editors = p.editors || [];
        p.editors.push({ ...ACTOR, date: new Date() });
        await p.save({ session });
      }

      // 6. Payables / receivables
      for (const [list, Model, type] of [
        [plan.delPayables, Payable, "Payable"],
        [plan.delReceivables, Receivable, "Receivable"],
      ]) {
        for (const doc of list) {
          await DeleteLog.create(
            [{ entityType: type, entityId: sid(doc._id), entityName: `${doc.branch} — ${type} ${rupee(doc.totalAmount)}`, entityDetails: { totalAmount: doc.totalAmount, remarks: `${TAG} collab sheet script ka ${type}`, relatedPatient: sid(doc.relatedPatient) }, deletedBy: ACTOR, branch: doc.branch }],
            { session },
          );
          await Model.deleteOne({ _id: doc._id }, { session });
        }
      }
      const restoredPayables = [];
      for (const [list, Model] of [
        [plan.fixPayables, Payable],
        [plan.fixReceivables, Receivable],
      ]) {
        for (const lean of list) {
          const doc = await Model.findById(lean._id).session(session);
          if (!doc) continue;
          const logs = (doc.log || []).filter((l) => l.performedBy?.name === SCRIPT_ACTOR).sort((a, b) => new Date(a.performedAt) - new Date(b.performedAt));
          const firstAmt = logs.find((l) => l.action === "Amount Revised");
          if (firstAmt && firstAmt.previousValue !== undefined) doc.totalAmount = Number(firstAmt.previousValue);
          if (logs.some((l) => l.action === "Cancelled")) doc.isCancelled = false;
          doc.log.push({ action: "Note Added", note: `${TAG} collab sheet script se pehle ki state wapas`, performedBy: PERFORMED_BY, performedAt: new Date() });
          await doc.save({ session });
          if (Model === Payable && !doc.isCancelled) restoredPayables.push(doc);
        }
      }

      // 7. Case wapas
      const c = await CollabCase.findById(caseId).session(session);
      const delPayIds = new Set(plan.delPayables.map((p) => sid(p._id)));
      const delRecIds = new Set(plan.delReceivables.map((p) => sid(p._id)));
      if (c.clinicSharePayable && delPayIds.has(sid(c.clinicSharePayable))) c.clinicSharePayable = null;
      if (c.clinicShareReceivable && delRecIds.has(sid(c.clinicShareReceivable))) c.clinicShareReceivable = null;
      if (!c.clinicSharePayable) {
        const candidates = [];
        for (const p of restoredPayables) {
          if (p.purpose !== "COLLAB_CLINIC" || p.branch !== (plan.revert.clinic || c.clinic)) continue;
          const usedElsewhere = await CollabCase.exists({ _id: { $ne: c._id }, clinicSharePayable: p._id }).session(session);
          if (!usedElsewhere) candidates.push(p);
        }
        const mine = candidates;
        if (mine.length === 1) c.clinicSharePayable = mine[0]._id;
      }
      if (!c.clinicShareReceivable) {
        const rec = plan.fixReceivables.find((x) => x.branch === (plan.revert.clinic || c.clinic));
        if (rec) c.clinicShareReceivable = rec._id;
      }
      if (plan.revert.packageAmount !== undefined) c.packageAmount = plan.revert.packageAmount;
      if (plan.revert.clinicShare !== undefined) c.clinicShare = plan.revert.clinicShare;
      if (plan.revert.clinic !== undefined) c.clinic = plan.revert.clinic;
      if (plan.revert.status !== undefined) c.status = plan.revert.status;
      c.clinicShareSettledAt = plan.lastOwnCryst ? plan.lastOwnCryst.performedAt : null;
      if (plan.isScriptCase) c.status = "CANCELLED";
      c.log.push({ action: "Note Added", note: `${TAG} collab sheet script (30 Nov) ka asar hataya — ${plan.scriptTx.length} entry delete, ${plan.originals.length} purani wapas`, performedBy: PERFORMED_BY, performedAt: new Date() });
      await c.save({ session });

      // 8. Purane (script ke delete kiye) settlements wapas
      for (const x of plan.restore) {
        const det = x.det;
        const createdBy = { name: det.createdBy || ACTOR.name, email: ACTOR.email, branch: "All", date: new Date() };
        const [doc] = await CollabSettlement.create(
          [{ clinic: det.clinic, direction: det.direction, amount: det.amount, date: det.date, mode: det.mode, reference: det.reference || "", coveredCases: (det.coveredCases || []).map((cc) => ({ case: cc.case, amount: cc.amount })), remarks: `${(det.remarks || "").replace(/ · \[NOVSHEET\].*$/, "")} · ${TAG} wapas lagaya`, createdBy }],
          { session, ordered: true },
        );
        const gen = [];
        for (const t of det.deletedTransactions || []) {
          const base = { amount: t.amount, method: det.mode, paymentId: det.reference || "", furtherMode: x.account, branch: det.clinic, date: t.date || det.date, approvalStatus: "APPROVED", collabRef: { settlementId: doc._id, caseId: c._id }, createdBy, remarks: `Collab settlement — ${det.clinic} · ${TAG} wapas` };
          const [tx] = await Transactions.create(
            [
              t.costType === "Expenses"
                ? { ...base, transactionCategory: "EXPENSE", costType: "Expenses", expense: "Collab Clinic Payment", expenseType: "Collab Clinic Payment", expenseGiver: { type: "MANUAL", name: det.clinic }, receiptMode: "", payableId: c.clinicSharePayable }
                : { ...base, transactionCategory: t.category, procedure: c.procedure, costType: "Revenue", patient: c.patient, receiptMode: "", paymentType: "Other", receivableId: c.clinicShareReceivable },
            ],
            { session, ordered: true },
          );
          gen.push(tx._id);
        }
        doc.generatedTransactions = gen;
        await doc.save({ session });
      }
    });
    r.status = r.review.length ? "PARTIAL" : "DONE";
  } catch (err) {
    r.errors.push(err?.message || String(err));
    r.status = "ERROR";
  } finally {
    await session.endSession();
  }
}

// ============================= PART 2: CLOSE ==============================

async function closeOldCases() {
  const { CollabCase, Payable, Receivable, Transactions } = M;
  const out = [];
  const cases = await CollabCase.find({ createdAt: { $lt: closeBefore }, status: { $ne: "CANCELLED" } }).sort({ createdAt: 1 });
  for (const c of cases) {
    const patient = await M.Patient.findById(c.patient).select("personal.name personal.phone").lean();
    const r = { caseId: sid(c._id), name: patient?.personal?.name || "?", phone: patient?.personal?.phone || "", clinic: c.clinic, status: "NO_CHANGE", actions: [], review: [], notes: [], errors: [], cashByAccount: {} };
    const cancels = [];
    for (const [field, Model, label] of [
      ["clinicSharePayable", Payable, "payable"],
      ["clinicShareReceivable", Receivable, "receivable"],
    ]) {
      if (!c[field]) continue;
      const doc = await Model.findById(c[field]).lean();
      if (!doc || doc.isCancelled) continue;
      const key = label === "payable" ? "payableId" : "receivableId";
      const [agg] = await Transactions.aggregate([{ $match: { [key]: doc._id, approvalStatus: "APPROVED" } }, { $group: { _id: null, total: { $sum: "$amount" } } }]);
      const open = round2(doc.totalAmount - (agg?.total || 0));
      if (open > 0.5) cancels.push({ Model, id: doc._id, label, open });
    }
    if (c.status !== "SETTLED") r.actions.push(`Case ${short(c._id)} (${fmtDate(c.createdAt)}) ${c.status} → SETTLED`);
    for (const x of cancels) r.actions.push(`Open ${x.label} ${rupee(x.open)} CANCEL (koi paisa entry nahi)`);
    if (!r.actions.length) {
      out.push(r);
      continue;
    }
    if (!COMMIT) {
      r.status = "WOULD_APPLY";
      out.push(r);
      continue;
    }
    try {
      for (const x of cancels) {
        const doc = await x.Model.findById(x.id);
        doc.isCancelled = true;
        doc.log.push({ action: "Cancelled", previousValue: "false", newValue: "true", note: `[FRESH START] November se pehle ka collab case band — baaki ${rupee(x.open)} cancel, koi paisa entry nahi`, performedBy: PERFORMED_BY, performedAt: new Date() });
        await doc.save();
      }
      const fresh = await CollabCase.findById(c._id);
      fresh.log.push({ action: "Note Added", previousValue: fresh.status, newValue: "SETTLED", note: `[FRESH START] November se pehle ka case band${cancels.length ? ` — ${cancels.map((x) => `${x.label} ${x.open}`).join(", ")} cancel` : ""}. Cash book pe koi asar nahi.`, performedBy: PERFORMED_BY, performedAt: new Date() });
      fresh.status = "SETTLED";
      await fresh.save();
      r.status = "DONE";
    } catch (err) {
      r.errors.push(err?.message || String(err));
      r.status = "ERROR";
    }
    out.push(r);
  }
  return out;
}

// ================================ MAIN ====================================

function printResult(prefix, r) {
  if (r.status === "NO_CHANGE" && !VERBOSE) return;
  const icon = { DONE: "✔", WOULD_APPLY: "→", NO_CHANGE: "·", PARTIAL: "◐", REVIEW: "✖", ERROR: "!" }[r.status] || "?";
  console.log(`\n${icon} [${r.status}] ${prefix} ${r.name} · ${r.phone} · ${r.clinic} · case ${short(r.caseId)}`);
  for (const a of r.actions) console.log(`    + ${a}`);
  for (const x of r.review) console.log(`    ✖ ${x}`);
  for (const e of r.errors) console.log(`    ! ${e}`);
  if (VERBOSE || r.notes.some((n) => n.startsWith("Cash"))) for (const n of r.notes) console.log(`    i ${n}`);
}

async function main() {
  if (!process.env.MONGODB_URI) {
    console.error("MONGODB_URI set nahi. Aise chalao: node --env-file=.env scripts/rollback-and-close-collab.mjs");
    process.exit(1);
  }
  if (COMMIT && opt("confirm") !== CONFIRM) {
    console.error(`--commit ke saath --confirm=${CONFIRM} bhi do.`);
    process.exit(1);
  }
  if (ONLY && !["rollback", "close"].includes(ONLY)) {
    console.error("--only=rollback ya --only=close");
    process.exit(1);
  }
  M = await loadApp();
  const conn = await M.dbConnect();
  const dbName = conn.connection.db.databaseName;
  console.log(`\n${COMMIT ? "COMMIT" : "DRY RUN"} — collab rollback + close · Database: ${dbName}`);
  if (COMMIT && EXPECT_DB && dbName !== EXPECT_DB) {
    console.error(`DB "${dbName}" hai, expected "${EXPECT_DB}". Sahi hai toh --expect-db=${dbName} do.`);
    process.exit(1);
  }

  const results = [];
  const cashTotal = {};

  // ---------- PART 1 ----------
  if (ONLY !== "close") {
    const inv = await inventory();
    console.log(`\n========== PART 1: ROLLBACK (script "${SCRIPT_ACTOR}") ==========`);
    console.log(`Script ki entries: ${inv.txs.length} transactions · ${inv.settlements.length} settlements · ${inv.delLogs.length} delete kiye settlements · ${inv.caseIds.length} cases`);
    if (inv.orphanTx.length) console.log(`⚠  ${inv.orphanTx.length} script entry kisi case se judi nahi — ye nahi hategi, report mein list hai`);

    // Closed periods jinme script ki entries hain
    const accounts = [...new Set(inv.txs.map((t) => cashEffect(t)?.account).filter(Boolean))];
    if (accounts.length) {
      const minDate = new Date(Math.min(...inv.txs.map((t) => new Date(t.date).getTime())));
      const closed = await M.AccountPeriod.find({ account: { $in: accounts }, isClosed: true, periodEnd: { $gte: minDate } }).select("account periodStart periodEnd closedAt").lean();
      for (const p of closed) {
        const after = p.closedAt && new Date(p.closedAt) >= SCRIPT_RUN_START;
        console.log(
          `⚠  ${p.account} ka period ${fmtDate(p.periodStart)}–${fmtDate(p.periodEnd)} CLOSED hai (${fmtDate(p.closedAt)})` +
            (after ? " — script ke BAAD close hua, rollback ke baad ise reopen karke dobara close karna padega" : " — script se pehle close hua tha, rollback ke baad ye wapas match karega"),
        );
      }
    }

    for (const caseId of inv.caseIds) {
      let out;
      try {
        out = await planCase(caseId, inv);
      } catch (err) {
        out = { r: { caseId, name: "?", phone: "", clinic: "", status: "ERROR", actions: [], review: [], notes: [], errors: [err?.message || String(err)], cashByAccount: {} }, plan: null };
      }
      const { r, plan } = out;
      if (COMMIT && plan && r.actions.length) await applyCase(plan, r);
      if (["WOULD_APPLY", "DONE", "PARTIAL"].includes(r.status)) {
        for (const [a, v] of Object.entries(r.cashByAccount)) cashTotal[a] = round2((cashTotal[a] || 0) + v);
      }
      r.part = "ROLLBACK";
      results.push(r);
      printResult("[ROLLBACK]", r);
    }
    for (const t of inv.orphanTx) {
      results.push({ part: "ROLLBACK", caseId: "", name: "(case nahi)", phone: "", clinic: t.branch, status: "REVIEW", actions: [], review: [`Script entry ${short(t._id)} ${t.costType} ${rupee(t.amount)} ${fmtDate(t.date)} ${t.furtherMode || ""} — kisi case se nahi judi`], notes: [], errors: [], cashByAccount: {} });
    }
  }

  // ---------- PART 2 ----------
  if (ONLY !== "rollback") {
    console.log(`\n========== PART 2: ${fmtDate(closeBefore)} se pehle ke collab cases BAND ==========`);
    if (!COMMIT && ONLY !== "close") console.log("(Dry run: ye list rollback se PEHLE ki state pe hai — commit mein rollback ke baad ke amounts lagenge)");
    const closed = await closeOldCases();
    for (const r of closed) {
      r.part = "CLOSE";
      results.push(r);
      printResult("[CLOSE]", r);
    }
  }

  // ---------- Summary ----------
  const count = (part, s) => results.filter((r) => r.part === part && r.status === s).length;
  console.log("\n================ SUMMARY ================");
  for (const part of ["ROLLBACK", "CLOSE"]) {
    const line = ["DONE", "WOULD_APPLY", "PARTIAL", "REVIEW", "ERROR"].map((s) => (count(part, s) ? `${s} ${count(part, s)}` : "")).filter(Boolean).join(" · ");
    if (line) console.log(`  ${part.padEnd(9)} ${line}`);
  }
  const cashLines = Object.entries(cashTotal).filter(([, v]) => Math.abs(v) > 0.005);
  console.log("\nCASH BOOK pe rollback ka asar (script ka asar ulta — iske baad balance 30 Nov se pehle jaisa):");
  if (!cashLines.length) console.log("  (koi nahi)");
  for (const [a, v] of cashLines) console.log(`  ${a.padEnd(22)} ${v > 0 ? "+" : ""}${rupee(v)}`);
  console.log("  Part 2 (cases band) ka cash book pe asar: ₹0");

  const reviewList = results.filter((r) => ["REVIEW", "PARTIAL", "ERROR"].includes(r.status));
  if (reviewList.length) {
    console.log("\nHAATH SE DEKHNA HAI:");
    for (const r of reviewList) {
      console.log(`  [${r.part} ${r.status}] ${r.name} (${r.phone}, ${r.clinic}) case ${short(r.caseId)}`);
      for (const x of [...r.review, ...r.errors]) console.log(`      - ${x}`);
    }
  }

  const dir = path.join(ROOT_DIR, "scripts", "reports");
  fs.mkdirSync(dir, { recursive: true });
  const stamp = `${COMMIT ? "commit" : "dryrun"}-${Date.now()}`;
  const jsonFile = path.join(dir, `rollback-close-${stamp}.json`);
  const csvFile = path.join(dir, `rollback-close-${stamp}.csv`);
  fs.writeFileSync(jsonFile, JSON.stringify({ commit: COMMIT, cashTotal, results }, null, 2));
  const header = ["Part", "Case", "Patient", "Phone", "Clinic", "Status", "Actions", "Cash asar", "Review", "Errors"];
  fs.writeFileSync(
    csvFile,
    [header.map(csvCell).join(","), ...results.map((r) => [r.part, r.caseId, r.name, r.phone, r.clinic, r.status, r.actions.join(" | "), Object.entries(r.cashByAccount || {}).map(([a, v]) => `${a} ${v}`).join(" | "), r.review.join(" | "), r.errors.join(" | ")].map(csvCell).join(","))].join("\n"),
  );
  console.log(`\nReport: ${path.relative(ROOT_DIR, jsonFile)}\n        ${path.relative(ROOT_DIR, csvFile)}`);

  if (COMMIT) {
    try {
      await M.cacheInvalidate("finance", "owner", "patients");
    } catch {
      // ignore
    }
  } else {
    console.log(`\nDRY RUN — kuch nahi likha. Likhne ke liye: --commit --confirm=${CONFIRM}\n`);
  }
}

export const __test = { setModules: (m) => { M = m; }, planCase, inventory, closeOldCases };

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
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
}
