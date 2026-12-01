// One-off: delete the two test transplant payments for patient "pankaj" and their auto Muskan payables.
// Mirrors api/transactions/transplant/delete: DeleteLog entry + patient payment totals recomputed.
// Usage: node scripts/delete-muskan-test-entries.mjs
import mongoose from "mongoose";
import fs from "fs";

const PAIRS = [
  { txn: "6b0d5ee47eb709bcdd2e626e", payable: "6b0d5ee57eb709bcdd2e626f" },
  { txn: "6b0d60f77eb709bcdd2e6281", payable: "6b0d60f87eb709bcdd2e6282" },
];

const uri = process.env.MONGODB_URI || fs.readFileSync(".env", "utf8").match(/^MONGODB_URI\s*=\s*["']?([^"'\r\n]+)/m)?.[1];
await mongoose.connect(uri);
const db = mongoose.connection.db;
const oid = (v) => new mongoose.Types.ObjectId(v);
const actor = { name: "System (cleanup script)", email: "", branch: "" };

for (const { txn: txnId, payable: payableId } of PAIRS) {
  const txn = await db.collection("transactions").findOne({ _id: oid(txnId) });
  const payable = await db.collection("payables").findOne({ _id: oid(payableId) });
  // Safety: only touch exactly what we expect, and never a payable that has payments against it.
  if (payable && !String(payable.remarks || "").includes(txnId)) throw new Error(`Payable ${payableId} is not linked to ${txnId}; aborting`);
  if (await db.collection("transactions").countDocuments({ payableId: oid(payableId) })) throw new Error(`Payable ${payableId} has payments; aborting`);

  if (txn) {
    await db.collection("deletelogs").insertOne({
      entityType: "Transaction", entityId: txn._id, entityName: "pankaj",
      entityDetails: { category: txn.transactionCategory, procedure: txn.procedure, amount: txn.amount, method: txn.method, branch: txn.branch, date: txn.date },
      deletedBy: actor, branch: txn.branch, createdAt: new Date(), updatedAt: new Date(),
    });
    await db.collection("transactions").deleteOne({ _id: txn._id });

    const patient = await db.collection("patients").findOne({ _id: txn.patient });
    if (patient?.payments) {
      const ids = (patient.payments.transactions || []).filter((t) => String(t) !== txnId);
      const rest = await db.collection("transactions").find({ _id: { $in: ids }, costType: "Revenue" }).toArray();
      const received = rest.reduce((s, t) => s + (t.amount || 0), 0);
      const discount = rest.reduce((s, t) => s + (t.discount || 0), 0);
      const pending = Math.max(0, Math.max(0, (patient.payments.totalAmount || 0) - discount) - received);
      await db.collection("patients").updateOne({ _id: patient._id }, {
        $set: { "payments.transactions": ids, "payments.amountReceived": received, "payments.discount": discount, "payments.pendingAmount": pending },
      });
    }
    console.log(`Deleted transaction ${txnId}`);
  } else console.log(`Transaction ${txnId} already gone`);

  if (payable) {
    await db.collection("payables").deleteOne({ _id: payable._id });
    console.log(`Deleted payable ${payableId}`);
  } else console.log(`Payable ${payableId} already gone`);
}
await mongoose.disconnect();
