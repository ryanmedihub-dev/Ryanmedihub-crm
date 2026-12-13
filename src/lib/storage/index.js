// File storage adapter (server only). New uploads go to the driver chosen by
// STORAGE_DRIVER (kvm | cloudinary); deletes are routed by the file's own URL
// or key, so legacy Cloudinary files and KVM files can both be removed during
// the migration window. See docs/storage-migration/README.md.
import { cloudinaryPut, cloudinaryDelete } from "./cloudinary.js";
import { parseCloudinaryUrl } from "../../utils/fileUrl.js";

const TIMEOUT_MS = 120_000;
const RETRY_STATUSES = new Set([502, 503, 504]);
// A KVM key always ends in one of the allowed extensions; a Cloudinary image
// public_id never has one (raw PDFs may, handled in deleteFile).
const KVM_KEY_RE = /^ryan-clinic\/[A-Za-z0-9_./-]+\.(jpe?g|png|webp|gif|pdf)$/i;

export const MSG_TYPE =
  "File type not allowed. Only JPEG, PNG, WebP, GIF, and PDF files are accepted.";
export const MSG_TIMEOUT = "Upload timeout - file may be too large or network is slow";
export const MSG_UNAVAILABLE = "Storage service temporarily unavailable. Please try again.";

const driver = () => (process.env.STORAGE_DRIVER || "cloudinary").toLowerCase();
const baseUrl = () =>
  (process.env.STORAGE_PUBLIC_BASE_URL || "https://files.ryanmedihub.com").replace(/\/+$/, "");

const httpError = (status, message) => Object.assign(new Error(message), { status });

/** `[A-Za-z0-9_-]` only — section/patientId come from the client. */
export const safeSegment = (s) => String(s ?? "").replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 80);

export function folderFor({ patientId, section }) {
  const sec = safeSegment(section) || "misc";
  return patientId
    ? `ryan-clinic/${safeSegment(patientId)}/${sec}`
    : `ryan-clinic/receipts/${sec}`;
}

/** HR onboarding files: ryan-clinic/hr/<onboardingId or employeeId>/<section>. */
export function hrFolderFor({ onboardingId, section }) {
  return `ryan-clinic/hr/${safeSegment(onboardingId)}/${safeSegment(section) || "misc"}`;
}

/** KVM url → key, anything else → null. */
export function storageKeyFromUrl(url) {
  const prefix = `${baseUrl()}/`;
  const u = String(url || "").split(/[?#]/)[0];
  if (!u.startsWith(prefix)) return null;
  const key = u.slice(prefix.length);
  return KVM_KEY_RE.test(key) && !key.includes("..") ? key : null;
}

const kvmConfigured = () => !!(process.env.STORAGE_UPLOAD_URL && process.env.STORAGE_API_KEY);

// fetch with timeout; one retry on network error / 502 / 503 / 504.
// makeInit() runs per attempt: a request body can only be sent once.
async function kvmFetch(makeInit) {
  if (!kvmConfigured()) throw httpError(500, "Storage service is not configured");
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const init = makeInit();
      const res = await fetch(process.env.STORAGE_UPLOAD_URL, {
        ...init,
        headers: { ...init.headers, Authorization: `Bearer ${process.env.STORAGE_API_KEY}` },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (RETRY_STATUSES.has(res.status) && attempt === 0) continue;
      return res;
    } catch (err) {
      if (err.name === "TimeoutError") throw httpError(504, MSG_TIMEOUT);
      if (attempt === 1) throw httpError(503, MSG_UNAVAILABLE);
    }
  }
}

async function serviceError(res) {
  if (res.status === 415) return httpError(415, MSG_TYPE);
  if (res.status === 413) return httpError(400, "File size exceeds 10MB limit.");
  if (RETRY_STATUSES.has(res.status)) return httpError(503, MSG_UNAVAILABLE);
  if (res.status === 401) return httpError(500, "Storage service rejected the request");
  const body = await res.json().catch(() => ({}));
  return httpError(res.status >= 500 ? 500 : 400, body.error || "Failed to upload file");
}

/** → { url, key } */
export async function putFile({ buffer, filename, mimeType, folder }) {
  if (driver() !== "kvm") return cloudinaryPut({ buffer, filename, folder });
  const res = await kvmFetch(() => {
    const body = new FormData();
    body.append("folder", folder);
    body.append("file", new Blob([buffer], { type: mimeType }), filename);
    return { method: "POST", body };
  });
  if (res.status !== 201) throw await serviceError(res);
  const data = await res.json();
  return { url: data.url, key: data.key };
}

async function kvmDelete(key) {
  const res = await kvmFetch(() => ({
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ key }),
  }));
  if (!res.ok) throw await serviceError(res);
  const data = await res.json();
  return { deleted: !!data.deleted, notFound: !!data.notFound };
}

function assertInFolder(id) {
  if (!String(id).startsWith("ryan-clinic/") || String(id).includes("..")) {
    throw httpError(403, "Forbidden: cannot delete files outside ryan-clinic folder.");
  }
}

/**
 * Delete by URL or key, whichever the caller has. Routed by what the file is,
 * not by STORAGE_DRIVER. → { deleted, notFound }
 */
export async function deleteFile({ url, key, resourceType } = {}) {
  if (url && !key) {
    const kvmKey = storageKeyFromUrl(url);
    if (kvmKey) return kvmDelete(kvmKey);
    const parsed = parseCloudinaryUrl(url);
    if (!parsed) throw httpError(400, "No public ID provided");
    assertInFolder(parsed.publicId);
    return cloudinaryDelete(parsed.publicId, resourceType || parsed.resourceType);
  }
  if (!key) throw httpError(400, "No public ID provided");
  assertInFolder(key);
  // Rolled back to Cloudinary with no KVM config: extension-bearing keys can
  // only be legacy Cloudinary raw ids.
  if (KVM_KEY_RE.test(key) && kvmConfigured()) {
    const r = await kvmDelete(key);
    // A legacy Cloudinary raw public_id can end in .pdf too.
    if (r.notFound && /\.pdf$/i.test(key)) return cloudinaryDelete(key, "raw");
    return r;
  }
  return cloudinaryDelete(key, resourceType);
}
