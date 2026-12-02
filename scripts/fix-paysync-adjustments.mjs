// ===========================================================================
// scripts/fix-paysync-adjustments.mjs   —   SINGLE FILE
//
// sync-collab-payin-payout.mjs ne jahan sheet ka payable/receivable CRM se
// zyada tha, wahan baaki amount ek alag "[PAYSYNC-ADJ]" doc mein daala. Par
// sheet ka PAID poora MAIN doc pe laga → main "zyada paid" (advance) aur ADJ
// doc "pending" dikhta hai (jaise Jagarnath: main ₹23,383 pe ₹30,000 paid,
// adjustment ₹6,617 pending), jabki dono ka pending ₹0 hona chahiye.
//
// Ye script main ke zyada paid ko ADJ doc pe shift karta hai: script ki apni
// non-cash PAID entry ka amount kam, aur utne ki nayi non-cash entry ADJ doc
// pe (usi settlement ke andar). Cash book / P&L pe ₹0 asar (offset_settlement,
// bina account, payable/receivable se judi).
//
// RUN:
//   node --env-file=.env scripts/fix-paysync-adjustments.mjs
//   node --env-file=.env scripts/fix-paysync-adjustments.mjs --commit --confirm=FIX_PAYSYNC_ADJ
// ===========================================================================

import { register } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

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

const args = process.argv.slice(2);
const COMMIT = args.includes("--commit");
const CONFIRM = "FIX_PAYSYNC_ADJ";
const confirm = (args.find((a) => a.startsWith("--confirm=")) || "").slice(10);
const EXPECT_DB = (args.find((a) => a.startsWith("--expect-db=")) || "--expect-db=test").slice(12);
const ACTOR = { name: "Collab PayIn-PayOut Sync", email: "admin@ryanclinic.com", branch: "All" };
const EPS = 1;
const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const rupee = (n) => `₹${Number(n || 0).toLocaleString("en-IN")}`;
const ADJ_REMARK = /^\[PAYSYNC-ADJ\] case ([a-f0-9]{24})/;

async function main() {
  if (!process.env.MONGODB_URI) {
    console.error("MONGODB_URI set nahi. Aise chalao: node --env-file=.env scripts/fix-paysync-adjustments.mjs");
    process.exit(1);
  }
  if (COMMIT && confirm !== CONFIRM) {
    console.error(`--commit ke saath --confirm=${CONFIRM} bhi do.`);
    process.exit(1);
  }
  const [db, PatientM, CaseM, SetM, TxM, PayM, RecM] = await Promise.all([
    import("@/lib/db"),
    import("@/models/Patient"),
    import("@/models/CollabCase"),
    import("@/models/CollabSettlement"),
    import("@/models/Transactions"),
    import("@/models/Payable"),
    import("@/models/Receivable"),
  ]);
  const Patient = PatientM.default;
  const CollabCase = CaseM.default;
  const CollabSettlement = SetM.default;
  const Transactions = TxM.default;
  const conn = await db.default();
  const dbName = conn.connection.db.databaseName;
  console.log(`\n${COMMIT ? "COMMIT" : "DRY RUN"} — PAYSYNC adjustment fix · Database: ${dbName}`);
  if (COMMIT && dbName !== EXPECT_DB) {
    console.error(`DB "${dbName}" hai, expected "${EXPECT_DB}". Sahi hai toh --expect-db=${dbName} do.`);
    process.exit(1);
  }

  const sumPaid = async (key, id) => {
    const [agg] = await Transactions.aggregate([{ $match: { [key]: id, approvalStatus: "APPROVED" } }, { $group: { _id: null, t: { $sum: "$amount" } } }]);
    return round2(agg?.t || 0);
  };

  let fixed = 0;
  let skipped = 0;
  for (const [Model, side] of [
    [PayM.default, "payable"],
    [RecM.default, "receivable"],
  ]) {
    const key = side === "payable" ? "payableId" : "receivableId";
    const field = side === "payable" ? "clinicSharePayable" : "clinicShareReceivable";
    const dir = side === "payable" ? "WE_PAID" : "THEY_PAID";
    const adjDocs = await Model.find({ isCancelled: { $ne: true }, remarks: { $regex: "^\\[PAYSYNC-ADJ\\] case " } }).lean();
    for (const adj of adjDocs) {
      const caseId = String(adj.remarks).match(ADJ_REMARK)?.[1];
      const kc = caseId ? await CollabCase.findById(caseId).lean() : null;
      const patient = kc ? await Patient.findById(kc.patient).select("personal.name").lean() : null;
      const label = `${patient?.personal?.name || "?"} (${kc?.clinic || "?"}) ${side}`;
      if (!kc || !kc[field]) {
        console.log(`  · ${label}: case / main ${side} nahi mila — skip`);
        skipped++;
        continue;
      }
      const main = await Model.findById(kc[field]).lean();
      const mainPaid = await sumPaid(key, main._id);
      const adjPaid = await sumPaid(key, adj._id);
      const over = round2(mainPaid - main.totalAmount);
      const adjPending = round2(adj.totalAmount - adjPaid);
      const x = round2(Math.min(over, adjPending));
      if (x <= EPS) {
        console.log(`  ✔ ${label}: theek hai (main zyada paid ${rupee(Math.max(0, over))}, adjustment pending ${rupee(adjPending)})`);
        continue;
      }
      const paidTx = await Transactions.findOne({ [key]: main._id, paymentId: `PAYSYNC-${caseId}-${dir}-PAID`, amount: { $gte: x } });
      if (!paidTx) {
        console.log(`  ✖ ${label}: script ki PAID entry nahi mili — skip`);
        skipped++;
        continue;
      }
      console.log(`  → ${label}: main pe ${rupee(x)} zyada paid → adjustment ${side} pe shift (dono pending ₹0)`);
      if (!COMMIT) {
        fixed++;
        continue;
      }
      const mongoose = (await import("mongoose")).default;
      const session = await mongoose.startSession();
      try {
        await session.withTransaction(async () => {
          const tx = await Transactions.findById(paidTx._id).session(session);
          tx.amount = round2(tx.amount - x);
          tx.editors = tx.editors || [];
          tx.editors.push({ ...ACTOR, date: new Date(), updatedFields: [{ name: "amount", previousValue: String(round2(tx.amount + x)), newValue: String(tx.amount) }] });
          await tx.save({ session });
          const copy = tx.toObject();
          delete copy._id;
          delete copy.createdAt;
          delete copy.updatedAt;
          delete copy.editors;
          const [extra] = await Transactions.create(
            [{ ...copy, amount: x, [key]: adj._id, paymentId: `PAYSYNC-${caseId}-${dir}-PAID-ADJ`, remarks: `${copy.remarks || ""} · adjustment ${side} ka hissa`, createdBy: { ...ACTOR, date: new Date() } }],
            { session, ordered: true },
          );
          if (tx.collabRef?.settlementId) {
            await CollabSettlement.updateOne({ _id: tx.collabRef.settlementId }, { $push: { generatedTransactions: extra._id } }, { session });
          }
        });
        fixed++;
      } catch (err) {
        console.log(`    ! ${err?.message || err}`);
        skipped++;
      } finally {
        await session.endSession();
      }
    }
  }
  console.log(`\n${COMMIT ? "Theek kiye" : "Theek honge"}: ${fixed} · skip: ${skipped}`);
  console.log("Cash book / P&L pe asar: ₹0 (sirf script ki apni non-cash entries ka bantwara)");
  if (!COMMIT) console.log(`\nDRY RUN — kuch nahi likha. Likhne ke liye: --commit --confirm=${CONFIRM}\n`);
}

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
