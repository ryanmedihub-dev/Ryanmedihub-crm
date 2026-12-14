# Phase 06 — Offer letter: PDF, "Issue offer letter" button, offer letters list

Ryan CRM repo, `main`, JavaScript only. Phases 01–05 are done. Employees now exist with linked onboarding and documents. This phase issues the **formal offer letter** on the Ryan Medihub letterhead, emailed from **hr@ryanmedihub.com**.

## Business rules (enforced on the server, mirrored in the UI)
1. Only `hr-admin` and `super-admin` can issue.
2. The **Issue offer letter** button is **active only when all required documents are uploaded** (`documentsComplete(onboarding.documents)`: every required item UPLOADED or VERIFIED, none REJECTED).
3. **Only super-admin** may issue without complete documents, including for older employees who have no onboarding at all. This requires a written `overrideReason` (min 10 chars) and is stored with `override: true`. hr-admin gets 403 in that case, even if the UI is bypassed.
4. The employee must be active and have an email.
5. Re-issuing (e.g. salary changed) creates a new version and marks the previous `ISSUED` letter `SUPERSEDED`. Nothing is ever deleted.
6. The letterhead is always **Ryan Medihub**, whatever the branch (Mumbai included).

## 1. Dependencies and config
- Move `pdf-lib` from `devDependencies` to `dependencies` in `package.json` (it's already in the lockfile).
- If `HR_COMPANY.logoPath` is set, the PDF embeds that PNG. Read it from `path.join(process.cwd(), "public", logoPath)` and add to `next.config.mjs`:
  `outputFileTracingIncludes: { "/api/hr-admin/**": ["./public/brand/**"] }` (merge with the existing config; don't break the `headers()` / redirects).
  If the file can't be read, fall back to the text wordmark and don't fail.

## 2. PDF generator — `src/lib/offerLetterPdf.js` (server only)
`export async function renderOfferLetterPdf(snapshot) → Uint8Array`, built with `pdf-lib` and the standard fonts (`Helvetica`, `Helvetica-Bold`, `Helvetica-Oblique`).

- Standard fonts only support WinAnsi characters. Write `winAnsiSafe(str)` that replaces unsupported characters (e.g. `₹` → `Rs.`, curly quotes → straight, non-Latin letters → `?`). Run **every** string through it. Format money as `Rs. 25,000` using Indian grouping (`en-IN`).
- Write a small text-wrapping helper (measure with `font.widthOfTextAtSize`) and a cursor that adds a new page with the same header/footer when the content overflows.
- A4 (595 × 842 pt), 56 pt side margins.

**Layout**
- **Letterhead** (every page): logo or wordmark ("Ryan Medihub" 20pt bold in `HR_BRAND.blue`) on the left; on the right in 8.5pt muted text, the address lines, phone, email and website. Below it a 1.5pt blue rule across the page.
- **Footer** (every page): thin `HR_BRAND.border` rule, then `HR_COMPANY.legalName · hr@ryanmedihub.com` on the left and `Page x of y` on the right, in 8pt muted text.
- **Page 1 body:**
  - Right-aligned `Date: 13 December 2026` and `Ref: RMH/HR/OL/2026/RYN-014/v1`.
  - "STRICTLY PRIVATE & CONFIDENTIAL" in small bold muted caps.
  - Addressee block: name, then email and phone.
  - Title centred: **OFFER OF EMPLOYMENT** (14pt bold, blue).
  - "Dear {first name},"
  - An opening paragraph: we are pleased to offer you the position of **{designation}** at Ryan Medihub, {branch}, on the terms below.
  - A **terms table** (2 columns, label cells tinted `HR_BRAND.blueTint`, 0.5pt borders): Designation · Employee ID · Place of posting (branch) · Date of joining · Reporting to · Monthly gross salary · Annual CTC (12 × monthly unless given) · Probation period · Working hours · Notice period.
  - Numbered clauses (concise, professional, generic, so HR can add specifics in "Additional terms"):
    1. Probation: {n} months, after which employment is confirmed subject to performance.
    2. Compensation: paid monthly, subject to statutory deductions; salary details are confidential.
    3. Working hours and leave: as per company policy, applied uniformly.
    4. Confidentiality: patient information and clinic business information must be kept confidential during and after employment.
    5. Notice: {n} days' notice or salary in lieu by either side after confirmation.
    6. Documents: this offer is based on the documents you submitted. Any misrepresentation may lead to withdrawal or termination.
    7. Additional terms (only if `additionalTerms` is set).
  - Acceptance paragraph: please confirm acceptance by replying to hr@ryanmedihub.com by {acceptBy}.
  - "Warm regards," then a signature space, then **{signatoryName}**, {signatoryTitle}, {brandName}.
  - **Acceptance block** at the bottom (boxed): "I accept the offer on the terms stated above." Signature ______ Name ______ Date ______.
- Set PDF metadata: title `Offer Letter — {name}`, author `Ryan Medihub HR`.

## 3. APIs — `src/app/api/hr-admin/employees/[id]/offer-letter/**`
| Method & path | Does |
|---|---|
| `GET …/offer-letter` | `{ eligibility, defaults, letters }`. **eligibility**: `{ canIssue, documentsComplete, needsOverride, reasons[] }` computed for the caller's role. **defaults**: a snapshot pre-filled from the employee + onboarding details + `HR_COMPANY` (acceptBy = today + 7 days). **letters**: version history. |
| `POST …/offer-letter/preview` | Body = snapshot fields. Returns the PDF inline (`Content-Type: application/pdf`, `Content-Disposition: inline`). Not stored or emailed. Same role check (hr-admin may preview even when not eligible, so they can draft). |
| `POST …/offer-letter` | Issue. Body = snapshot fields + `overrideReason?` + `sendEmail` (default true). |

**Issue steps**: re-check the rules above (403 for hr-admin without complete docs, 400 for missing email or inactive employee) → validate the snapshot (designation, branch, dateOfJoining, monthlySalary > 0, acceptBy ≥ today) → compute version and `refNo` → `renderOfferLetterPdf` → store with `putFile` in `hrFolderFor({ onboardingId: onboarding?._id || employee._id, section: "offer-letter" })`, filename `Offer_Letter_<EmployeeID>_v<version>.pdf` → mark the previous ISSUED letter `SUPERSEDED` → create the `OfferLetter` → if `sendEmail`, send `offerLetterEmail` with the PDF attached via `sendHrMail` and store the `mail` result → set `Employee.offerLetterIssuedAt` → if there's an onboarding, status `OFFER_ISSUED`, plus `mailLog` + `log` entries ("Offer letter v2 issued — override by <name>: <reason>" when overridden) → `cacheInvalidate("employees")`. A mail failure doesn't undo the issue: return `{ letter, mail: { ok, error } }`.

`POST …/offer-letter/[letterId]/resend` re-sends the stored PDF (fetch it from its URL) and logs it.

**Existing employees with no onboarding**: `POST /api/hr-admin/employees/[id]/request-documents` creates an `Onboarding` with `source: "EXISTING_EMPLOYEE"`, `employee` set, `status: "EMPLOYEE_CREATED"`, the checklist from the body, and a token, then sends `selectionEmail` reworded via a `variant: "existing"` flag ("Please upload your joining documents"). Return 409 if one already exists and isn't cancelled. Then set `Employee.onboarding`. This lets hr-admin get the button enabled for old staff without needing super-admin.

## 4. UI — Offer letter on the employee profile
On `/hr-admin/employees/[id]` (the full page is finished in Phase 07; build the **Offer letter** panel component now as `src/components/hrAdmin/OfferLetterPanel.jsx` and mount it there):
- Status line: "Not issued yet", or "Issued v2 on 14 Dec 2026 by Priya · emailed ✓", with "View PDF" and "Resend".
- **Issue offer letter** button (primary), with the state coming from `eligibility`:
  - Docs complete → enabled.
  - Docs incomplete and the user is **hr-admin** → disabled, with a tooltip and an inline note "Available once all required documents are uploaded (5/7). [Go to documents] [Request documents]".
  - Docs incomplete and the user is **super-admin** → enabled but labelled **Issue without documents**, in an amber outline style. The modal then requires a reason.
  - No email on the employee → disabled: "Add an email to the employee first."
- **Issue modal** (`Modal` size `xl`, two columns on desktop): the left is a form (designation, branch, date of joining, reporting to, monthly salary → annual CTC auto, probation months, notice days, working hours, accept-by date, additional terms textarea, and "Email it to {email}" tick); the right is a **live PDF preview** (`<iframe>` of a blob URL from `/preview`, debounced 600ms after edits, with a loading shimmer). The amber override reason field shows only for super-admin without complete docs. Footer: Cancel / **Issue & email offer letter**.
- **History** list: version, issued on/by, override badge, superseded badge, mail status, view.

## 5. UI — `/hr-admin/offer-letters`
`src/components/hrAdmin/OfferLettersPage.jsx` + `GET /api/hr-admin/offer-letters` (paginated; filters: status, branch, override yes/no, date range, search).
- Table: Employee (name + ID), Designation, Branch, Version, Issued on, Issued by, Override (amber badge with reason tooltip), Email (sent/failed), Status, and actions (View PDF, Resend, Open employee).
- A KPI strip above: issued this month, overrides this month, email failures, and "Employees with complete documents but no letter" (link to the filtered employee list).

## Acceptance checks
- hr-admin: the button is disabled when docs are incomplete. Calling the API directly returns 403.
- super-admin: can issue without docs only with a reason, and the letter is marked override everywhere.
- The PDF looks professional: letterhead, table, clauses, acceptance box, page numbers. A long "additional terms" flows onto page 2 with the header and footer repeated. ₹ and Hindi characters don't crash it.
- The email arrives from hr@ryanmedihub.com with the PDF attached, and the stored PDF opens from the profile.
- Re-issue creates v2 and marks v1 as superseded.
- Commit: `feat(hr-admin): offer letter PDF, issue rules and offer letters list`.
