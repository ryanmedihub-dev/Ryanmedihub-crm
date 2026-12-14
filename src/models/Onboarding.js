import mongoose from "mongoose";
import { ALL_BRANCHES } from "@/lib/branches";
import { documentsComplete } from "@/constants/hrDocuments";
// Register ref'd models so .populate("candidate"/"employee") works on a cold instance.
import "./Interviewer";
import "./Employee";

const { ObjectId } = mongoose.Schema.Types;
const actor = { name: String, email: String, role: String };

const fileSchema = new mongoose.Schema({
  url: String,
  key: String,
  fileName: String,
  fileType: { type: String, enum: ["image", "pdf"] },
  size: Number,
  uploadedBy: { type: String, enum: ["CANDIDATE", "HR"] },
  uploadedByName: String,
  uploadedAt: { type: Date, default: Date.now },
}); // keeps _id: the portal refers to files by it, never by URL

const documentSchema = new mongoose.Schema({
  key: { type: String, required: true },
  label: String,
  required: { type: Boolean, default: true },
  status: { type: String, enum: ["PENDING", "UPLOADED", "VERIFIED", "REJECTED"], default: "PENDING" },
  rejectReason: String,
  files: [fileSchema],
  verifiedBy: { name: String, email: String },
  verifiedAt: Date,
}, { _id: false });

const onboardingSchema = new mongoose.Schema({
  candidate: { type: ObjectId, ref: "Interviewer", default: null, index: true },
  employee: { type: ObjectId, ref: "Employee", default: null, index: true },
  source: { type: String, enum: ["CANDIDATE", "EXISTING_EMPLOYEE"], default: "CANDIDATE" },

  status: {
    type: String,
    enum: ["DOCS_PENDING", "DOCS_SUBMITTED", "EMPLOYEE_CREATED", "OFFER_ISSUED", "CANCELLED"],
    default: "DOCS_PENDING",
    index: true,
  },

  details: {
    name: { type: String, trim: true },
    email: { type: String, trim: true, lowercase: true },
    phone: { type: String, trim: true },
    designation: { type: String, trim: true },
    branch: { type: String, enum: ALL_BRANCHES },
    employeeId: { type: String, trim: true },
    dateOfJoining: Date,
    reportingTo: { type: String, trim: true },
    monthlySalary: { type: Number, min: 0 },
  },

  personal: {
    dob: Date,
    fatherName: String,
    gender: String,
    bloodGroup: String,
    currentAddress: String,
    permanentAddress: String,
    emergencyContact: { name: String, relation: String, phone: String },
    submittedAt: Date,
  },

  documents: [documentSchema],
  docsCompletedAt: Date,

  // Only the SHA-256 hash of the upload token is stored, never the raw token.
  tokenHash: { type: String, index: { unique: true, sparse: true } },
  tokenExpiresAt: Date,
  lastPortalVisitAt: Date,

  mailLog: [{
    type: { type: String, enum: ["SELECTION", "REMINDER", "DOCS_RECEIVED_HR", "OFFER_LETTER", "DOC_REJECTED"] },
    to: String,
    ok: Boolean,
    messageId: String,
    error: String,
    sentBy: { name: String, email: String },
    sentAt: { type: Date, default: Date.now },
  }],

  log: [{
    action: String,
    note: String,
    performedBy: actor,
    performedAt: { type: Date, default: Date.now },
  }],
  createdBy: { ...actor, date: { type: Date, default: Date.now } },
  cancelledReason: String,
}, { timestamps: true });

onboardingSchema.index({ status: 1, updatedAt: -1 });
onboardingSchema.index({ "details.employeeId": 1 });
onboardingSchema.index({ "details.phone": 1 });

/** DOCS_PENDING ⇄ DOCS_SUBMITTED from the documents; later states are left alone. Mutates, doesn't save. */
export function recomputeOnboardingStatus(doc) {
  const complete = documentsComplete(doc.documents);
  if (complete && !doc.docsCompletedAt) doc.docsCompletedAt = new Date();
  if (["CANCELLED", "EMPLOYEE_CREATED", "OFFER_ISSUED"].includes(doc.status)) return doc;
  doc.status = complete ? "DOCS_SUBMITTED" : "DOCS_PENDING";
  return doc;
}

export default mongoose.models.Onboarding || mongoose.model("Onboarding", onboardingSchema);
