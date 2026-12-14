# Phase 04 — Public document upload portal (`/onboarding/[token]`)

Ryan CRM repo, `main`, JavaScript only. Phases 01–03 are done. A selected candidate gets an email with the link `APP_BASE_URL/onboarding/<token>`. This phase builds that page and its APIs. **Everything the candidate uploads is saved straight onto their onboarding profile**, and onto the Employee if one is already linked.

## House rules
- This page is **public** (no login). `src/proxy.js` only matches role prefixes, so `/onboarding/*` is already outside auth. Do not add it to the matcher.
- Security first: the raw token is never stored (only `tokenHash`), file URLs are never returned to the portal, every request is rate-limited, and only whitelisted fields are written.
- Candidates will mostly use **phones**. This page is mobile-first (unlike the staff panels).
- Finish with lint + build, a `REDESIGN_PROGRESS.md` note and a commit on `main`.

## 1. Token resolution — `src/lib/hrOnboarding.js`
Add `async function loadOnboardingByToken(token)`:
- Reject tokens that don't match `/^[A-Za-z0-9_-]{40,60}$/` without touching the DB.
- `Onboarding.findOne({ tokenHash: hashToken(token) })`.
- Return `{ error: "invalid" }` if not found, `{ error: "expired" }` if `tokenExpiresAt < now`, `{ error: "cancelled" }` if `CANCELLED`. Otherwise return `{ onboarding }`.
- Responses for invalid and expired tokens must not reveal whether a candidate exists. Use a generic message plus "contact hr@ryanmedihub.com".

## 2. Public APIs (no session) — all under `src/app/api/onboarding/[token]/`
Every handler: `withDB`, `export const dynamic = "force-dynamic"`, and `rateLimit` keyed by IP (`x-forwarded-for` first value) **and** by tokenHash:
- GET: 60 per 10 min per IP
- uploads: 40 per 10 min per token, 80 per 10 min per IP
- other writes: 20 per 10 min per token

Exceeding the limit returns 429 with a friendly message.

| Method & path | Does |
|---|---|
| `GET /api/onboarding/[token]` | `serializeOnboardingForPortal`. Updates `lastPortalVisitAt` (throttle the write to once per 5 min). |
| `POST /api/onboarding/[token]/documents` | multipart: `docKey`, `file`. Upload one file to one checklist item. |
| `DELETE /api/onboarding/[token]/documents` | JSON `{ docKey, fileId }`. Remove a file the candidate uploaded. |
| `PUT /api/onboarding/[token]/personal` | JSON with personal details. |

**Upload rules** (`POST …/documents`):
- `docKey` must be in the onboarding's `documents` (unticked items can't be uploaded).
- A document already **VERIFIED** is locked: return 409 "Already verified by HR".
- At most `maxFiles` files per item: return 400 with a clear message when exceeded.
- Allowed types follow the same allowlist and extension check as `src/app/api/upload/route.js`. For `accept: "image"` items (PHOTO), images only.
- **Size: max 4 MB per file.** Vercel rejects request bodies above ~4.5 MB, so the client compresses images first (see below), and PDFs over 4 MB get a friendly "please upload a smaller PDF or a photo" error.
- Store with `putFile({ buffer, filename, mimeType, folder: hrFolderFor({ onboardingId, section: docKey }) })`.
- Push `{ url, key, fileName, fileType, size, uploadedBy: "CANDIDATE", uploadedAt }` and give it an `_id` (this is the `fileId`).
- If the doc was `PENDING` or `REJECTED`, set it to `UPLOADED` and clear `rejectReason`.
- `recomputeOnboardingStatus`, then `syncEmployeeDocFlags`, then add a `log` entry "Candidate uploaded <label>".
- When this upload makes documents complete **for the first time** (`docsCompletedAt` was empty), send `docsReceivedHrEmail` to `HR_NOTIFY_TO` (default hr@ryanmedihub.com) with the hr-admin profile URL, and log it in `mailLog`. A failure is logged and never fails the upload.
- Respond with the fresh `serializeOnboardingForPortal`.

**Delete rules**: only files with `uploadedBy: "CANDIDATE"` on non-VERIFIED items. Call `deleteFile({ key | url })` from `src/lib/storage`, pull the file, and move the item back to `PENDING` if it has no files left. Then recompute and sync as above.

**Personal details** (`PUT …/personal`) whitelist: `dob` (valid date, age 16–80), `fatherName`, `gender` (Male/Female/Other), `bloodGroup` (A+/A-/B+/B-/AB+/AB-/O+/O-), `currentAddress`, `permanentAddress` (each max 300 chars), `emergencyContact { name, relation, phone }` (normalised phone). Set `personal.submittedAt`. If an Employee is linked, also copy these into `Employee.profile`.

## 3. Page — `src/app/onboarding/[token]/page.jsx` (client)
Use the CRM's light-blue tokens (`indigo-*` brand, gray neutrals) but **no sidebar**. It's a focused, single-column, mobile-first page (`max-w-2xl`, comfortable 16px body text, 44px tap targets). Ryan Medihub branding at the top: `HR_COMPANY.logoPath` image if set, otherwise the same text wordmark as the emails. (`/logo.png` is the La Dolce logo, so don't use it.) Add `export const metadata`-equivalent via a small server `layout.jsx` for the folder: title "Ryan Medihub — Joining documents", `robots: { index: false }`.

States:
- **Loading** skeleton.
- **Invalid / expired / cancelled**: a calm card explaining it, with a "Write to hr@ryanmedihub.com" mailto button. No details leaked.
- **Main**:
  1. Greeting card: "Welcome, {firstName}", the position, and a short line: "Upload the documents below. Each file saves automatically — you can come back to this link until {expiry date}."
  2. A progress bar: "4 of 7 required documents uploaded".
  3. Document cards grouped by group (Identity, Bank, Education, Experience). Each card shows the label, the hint, a status pill (To upload / Uploaded / Verified with a lucide `Check` icon / Needs re-upload), the rejection reason in an amber note when rejected, and the uploaded file names with remove (×) unless verified. The **Upload** button opens the file picker (`accept` based on item, with `capture="environment"` offered for photos on mobile), allows multiple files up to the remaining `maxFiles`, and shows a per-file progress state.
  4. **Personal details** section (collapsible card, optional, "Save details" button): DOB, father's name, gender, blood group, current address, permanent address with a "same as current" tick, and emergency contact name / relation / phone.
  5. All-done state: when every required item is Uploaded or Verified, show a success panel: "All set — HR has your documents. Your offer letter will be emailed to you." Keep the cards visible below it.
- Client-side **image compression** before upload via `src/utils/compressImage.js` (WebP, ~1 MB). PDFs are uploaded as-is with a 4 MB pre-check.
- Use `XMLHttpRequest` (or fetch with a determinate fallback) so you can show upload progress. Handle 409/413/415/429 with clear, human error text.
- No Toast dependency issues: the page must work without a session provider. Check that `src/app/layout.js` providers don't require auth on this route.

## 4. HR-side upload on behalf (authenticated)
`POST /api/hr-admin/onboarding/[id]/documents` and `DELETE …` mirror the public rules but with `requireSession(["hr-admin","super-admin"])`, `uploadedBy: "HR"`, `uploadedByName`. They may delete any file on a non-VERIFIED item, and super-admin may delete on VERIFIED items too. HR uses these when a candidate hands over paper copies. Phase 05 wires the UI.

## Acceptance checks
- Opening the emailed link on a phone shows the portal. Uploading an Aadhaar photo makes the item "Uploaded", and the file appears on the hr-admin onboarding record in the DB immediately.
- The GET response (Network tab) contains **no file URLs** and no phone, email or salary data.
- An invalid token, an expired token (set `tokenExpiresAt` in the past) and a cancelled onboarding each show the right calm message.
- The 5th file on a 3-file item is refused, a 6 MB PDF is refused with a friendly message, and a `.exe` renamed to `.pdf` is refused (MIME + extension).
- Completing the last required item sends exactly one "documents received" email to hr@ryanmedihub.com.
- Rapid-fire 100 requests return 429.
- Commit: `feat(hr-admin): public onboarding document portal`.
