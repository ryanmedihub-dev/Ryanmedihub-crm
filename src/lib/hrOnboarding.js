// Shared server helpers for HR onboarding.
import Employee from "@/models/Employee";
import { cacheInvalidate } from "@/lib/cache";
import { HR_COMPANY } from "@/constants/hrCompany";
import { HR_DOCUMENTS, docMeta, documentsComplete } from "@/constants/hrDocuments";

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
