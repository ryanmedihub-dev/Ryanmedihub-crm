# Phase 02 — Data models and server libraries for onboarding

Ryan CRM repo, `main` branch, JavaScript only. Phase 01 (the `hr-admin` role and `/hr-admin` shell) is already done.

## House rules
- **Do not change the existing `/hr` panel.**
- Keep existing schemas backward compatible. Add fields only, never rename or remove. Existing employees (~300 records) must keep working everywhere with no migration.
- No UI in this phase except what's stated.
- At the end: `npm run lint` + `npm run build` pass, append "HR admin — Phase 02" to `REDESIGN_PROGRESS.md`, commit on `main`.

## 1. Document checklist — `src/constants/hrDocuments.js`
Server- and client-safe (no imports of mongoose or next). Export:

```js
export const HR_DOCUMENTS = [
  { key: "AADHAAR",      label: "Aadhaar card",            hint: "Front and back (2 photos or one PDF)", group: "Identity",   maxFiles: 2, accept: "image+pdf", defaultOn: true },
  { key: "PAN",          label: "PAN card",                hint: "Clear photo or PDF",                    group: "Identity",   maxFiles: 1, accept: "image+pdf", defaultOn: true },
  { key: "PHOTO",        label: "Passport-size photo",     hint: "Plain background, face clearly visible", group: "Identity",  maxFiles: 1, accept: "image",     defaultOn: true },
  { key: "BANK_PROOF",   label: "Cancelled cheque / passbook", hint: "First page showing name, account number and IFSC", group: "Bank", maxFiles: 1, accept: "image+pdf", defaultOn: true },
  { key: "MARKSHEET_10", label: "10th marksheet",          hint: "",                                      group: "Education",  maxFiles: 1, accept: "image+pdf", defaultOn: true },
  { key: "MARKSHEET_12", label: "12th marksheet",          hint: "",                                      group: "Education",  maxFiles: 1, accept: "image+pdf", defaultOn: true },
  { key: "GRADUATION",   label: "Graduation degree / marksheet", hint: "If applicable",                 group: "Education",  maxFiles: 3, accept: "image+pdf", defaultOn: true },
  { key: "EXPERIENCE",   label: "Experience / relieving letter", hint: "From your last employer",        group: "Experience", maxFiles: 3, accept: "image+pdf", defaultOn: "experienced" },
  { key: "SALARY_SLIPS", label: "Last 3 salary slips",     hint: "",                                      group: "Experience", maxFiles: 3, accept: "image+pdf", defaultOn: "experienced" },
];
export const HR_DOCUMENT_GROUPS = ["Identity", "Bank", "Education", "Experience"];
export const DOC_STATUS = { PENDING: "PENDING", UPLOADED: "UPLOADED", VERIFIED: "VERIFIED", REJECTED: "REJECTED" };
export function defaultChecklistFor(candidate) { /* defaultOn true → on; "experienced" → on only if candidate.experienceType === "Experienced" */ }
export function docMeta(key) { /* lookup */ }
export function documentsComplete(documents = []) {
  const required = documents.filter((d) => d.required);
  return required.length > 0 && required.every((d) => d.status === "UPLOADED" || d.status === "VERIFIED");
}
export function documentProgress(documents = []) { /* { required, done, rejected, pending } counts over required items */ }
```

## 2. Company / letter constants — `src/constants/hrCompany.js`
```js
// TODO(owner): fill in the real legal details before issuing offer letters.
export const HR_COMPANY = {
  brandName: "Ryan Medihub",
  legalName: "Ryan Medihub",            // e.g. "Ryan Medihub Pvt. Ltd."
  addressLines: ["<Registered office line 1>", "<City, State PIN>"],
  phone: "<+91 XXXXX XXXXX>",
  email: "hr@ryanmedihub.com",
  website: "www.ryanmedihub.com",
  signatoryName: "<Authorised signatory>",
  signatoryTitle: "Human Resources",
  probationMonths: 3,
  noticePeriodDays: 30,
  workingHours: "10:00 AM – 7:00 PM, Monday to Saturday",
  uploadLinkDays: 14,
  // Path under /public of a Ryan Medihub logo on a WHITE/transparent background (PNG).
  // null → emails, the portal and the PDF use a typeset "Ryan Medihub" wordmark instead.
  // NOTE: public/logo.png is the La Dolce logo and public/logo-2.png is a dark-background
  // "Ryan Clinic" logo — do NOT use either of them for HR letters.
  logoPath: null, // e.g. "/brand/ryan-medihub-logo.png" once the file is added
};
export const HR_BRAND = { blue: "#026fd7", blueDark: "#0b5bb9", blueTint: "#f0f8ff", border: "#e2e7ee", text: "#121823", muted: "#6a7481", canvas: "#f8fafc" };
```
`HR_BRAND` holds the hex equivalents of the app's `--accent-600/700/50` and gray tokens, for email HTML and the PDF, where CSS variables don't work.

## 3. `Onboarding` model — `src/models/Onboarding.js`
One record per selected candidate (or per existing employee asked for documents). This is the "draft profile" that exists before the real Employee is created.

```js
{
  candidate: { type: ObjectId, ref: "Interviewer", default: null, index: true },
  employee:  { type: ObjectId, ref: "Employee", default: null, index: true },   // set when the Employee is created / linked
  source:    { type: String, enum: ["CANDIDATE", "EXISTING_EMPLOYEE"], default: "CANDIDATE" },

  status: { type: String, enum: ["DOCS_PENDING", "DOCS_SUBMITTED", "EMPLOYEE_CREATED", "OFFER_ISSUED", "CANCELLED"], default: "DOCS_PENDING", index: true },

  // Basic details, pre-filled from the interview form, edited by HR before creating the employee
  details: {
    name: String, email: String, phone: String,
    designation: String,            // becomes Employee.role (normalizeEmployeeRoleForSave)
    branch: { type: String, enum: ALL_BRANCHES },
    employeeId: String,
    dateOfJoining: Date,
    reportingTo: String,
    monthlySalary: { type: Number, min: 0 },   // from Interviewer.finalSalary when > 0
  },

  // Filled by the candidate on the portal (all optional)
  personal: {
    dob: Date, fatherName: String, gender: String, bloodGroup: String,
    currentAddress: String, permanentAddress: String,
    emergencyContact: { name: String, relation: String, phone: String },
    submittedAt: Date,
  },

  documents: [{
    key: { type: String, required: true },     // HR_DOCUMENTS key
    label: String,
    required: { type: Boolean, default: true },
    status: { type: String, enum: ["PENDING","UPLOADED","VERIFIED","REJECTED"], default: "PENDING" },
    rejectReason: String,
    files: [{ url: String, key: String, fileName: String, fileType: { type: String, enum: ["image","pdf"] }, size: Number,
              uploadedBy: { type: String, enum: ["CANDIDATE","HR"] }, uploadedByName: String, uploadedAt: { type: Date, default: Date.now } }],
    verifiedBy: { name: String, email: String }, verifiedAt: Date,
  }],
  docsCompletedAt: Date,

  // Upload link — only the SHA-256 hash is stored, never the raw token
  tokenHash: { type: String, index: { unique: true, sparse: true } },
  tokenExpiresAt: Date,
  lastPortalVisitAt: Date,

  mailLog: [{ type: { type: String, enum: ["SELECTION","REMINDER","DOCS_RECEIVED_HR","OFFER_LETTER","DOC_REJECTED"] },
              to: String, ok: Boolean, messageId: String, error: String,
              sentBy: { name: String, email: String }, sentAt: { type: Date, default: Date.now } }],

  log: [{ action: String, note: String, performedBy: { name: String, email: String, role: String }, performedAt: { type: Date, default: Date.now } }],
  createdBy: { name: String, email: String, role: String, date: { type: Date, default: Date.now } },
  cancelledReason: String,
}
```
Options: `{ timestamps: true }`. Indexes: `{ status: 1, updatedAt: -1 }`, `{ "details.employeeId": 1 }`, `{ "details.phone": 1 }`.

Add a static or exported helper `recomputeOnboardingStatus(doc)` that:
- leaves `CANCELLED`, `EMPLOYEE_CREATED` and `OFFER_ISSUED` alone (documents can still arrive after those),
- otherwise sets `DOCS_SUBMITTED` when `documentsComplete(doc.documents)`, else `DOCS_PENDING`,
- sets `docsCompletedAt` the first time documents become complete.

## 4. `OfferLetter` model — `src/models/OfferLetter.js`
```js
{
  employee:   { type: ObjectId, ref: "Employee", required: true, index: true },
  onboarding: { type: ObjectId, ref: "Onboarding", default: null },
  version:    { type: Number, default: 1 },
  status:     { type: String, enum: ["ISSUED", "SUPERSEDED", "REVOKED"], default: "ISSUED", index: true },
  snapshot: {   // exactly what was printed
    name: String, email: String, phone: String, employeeId: String, designation: String, branch: String,
    dateOfJoining: Date, monthlySalary: Number, annualCtc: Number, reportingTo: String,
    probationMonths: Number, noticePeriodDays: Number, workingHours: String, acceptBy: Date, additionalTerms: String,
    letterDate: Date, refNo: String,
  },
  pdf: { url: String, key: String, fileName: String },
  override: { type: Boolean, default: false },        // issued without complete documents (super-admin only)
  overrideReason: String,
  documentsCompleteAtIssue: Boolean,
  mail: { to: String, ok: Boolean, messageId: String, error: String, sentAt: Date },
  issuedBy: { name: String, email: String, role: String },
  issuedAt: { type: Date, default: Date.now },
}
```
Options: `{ timestamps: true }`. Index `{ issuedAt: -1 }`. `refNo` format is `RMH/HR/OL/<YYYY>/<employeeId or last 6 of _id>/v<version>`.

## 5. Employee additions — `src/models/Employee.js` (additive only)
```js
profile: {
  dob: Date, fatherName: String, gender: String, bloodGroup: String,
  currentAddress: String, permanentAddress: String,
  emergencyContact: { name: String, relation: String, phone: String },
},
reportingTo: { type: String, default: "", trim: true },
onboarding: { type: ObjectId, ref: "Onboarding", default: null, index: true },
documentsComplete: { type: Boolean, default: false, index: true },   // denormalised from Onboarding for fast lists
offerLetterIssuedAt: { type: Date, default: null },                  // denormalised from latest ISSUED OfferLetter
```
Don't touch existing fields, indexes or the `role` free-text behaviour.

## 6. HR mailer — `src/lib/hrMail.js` (server only)
- Uses `nodemailer` (already a dependency) with `HR_SMTP_HOST`, `HR_SMTP_PORT` (default 465, `secure = port === 465`), `HR_SMTP_USER`, `HR_SMTP_PASS`, and `HR_MAIL_FROM` (default `"Ryan Medihub HR <hr@ryanmedihub.com>"`). Set `replyTo` to `hr@ryanmedihub.com`.
- **Do not fall back to the generic `SMTP_*` variables** used by the cash-book report. They belong to a different mailbox. If HR SMTP isn't configured, return `{ ok: false, error: "HR email is not set up on the server (HR_SMTP_* missing)" }` and never throw.
- `export async function sendHrMail({ to, subject, html, text, attachments })` returns `{ ok, messageId, error }`. Cache the transporter in module scope.
- `export function appBaseUrl()` returns `process.env.APP_BASE_URL` (no trailing slash), falling back to `process.env.NEXTAUTH_URL`.

## 7. Email templates — `src/lib/hrMailTemplates.js` (a separate file, not a folder, so it doesn't clash with `src/lib/hrMail.js`)
Pure functions returning `{ subject, html, text }`. HTML must be **email-client safe**: table layout, inline styles only, 600px max width, system font stack, no external CSS, no background images. Use colours from `HR_BRAND`. Header: if `HR_COMPANY.logoPath` is set, show `<img src="${appBaseUrl()}${logoPath}" height="40" alt="Ryan Medihub">`. Otherwise use a text wordmark "Ryan Medihub" (22px, semibold, `HR_BRAND.blue`) with "Human Resources" in small muted text beneath. Either way it sits on white with a thin blue rule under it. Never use `public/logo.png` (that's La Dolce) or `logo-2.png`. Footer: company name, address lines, `hr@ryanmedihub.com`, and "This is an automated message from Ryan Medihub HR." Escape every interpolated value (write a small `esc()` helper).

1. `selectionEmail({ name, position, link, expiresAt, documents })`
   - Subject: `Congratulations, {firstName} — you've been selected at Ryan Medihub`
   - Body: warm congratulations for the position; next step is to upload the documents listed (render the required documents as a clean list grouped by `group`); a large solid blue button "Upload your documents" → link; "This secure link is personal to you and expires on {date}"; "Your formal offer letter will be shared once your documents are received."; help line with hr@.
2. `reminderEmail({ name, link, expiresAt, pendingDocs, rejectedDocs })`: lists pending items plus rejected items with their reasons.
3. `docsReceivedHrEmail({ name, position, profileUrl })`: internal alert to `HR_NOTIFY_TO`.
4. `offerLetterEmail({ name, designation, dateOfJoining, acceptBy })`: short professional cover note. The PDF is attached. Ask them to reply to accept by {acceptBy}.

Also a plain-text version of each email for `text`.

## 8. Token helper — `src/lib/onboardingToken.js`
```js
export function newUploadToken() // → { token, tokenHash }  token = crypto.randomBytes(32).toString("base64url"), hash = sha256 hex
export function hashToken(token)
export function uploadLink(token)     // `${appBaseUrl()}/onboarding/${token}`
export function linkExpiry(days = HR_COMPANY.uploadLinkDays)
```
Re-sending a link always mints a **new** token, so the old one stops working.

## 9. Rate limit helper — `src/lib/rateLimit.js`
Fixed-window limiter on Upstash, using the same env vars as `src/lib/cache.js` (`UPSTASH_REDIS_REST_URL` / `_TOKEN`) with its own `Redis` instance and a key prefix of `ryan:rl:`.
`export async function rateLimit(key, { limit, windowSec })` → `{ ok, remaining }`. It does `INCR` and sets `EXPIRE` on the first hit. If Redis is missing or errors, return `{ ok: true }` (fail open) and log once.

## 10. Storage folder helper — `src/lib/storage/index.js`
Add without changing existing exports:
```js
export function hrFolderFor({ onboardingId, section }) // → `ryan-clinic/hr/${safeSegment(onboardingId)}/${safeSegment(section) || "misc"}`
```
This must satisfy the storage-service folder rule in `storage-service/src/keys.js` (`ryan-clinic` + 1–4 safe segments). Offer letter PDFs use `section = "offer-letter"`, and the employee's _id goes in place of `onboardingId` when there is no onboarding.

## 11. Shared server helpers — `src/lib/hrOnboarding.js`
- `buildChecklist(candidateOrNull, selectedKeys)` → the `documents[]` array, with `required: true` for every ticked key. Unticked keys are **not stored**.
- `serializeOnboardingForHr(doc)` → safe JSON for hr-admin UI (includes file URLs).
- `serializeOnboardingForPortal(doc)` → safe JSON for the public portal: first name, position, documents (key, label, hint, group, required, status, rejectReason, maxFiles, accept, and each file's `fileName` + `uploadedAt` + an opaque `fileId`, **never the URL**), personal details (to pre-fill the form), `expiresAt`, company brand name. Nothing else.
- `syncEmployeeDocFlags(onboarding)`: if `onboarding.employee` is set, update `Employee.documentsComplete` from `documentsComplete(onboarding.documents)`, then call `cacheInvalidate("employees")`.
- `hrActor(session)` → `{ name, email, role }`.

## Acceptance checks
- `node -e` / a tiny `.test.mjs` next to `hrDocuments.js` covering `documentsComplete`, `documentProgress` and `defaultChecklistFor` (fresher vs experienced). Run it with `node --test`.
- App builds. Existing employee pages, pickers and owner pages load unchanged.
- Commit: `feat(hr-admin): onboarding + offer letter models, HR mailer, helpers`.
