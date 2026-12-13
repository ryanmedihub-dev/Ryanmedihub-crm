import mongoose from "mongoose";

const { ObjectId } = mongoose.Schema.Types;

const offerLetterSchema = new mongoose.Schema({
  employee: { type: ObjectId, ref: "Employee", required: true, index: true },
  onboarding: { type: ObjectId, ref: "Onboarding", default: null },
  version: { type: Number, default: 1 },
  status: { type: String, enum: ["ISSUED", "SUPERSEDED", "REVOKED"], default: "ISSUED", index: true },
  snapshot: { // exactly what was printed
    name: String, email: String, phone: String, employeeId: String, designation: String, branch: String,
    dateOfJoining: Date, monthlySalary: Number, annualCtc: Number, reportingTo: String,
    probationMonths: Number, noticePeriodDays: Number, workingHours: String, acceptBy: Date, additionalTerms: String,
    letterDate: Date, refNo: String,
  },
  pdf: { url: String, key: String, fileName: String },
  override: { type: Boolean, default: false }, // issued without complete documents (super-admin only)
  overrideReason: String,
  documentsCompleteAtIssue: Boolean,
  mail: { to: String, ok: Boolean, messageId: String, error: String, sentAt: Date },
  issuedBy: { name: String, email: String, role: String },
  issuedAt: { type: Date, default: Date.now },
}, { timestamps: true });

offerLetterSchema.index({ issuedAt: -1 });

/** RMH/HR/OL/<YYYY>/<employeeId or last 6 of _id>/v<version> */
export function offerRefNo({ employee, version, date = new Date() }) {
  const code = String(employee?.employeeId || "").trim().replace(/[^A-Za-z0-9-]/g, "") || String(employee?._id || "").slice(-6).toUpperCase();
  return `RMH/HR/OL/${date.getFullYear()}/${code}/v${version}`;
}

export default mongoose.models.OfferLetter || mongoose.model("OfferLetter", offerLetterSchema);
