// One-off: move auto Muskan commission payables from the "Muskan External" employee to vendor "Muskan Malhotra".
// Usage: node scripts/fix-muskan-payables-to-vendor.mjs
import mongoose from "mongoose";
import fs from "fs";

const uri = process.env.MONGODB_URI || fs.readFileSync(".env", "utf8").match(/^MONGODB_URI\s*=\s*["']?([^"'\r\n]+)/m)?.[1];
await mongoose.connect(uri);
const payables = mongoose.connection.db.collection("payables");
const vendor = await mongoose.connection.db.collection("vendors").findOne({ name: /^\s*muskan\s+malhotra\s*$/i });
if (!vendor) throw new Error('Vendor "Muskan Malhotra" not found');

const res = await payables.updateMany(
  { "payee.kind": "EMPLOYEE", "payee.label": "Muskan External", purpose: "PATIENT_COMMISSION", remarks: /^Auto: 40% commission/ },
  {
    $set: { payee: { kind: "VENDOR", refId: vendor._id, label: vendor.name } },
    $push: { log: { action: "Note Added", previousValue: "Muskan External (employee)", newValue: vendor.name, note: "Payee moved to vendor", performedBy: { name: "System", email: "" }, performedAt: new Date() } },
  },
);
console.log(`Moved ${res.modifiedCount} payable(s) to vendor ${vendor.name}`);
await mongoose.disconnect();
