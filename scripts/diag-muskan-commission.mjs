// Read-only: explains why a transaction did/didn't get a Muskan commission payable.
// Usage: node scripts/diag-muskan-commission.mjs <transactionId>
import mongoose from "mongoose";
import fs from "fs";

const id = process.argv[2];
const uri = process.env.MONGODB_URI || fs.readFileSync(".env", "utf8").match(/^MONGODB_URI\s*=\s*["']?([^"'\r\n]+)/m)?.[1];
await mongoose.connect(uri);
const db = mongoose.connection.db;
const oid = (v) => new mongoose.Types.ObjectId(String(v));

const txn = await db.collection("transactions").findOne({ _id: oid(id) });
console.log("TXN:", txn && { category: txn.transactionCategory, costType: txn.costType, amount: txn.amount, discount: txn.discount, branch: txn.branch, patient: txn.patient, reversalOf: txn.reversalOf, isSettlement: txn.isSettlement, createdAt: txn.createdAt });
if (txn?.patient) {
  const p = await db.collection("patients").findOne({ _id: oid(txn.patient) }, { projection: { "personal.name": 1, "personal.reference": 1 } });
  console.log("PATIENT:", p?.personal?.name, "reference id:", p?.personal?.reference);
  if (p?.personal?.reference) {
    const e = await db.collection("employees").findOne({ _id: oid(p.personal.reference) }, { projection: { name: 1, employeeId: 1 } });
    console.log("REFERENCE EMPLOYEE:", e, "matches /muskan\\s*external/i:", /muskan\s*external/i.test(e?.name || ""));
  }
  console.log("PAYABLES FOR PATIENT:", await db.collection("payables").find({ relatedPatient: oid(txn.patient) }, { projection: { payee: 1, purpose: 1, totalAmount: 1, remarks: 1 } }).toArray());
}
console.log("VENDORS LIKE MUSKAN:", await db.collection("vendors").find({ name: /muskan/i }, { projection: { name: 1 } }).toArray());
console.log("EMPLOYEES LIKE MUSKAN:", await db.collection("employees").find({ name: /muskan|muskaan/i }, { projection: { name: 1, employeeId: 1 } }).toArray());
await mongoose.disconnect();
