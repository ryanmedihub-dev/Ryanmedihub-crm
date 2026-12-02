import mongoose from "mongoose";
// entity: exempt — derived commission payable copies the revenue transaction's branch (same books)
import Payable from "@/models/Payable";
import Patient from "@/models/Patient";
import Employee from "@/models/Employee";
import Vendor from "@/models/Vendor";

// Patients referred by "Muskan External (00)" earn 40% of what we actually collect,
// owed to the vendor "Muskan Malhotra".
export const MUSKAN_COMMISSION_RATE = 0.4;
const MUSKAN_NAME = /muskan\s*external/i;
const PAYEE_VENDOR_NAME = /^\s*muskan\s+malhotra\s*$/i;

// Transplant rows store the gross amount with the discount alongside; service/medicine
// rows already store amount net of their (pro-rated) discount — don't subtract it twice.
export function commissionFor(txn) {
  const net = txn.transactionCategory === "TRANSPLANT"
    ? (txn.amount || 0) - (txn.discount || 0)
    : txn.amount || 0;
  return Math.round(net * MUSKAN_COMMISSION_RATE * 100) / 100;
}

// Called from the Transactions post-save hook on new docs, so every create path
// (reception/collab/sales/admin routes, entryCore, PRP) is covered. Runs inside the
// creating DB session when there is one, so a rolled-back transaction takes its payable with it.
export async function createMuskanCommission(txn) {
  if (txn.costType !== "Revenue" || !txn.patient || txn.reversalOf || txn.isSettlement) return;

  const amount = commissionFor(txn);
  if (amount <= 0) return;

  const session = txn.$session();
  const patient = await Patient.findById(txn.patient, "personal.reference").session(session).lean();
  const refId = patient?.personal?.reference;
  if (!refId) return;
  const muskan = await Employee.findOne({ _id: refId, name: MUSKAN_NAME }, "name").session(session).lean();
  if (!muskan) return;
  const vendor = await Vendor.findOne({ name: PAYEE_VENDOR_NAME }, "name").session(session).lean();
  if (!vendor) {
    // Don't block the patient payment over a missing vendor, but make it visible.
    console.error(`[muskanCommission] vendor "Muskan Malhotra" not found; no payable for transaction ${txn._id}`);
    return;
  }

  const actor = { name: txn.createdBy?.name || "System", email: txn.createdBy?.email || "" };
  const payable = new Payable({
    payee: { kind: "VENDOR", refId: vendor._id, label: vendor.name },
    purpose: "PATIENT_COMMISSION",
    expenseCategory: "Commision",
    expenseSubType: "Patient Commission Paid to Muskan",
    relatedPatient: txn.patient,
    sourceTransaction: txn._id,
    totalAmount: amount,
    dueDate: txn.date || new Date(),
    branch: txn.branch,
    remarks: `Auto: ${MUSKAN_COMMISSION_RATE * 100}% commission on ${txn.transactionCategory} transaction ${txn._id}`,
    createdBy: { ...actor, branch: txn.createdBy?.branch, date: new Date() },
  });
  payable.log.push({ action: "Created", newValue: String(amount), note: `Auto from transaction ${txn._id}`, performedBy: actor });
  await payable.save({ session });
}

// Payables auto-created by these transactions. The remarks match covers payables made
// before sourceTransaction existed (ids are hex, safe inside the regex).
export function commissionPayablesFilter(txnIds) {
  const ids = txnIds.map(String);
  return {
    purpose: "PATIENT_COMMISSION",
    $or: [
      { sourceTransaction: { $in: ids } },
      { remarks: new RegExp(`^Auto: .*commission on [A-Z]+ transaction (${ids.join("|")})$`) },
    ],
  };
}

// Called from the Transactions delete hooks. Never deletes a payable that already has
// payments recorded against it (the delete routes' cascade check blocks that case first).
export async function deleteCommissionPayables(txnIds, session = null) {
  if (!txnIds.length) return;
  const payables = await Payable.find(commissionPayablesFilter(txnIds), "_id").session(session).lean();
  if (!payables.length) return;
  const ids = payables.map((p) => p._id);
  const paid = await mongoose.model("Transactions").distinct("payableId", { payableId: { $in: ids } }).session(session);
  const paidSet = new Set(paid.map(String));
  const toDelete = ids.filter((id) => !paidSet.has(String(id)));
  if (paidSet.size) console.error(`[muskanCommission] kept paid payables ${[...paidSet].join(", ")} after source transaction delete`);
  if (toDelete.length) await Payable.deleteMany({ _id: { $in: toDelete } }, { session });
}
