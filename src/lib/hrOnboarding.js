// Shared server helpers for HR onboarding.
import Employee from "@/models/Employee";
import { cacheInvalidate } from "@/lib/cache";
import { HR_COMPANY } from "@/constants/hrCompany";
import { HR_DOCUMENTS, docMeta, documentsComplete } from "@/constants/hrDocuments";
import { sendHrMail, appBaseUrl } from "@/lib/hrMail";
import { selectionEmail, reminderEmail, docsReceivedHrEmail } from "@/lib/hrMailTemplates";
import { newUploadToken, uploadLink, linkExpiry, hashToken } from "@/lib/onboardingToken";
import { putFile, deleteFile, hrFolderFor } from "@/lib/storage";
import { rateLimit } from "@/lib/rateLimit";
import { normalizePhone } from "@/lib/phone";
import { sniffType } from "@/lib/fileSniff";
import Onboarding, { recomputeOnboardingStatus } from "@/models/Onboarding";

export const hrActor = (session) => ({
  name: session?.user?.name || "",
  email: session?.user?.email || "",
  role: session?.user?.role || "",
});

/** Ticked keys → documents[] (all required). Unticked keys are not stored. */
export function buildChecklist(_candidate, selectedKeys = []) {
  const keys = new Set(selectedKeys);
  return HR_DOCUMENTS.filter((d) => keys.has(d.key)).map((d) => ({
    key: d.key, label: d.label, required: true, status: "PENDING", files: [],
  }));
}

const plain = (doc) => (doc?.toObject ? doc.toObject() : doc);
const id = (v) => (v ? String(v._id || v) : null);

/** Full JSON for the hr-admin UI (includes file URLs). */
export function serializeOnboardingForHr(doc) {
  const o = plain(doc);
  const { tokenHash, ...rest } = o;
  return JSON.parse(JSON.stringify({
    ...rest,
    _id: id(o._id),
    candidate: o.candidate && typeof o.candidate === "object" && o.candidate.name ? o.candidate : id(o.candidate),
    employee: o.employee && typeof o.employee === "object" && o.employee.name ? o.employee : id(o.employee),
    documents: (o.documents || []).map((d) => ({ ...docMeta(d.key), ...d, files: (d.files || []).map((f) => ({ ...f, _id: id(f._id) })) })),
    linkActive: !!(tokenHash && o.tokenExpiresAt && new Date(o.tokenExpiresAt) > new Date()),
  }));
}

/** Public portal JSON: never file URLs, keys, salary, log or anything internal. */
export function serializeOnboardingForPortal(doc) {
  const o = plain(doc);
  const p = o.personal || {};
  return JSON.parse(JSON.stringify({
    firstName: String(o.details?.name || "").trim().split(/\s+/)[0] || "",
    position: o.details?.designation || "",
    documents: (o.documents || []).map((d) => {
      const m = docMeta(d.key) || {};
      return {
        key: d.key,
        label: d.label || m.label,
        hint: m.hint || "",
        group: m.group || "Other",
        required: !!d.required,
        status: d.status,
        rejectReason: d.status === "REJECTED" ? d.rejectReason || "" : "",
        maxFiles: m.maxFiles || 1,
        accept: m.accept || "image+pdf",
        files: (d.files || []).map((f) => ({ fileId: id(f._id), fileName: f.fileName, uploadedAt: f.uploadedAt })),
      };
    }),
    personal: {
      dob: p.dob || null,
      fatherName: p.fatherName || "",
      gender: p.gender || "",
      bloodGroup: p.bloodGroup || "",
      currentAddress: p.currentAddress || "",
      permanentAddress: p.permanentAddress || "",
      emergencyContact: { name: p.emergencyContact?.name || "", relation: p.emergencyContact?.relation || "", phone: p.emergencyContact?.phone || "" },
      submittedAt: p.submittedAt || null,
    },
    expiresAt: o.tokenExpiresAt || null,
    brandName: HR_COMPANY.brandName,
  }));
}

/** Mirror the documents-complete flag onto the linked Employee. */
export async function syncEmployeeDocFlags(onboarding) {
  if (!onboarding?.employee) return;
  await Employee.updateOne(
    { _id: onboarding.employee._id || onboarding.employee },
    { $set: { documentsComplete: documentsComplete(onboarding.documents) } },
  );
  await cacheInvalidate("employees");
}

/**
 * Mints a fresh upload link (old one stops working) and emails it: the selection email
 * when nothing has been uploaded yet, otherwise a reminder listing pending + rejected items.
 * Saves the onboarding. A mail failure is logged, never thrown. → { ok, error, to }
 */
export async function sendOnboardingLink(onboarding, session, { send = true } = {}) {
  const { token, tokenHash } = newUploadToken();
  onboarding.tokenHash = tokenHash;
  onboarding.tokenExpiresAt = linkExpiry();
  const actor = hrActor(session);
  const to = onboarding.details?.email;

  let mail = { ok: false, error: "Email not sent", to };
  if (send) {
    const link = uploadLink(token);
    const docs = onboarding.documents || [];
    const nothingUploaded = docs.every((d) => !d.files?.length);
    const type = nothingUploaded ? "SELECTION" : "REMINDER";
    const tpl = nothingUploaded
      ? selectionEmail({ name: onboarding.details?.name, position: onboarding.details?.designation, link, expiresAt: onboarding.tokenExpiresAt, documents: docs })
      : reminderEmail({
          name: onboarding.details?.name, link, expiresAt: onboarding.tokenExpiresAt,
          pendingDocs: docs.filter((d) => d.required && d.status === "PENDING"),
          rejectedDocs: docs.filter((d) => d.status === "REJECTED"),
        });
    const res = to ? await sendHrMail({ to, ...tpl }) : { ok: false, error: "No email address on the profile" };
    mail = { ok: res.ok, error: res.error, to };
    onboarding.mailLog.push({ type, to, ok: res.ok, messageId: res.messageId, error: res.error, sentBy: { name: actor.name, email: actor.email } });
    onboarding.log.push({ action: res.ok ? "Upload link emailed" : "Upload link email failed", note: res.ok ? to : res.error, performedBy: actor });
  } else {
    onboarding.log.push({ action: "Upload link created (not emailed)", performedBy: actor });
  }
  await onboarding.save();
  return mail;
}

/* ── Document portal (public link) + HR uploads on behalf ─────────────────── */

const httpError = (status, message) => Object.assign(new Error(message), { status });
export const MAX_DOC_BYTES = 4 * 1024 * 1024; // Vercel rejects bodies above ~4.5 MB
const ALLOWED_MIME = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp", "image/gif", "application/pdf"]);
const ALLOWED_EXT = new Set([".jpg", ".jpeg", ".png", ".webp", ".gif", ".pdf"]);
const TOKEN_RE = /^[A-Za-z0-9_-]{40,60}$/;

/** → { onboarding } | { error: "invalid" | "expired" | "cancelled" } */
export async function loadOnboardingByToken(token) {
  if (!TOKEN_RE.test(String(token || ""))) return { error: "invalid" };
  const onboarding = await Onboarding.findOne({ tokenHash: hashToken(token) });
  if (!onboarding) return { error: "invalid" };
  if (onboarding.status === "CANCELLED") return { error: "cancelled" };
  if (!onboarding.tokenExpiresAt || onboarding.tokenExpiresAt < new Date()) return { error: "expired" };
  return { onboarding };
}

const clientIp = (req) => (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "unknown";
const PORTAL_LIMITS = {
  read: [["ip", 60]],
  upload: [["token", 40], ["ip", 80]],
  write: [["token", 20]],
};
/** Fixed 10-minute windows per IP and per token. → true when allowed. */
export async function portalRateLimit(req, token, kind) {
  for (const [by, limit] of PORTAL_LIMITS[kind]) {
    const id = by === "ip" ? clientIp(req) : hashToken(token).slice(0, 32);
    const { ok } = await rateLimit(`portal:${kind}:${by}:${id}`, { limit, windowSec: 600 });
    if (!ok) return false;
  }
  return true;
}

function findDoc(onboarding, docKey) {
  const doc = onboarding.documents.find((d) => d.key === docKey);
  if (!doc) throw httpError(400, "This document was not requested");
  return doc;
}

/** Validates and stores one file on one checklist item (not saved yet). */
export async function addOnboardingFile(onboarding, { docKey, file, uploadedBy, uploadedByName }) {
  const doc = findDoc(onboarding, docKey);
  if (doc.status === "VERIFIED") throw httpError(409, "Already verified by HR");
  const meta = docMeta(docKey) || { maxFiles: 1, accept: "image+pdf" };
  if (doc.files.length >= meta.maxFiles) {
    throw httpError(400, `You can upload at most ${meta.maxFiles} file${meta.maxFiles === 1 ? "" : "s"} for ${doc.label}. Remove one first.`);
  }
  if (!file || typeof file.arrayBuffer !== "function") throw httpError(400, "No file received");

  const name = String(file.name || "file").slice(-120);
  const ext = name.includes(".") ? name.slice(name.lastIndexOf(".")).toLowerCase() : "";
  if (!ALLOWED_MIME.has(file.type) || !ALLOWED_EXT.has(ext)) {
    throw httpError(415, "Only photos (JPG, PNG, WebP) and PDF files are accepted.");
  }
  if (file.size > MAX_DOC_BYTES) {
    throw httpError(413, "This file is larger than 4 MB. Please upload a smaller PDF, or a photo of the document instead.");
  }
  const buffer = Buffer.from(await file.arrayBuffer());
  const kind = sniffType(buffer);
  if (!kind || (kind === "pdf") !== (ext === ".pdf")) {
    throw httpError(415, "This file doesn't look like a real photo or PDF. Please choose another file.");
  }
  if (meta.accept === "image" && kind !== "image") throw httpError(415, `${doc.label} must be a photo, not a PDF.`);

  const { url, key } = await putFile({
    buffer,
    filename: name,
    mimeType: file.type,
    folder: hrFolderFor({ onboardingId: String(onboarding._id), section: docKey }),
  });
  doc.files.push({ url, key, fileName: name, fileType: kind, size: buffer.length, uploadedBy, uploadedByName, uploadedAt: new Date() });
  if (doc.status === "PENDING" || doc.status === "REJECTED") {
    doc.status = "UPLOADED";
    doc.rejectReason = undefined;
  }
  return doc;
}

/** Removes one file (not saved yet). Candidates may only remove their own uploads. */
export async function removeOnboardingFile(onboarding, { docKey, fileId, by, allowVerified = false }) {
  const doc = findDoc(onboarding, docKey);
  if (doc.status === "VERIFIED" && !allowVerified) throw httpError(409, "Already verified by HR");
  const file = doc.files.find((f) => String(f._id) === String(fileId));
  if (!file) throw httpError(404, "File not found");
  if (by === "CANDIDATE" && file.uploadedBy !== "CANDIDATE") throw httpError(403, "This file was added by HR and can't be removed here");

  try {
    await deleteFile(file.key ? { key: file.key } : { url: file.url });
  } catch (err) {
    // The record is what HR sees; a storage hiccup must not keep a removed file listed.
    console.error("[onboarding] storage delete failed:", err?.message || err);
  }
  doc.files.pull(file._id);
  if (!doc.files.length) {
    doc.status = "PENDING";
    doc.verifiedBy = undefined;
    doc.verifiedAt = undefined;
  }
  return doc;
}

/**
 * After any document change: recompute status, save, mirror the flag onto the employee,
 * and the first time documents become complete, alert HR (failure only logged).
 */
export async function afterDocumentsChanged(onboarding, { action, performedBy }) {
  const wasCompleteBefore = !!onboarding.docsCompletedAt;
  recomputeOnboardingStatus(onboarding);
  onboarding.log.push({ action, performedBy });

  if (!wasCompleteBefore && onboarding.docsCompletedAt) {
    const to = process.env.HR_NOTIFY_TO || HR_COMPANY.email;
    const tpl = docsReceivedHrEmail({
      name: onboarding.details?.name,
      position: onboarding.details?.designation,
      profileUrl: `${appBaseUrl()}/hr-admin/onboarding/${onboarding._id}`,
    });
    const res = await sendHrMail({ to, ...tpl });
    onboarding.mailLog.push({ type: "DOCS_RECEIVED_HR", to, ok: res.ok, messageId: res.messageId, error: res.error });
  }

  await onboarding.save();
  await syncEmployeeDocFlags(onboarding);
  return onboarding;
}

const BLOOD_GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];
const GENDERS = ["Male", "Female", "Other"];
const str = (v, max = 300) => String(v ?? "").trim().slice(0, max);

/** Whitelisted personal details from the portal. → { personal } | { error } */
export function cleanPersonal(body = {}) {
  const out = {
    fatherName: str(body.fatherName, 120),
    currentAddress: str(body.currentAddress),
    permanentAddress: str(body.permanentAddress),
    gender: GENDERS.includes(body.gender) ? body.gender : "",
    bloodGroup: BLOOD_GROUPS.includes(body.bloodGroup) ? body.bloodGroup : "",
    emergencyContact: {
      name: str(body.emergencyContact?.name, 120),
      relation: str(body.emergencyContact?.relation, 60),
      phone: normalizePhone(body.emergencyContact?.phone) || "",
    },
    dob: null,
  };
  if (body.dob) {
    const dob = new Date(body.dob);
    if (Number.isNaN(dob.getTime())) return { error: "Enter a valid date of birth" };
    const age = (Date.now() - dob.getTime()) / (365.25 * 86_400_000);
    if (age < 16 || age > 80) return { error: "Date of birth looks wrong: please check the year" };
    out.dob = dob;
  }
  return { personal: out };
}

const PORTAL_ERRORS = {
  invalid: [404, "This link isn't valid. Please check you opened the full link from your email."],
  expired: [410, "This link has expired. Please ask HR for a new one."],
  cancelled: [410, "This onboarding is no longer active."],
  rate: [429, "Too many requests. Please wait a few minutes and try again."],
};
/** Generic portal error: never says whether a candidate exists. */
export function portalError(state) {
  const [status, message] = PORTAL_ERRORS[state] || PORTAL_ERRORS.invalid;
  return Response.json({ success: false, state, message: `${message} Contact ${HR_COMPANY.email} if you need help.` }, { status });
}
