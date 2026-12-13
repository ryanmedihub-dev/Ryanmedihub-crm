// Offer letter rules (server only): eligibility, defaults, snapshot validation, issue, resend.
import Employee from "@/models/Employee";
import Onboarding from "@/models/Onboarding";
import OfferLetter, { offerRefNo } from "@/models/OfferLetter";
import { HR_COMPANY } from "@/constants/hrCompany";
import { documentsComplete, documentProgress } from "@/constants/hrDocuments";
import { ALL_BRANCHES } from "@/lib/branches";
import { getISTStartOfDay } from "@/lib/dateHelpers";
import { cacheInvalidate } from "@/lib/cache";
import { putFile, hrFolderFor } from "@/lib/storage";
import { sendHrMail } from "@/lib/hrMail";
import { offerLetterEmail } from "@/lib/hrMailTemplates";
import { renderOfferLetterPdf } from "@/lib/offerLetterPdf";
import { hrActor } from "@/lib/hrOnboarding";

const httpError = (status, message, extra = {}) => Object.assign(new Error(message), { status, ...extra });

/** Employee + its live onboarding (if any). */
export async function loadEmployeeForOffer(id) {
  const employee = await Employee.findOne({ _id: id, mergedInto: null });
  if (!employee) return { employee: null };
  const onboarding = employee.onboarding
    ? await Onboarding.findById(employee.onboarding)
    : await Onboarding.findOne({ employee: employee._id, status: { $ne: "CANCELLED" } }).sort({ createdAt: -1 });
  return { employee, onboarding: onboarding?.status === "CANCELLED" ? null : onboarding };
}

/** → { canIssue, documentsComplete, needsOverride, reasons[], progress } for the caller's role. */
export function offerEligibility({ employee, onboarding, role }) {
  const docsOk = !!onboarding && documentsComplete(onboarding.documents);
  const progress = onboarding ? documentProgress(onboarding.documents) : null;
  const reasons = [];
  if (!employee.isactive) reasons.push("The employee is inactive.");
  if (!employee.email) reasons.push("Add an email to the employee first.");
  if (!docsOk) {
    reasons.push(onboarding
      ? `Available once all required documents are uploaded (${progress.done}/${progress.required}).`
      : "No documents have been requested from this employee yet.");
  }
  const basicsOk = employee.isactive && !!employee.email;
  return {
    canIssue: basicsOk && (docsOk || role === "super-admin"),
    documentsComplete: docsOk,
    needsOverride: !docsOk,
    reasons,
    progress,
  };
}

const plusDays = (n) => new Date(Date.now() + n * 86_400_000);

/** Pre-filled snapshot: last issued letter's terms, refreshed with the employee's current identity. */
export async function offerDefaults({ employee, onboarding }) {
  const last = await OfferLetter.findOne({ employee: employee._id }).sort({ version: -1 }).lean();
  const d = onboarding?.details || {};
  const prev = last?.snapshot || {};
  return {
    name: employee.name,
    email: employee.email || "",
    phone: employee.phone || "",
    employeeId: employee.employeeId || "",
    designation: employee.role || d.designation || "",
    branch: employee.branch || d.branch || "",
    dateOfJoining: employee.dateOfJoining || d.dateOfJoining || prev.dateOfJoining || null,
    reportingTo: employee.reportingTo || d.reportingTo || prev.reportingTo || "",
    monthlySalary: prev.monthlySalary || d.monthlySalary || employee.salaryStructure?.baseSalary || 0,
    annualCtc: prev.annualCtc || 0,
    probationMonths: prev.probationMonths ?? HR_COMPANY.probationMonths,
    noticePeriodDays: prev.noticePeriodDays ?? HR_COMPANY.noticePeriodDays,
    workingHours: prev.workingHours || HR_COMPANY.workingHours,
    acceptBy: plusDays(7),
    additionalTerms: prev.additionalTerms || "",
  };
}

const int = (v, min, max, fallback) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fallback;
};

/**
 * Whitelisted, validated snapshot. Identity (name, email, phone, employee ID) always
 * comes from the employee, never the body. → { snapshot, errors }
 */
export function cleanSnapshot(body = {}, employee, { forPreview = false } = {}) {
  const errors = {};
  const str = (v, max) => String(v ?? "").trim().slice(0, max);
  const date = (v) => {
    if (!v) return null;
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? null : d;
  };
  const monthly = Number(body.monthlySalary) || 0;
  const snapshot = {
    name: employee.name,
    email: employee.email || "",
    phone: employee.phone || "",
    employeeId: employee.employeeId || "",
    designation: str(body.designation, 80),
    branch: str(body.branch, 40),
    dateOfJoining: date(body.dateOfJoining),
    monthlySalary: monthly,
    annualCtc: Number(body.annualCtc) > 0 ? Number(body.annualCtc) : monthly * 12,
    reportingTo: str(body.reportingTo, 80),
    probationMonths: int(body.probationMonths, 0, 24, HR_COMPANY.probationMonths),
    noticePeriodDays: int(body.noticePeriodDays, 0, 180, HR_COMPANY.noticePeriodDays),
    workingHours: str(body.workingHours, 120) || HR_COMPANY.workingHours,
    acceptBy: date(body.acceptBy),
    additionalTerms: str(body.additionalTerms, 3000),
    letterDate: new Date(),
  };
  if (forPreview) return { snapshot, errors };

  if (!snapshot.designation) errors.designation = "Designation is required";
  if (!ALL_BRANCHES.includes(snapshot.branch)) errors.branch = "Pick a branch";
  if (!snapshot.dateOfJoining) errors.dateOfJoining = "Date of joining is required";
  if (!(monthly > 0)) errors.monthlySalary = "Monthly salary must be more than 0";
  if (!snapshot.acceptBy) errors.acceptBy = "Accept-by date is required";
  else if (snapshot.acceptBy < getISTStartOfDay()) errors.acceptBy = "Accept-by date can't be in the past";
  return { snapshot, errors };
}

const fileNameFor = (employee, version) =>
  `Offer_Letter_${String(employee.employeeId || String(employee._id).slice(-6)).replace(/[^A-Za-z0-9_-]/g, "_")}_v${version}.pdf`;

/** Issues (or re-issues) a letter. Throws httpError on rule failures. → { letter, mail } */
export async function issueOfferLetter({ employee, onboarding, session, body }) {
  const role = session.user.role;
  const elig = offerEligibility({ employee, onboarding, role });
  if (!employee.isactive) throw httpError(400, "The employee is inactive");
  if (!employee.email) throw httpError(400, "Add an email to the employee first");

  const overrideReason = String(body.overrideReason || "").trim();
  const override = !elig.documentsComplete;
  if (override) {
    if (role !== "super-admin") throw httpError(403, "Only super-admin can issue an offer letter before all required documents are in");
    if (overrideReason.length < 10) throw httpError(400, "Give a reason of at least 10 characters", { errors: { overrideReason: "Give a reason of at least 10 characters" } });
  }

  const { snapshot, errors } = cleanSnapshot(body, employee);
  if (Object.keys(errors).length) throw httpError(400, "Please fix the highlighted fields", { errors });

  const last = await OfferLetter.findOne({ employee: employee._id }).sort({ version: -1 }).select("version").lean();
  const version = (last?.version || 0) + 1;
  snapshot.refNo = offerRefNo({ employee, version, date: snapshot.letterDate });

  const pdfBytes = await renderOfferLetterPdf(snapshot);
  const fileName = fileNameFor(employee, version);
  const { url, key } = await putFile({
    buffer: Buffer.from(pdfBytes),
    filename: fileName,
    mimeType: "application/pdf",
    folder: hrFolderFor({ onboardingId: String(onboarding?._id || employee._id), section: "offer-letter" }),
  });

  const actor = hrActor(session);
  await OfferLetter.updateMany({ employee: employee._id, status: "ISSUED" }, { $set: { status: "SUPERSEDED" } });
  const letter = await OfferLetter.create({
    employee: employee._id,
    onboarding: onboarding?._id || null,
    version,
    snapshot,
    pdf: { url, key, fileName },
    override,
    overrideReason: override ? overrideReason : undefined,
    documentsCompleteAtIssue: elig.documentsComplete,
    issuedBy: actor,
  });

  let mail = null;
  if (body.sendEmail !== false) {
    mail = await mailLetter({ letter, employee, pdfBytes });
  }

  employee.offerLetterIssuedAt = letter.issuedAt;
  await employee.save();

  if (onboarding) {
    onboarding.status = "OFFER_ISSUED";
    if (mail) onboarding.mailLog.push({ type: "OFFER_LETTER", to: mail.to, ok: mail.ok, messageId: mail.messageId, error: mail.error, sentBy: { name: actor.name, email: actor.email } });
    onboarding.log.push({
      action: `Offer letter v${version} issued${override ? ` — override by ${actor.name}: ${overrideReason}` : ""}`,
      performedBy: actor,
    });
    await onboarding.save();
  }
  await cacheInvalidate("employees", "hr-admin");
  return { letter, mail };
}

/** Emails a letter's PDF (bytes given, or fetched from storage) and records the result on the letter. */
export async function mailLetter({ letter, employee, pdfBytes }) {
  let bytes = pdfBytes;
  if (!bytes) {
    const res = await fetch(letter.pdf.url).catch(() => null);
    if (!res?.ok) return { ok: false, error: "Couldn't read the stored PDF", to: employee.email };
    bytes = new Uint8Array(await res.arrayBuffer());
  }
  const s = letter.snapshot;
  const tpl = offerLetterEmail({ name: s.name, designation: s.designation, dateOfJoining: s.dateOfJoining, acceptBy: s.acceptBy });
  const to = employee.email;
  const res = await sendHrMail({
    to, ...tpl,
    attachments: [{ filename: letter.pdf.fileName, content: Buffer.from(bytes), contentType: "application/pdf" }],
  });
  letter.mail = { to, ok: res.ok, messageId: res.messageId, error: res.error, sentAt: new Date() };
  await letter.save();
  await cacheInvalidate("hr-admin");
  return { to, ok: res.ok, error: res.error, messageId: res.messageId };
}

export { httpError };
