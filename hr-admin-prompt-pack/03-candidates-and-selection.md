# Phase 03 — HR-admin candidates + "Selected → create profile & request documents"

Ryan CRM repo, `main`, JavaScript only. Phases 01–02 are done (role/shell, models, `hrMail`, templates, token/rate-limit/storage helpers, `src/lib/hrOnboarding.js`).

## House rules
- Don't change the `/hr` panel. You may **read** `src/app/hr/candidates/page.jsx`, `src/components/hr/CandidateEditModal.jsx` and `src/app/api/hr/candidates/route.js` to reuse their filter logic and field lists. Don't modify their behaviour.
- UI from `src/components/ui/*`, `SmartSelect`, `Toast`, `lucide-react`. Follow `PRODUCT.md` and the design decisions in `REDESIGN_PROGRESS.md`. Dense tables are fine because users are on desktop monitors.
- Every API: `requireSession(["hr-admin", "super-admin"])` + `withDB`.
- Finish with lint + build, a `REDESIGN_PROGRESS.md` note and a commit on `main`.

## 1. API — candidates list for hr-admin
`GET /api/hr-admin/candidates` → `src/app/api/hr-admin/candidates/route.js`
- Query params: `status`, `source`, `position`, `from`, `to`, `search`, `onboarding` (`none` | `active` | `any`), `page`, `pageSize` (default 25, max 100), `sort` (`newest` default).
- Same filter semantics as `GET /api/hr/candidates` (copy the query-building, don't import it from the route file).
- **Server-side pagination**, using `src/lib/hrPagination.js` if it fits.
- `$lookup` the latest non-cancelled `Onboarding` per candidate and return `onboarding: { _id, status, progress }` or `null`.
- Response: `{ rows, total, page, pageSize, counts: { all, Applied, "Interview Scheduled", Selected, Rejected, "On Hold" } }`. The counts respect every filter except `status`, for the tab badges.

`POST /api/hr-admin/candidates` creates a candidate manually (the walk-in interview form): same required fields as the existing model (`name`, `position`), and any status. Return the created doc.

`PATCH /api/hr-admin/candidates/[id]` updates the evaluation fields and status (same whitelist of statuses as the HR API). **If the status changes to `Selected`, do not create onboarding here.** The UI opens the popup instead.

## 2. API — start onboarding (the popup's button)
`POST /api/hr-admin/onboarding` → `src/app/api/hr-admin/onboarding/route.js`

Body:
```json
{ "candidateId": "...", "documents": ["AADHAAR","PAN", "..."],
  "details": { "name": "", "email": "", "phone": "", "designation": "", "branch": "", "dateOfJoining": null, "monthlySalary": 0 },
  "sendEmail": true }
```
Server steps:
1. Load the candidate. Return 404 if missing. Return **409** if the candidate already has an onboarding that is not `CANCELLED`, and include its `_id` so the UI can link to it.
2. Validate: `email` required and a valid format (the link goes there), `documents` must be non-empty and every key must exist in `HR_DOCUMENTS`, `branch` must be in `ALL_BRANCHES`, and `phone` is normalised with `normalizePhone` from `src/lib/phone.js`.
3. If the candidate status is not `Selected`, set it to `Selected` (this is the "create profile" moment).
4. Create the `Onboarding` with `details` pre-filled from the candidate (name, email, phone, position → designation, finalSalary → monthlySalary when > 0), overridden by the body. Set `documents` = `buildChecklist(candidate, documents)`, `tokenHash`, `tokenExpiresAt = linkExpiry()`, `createdBy = hrActor(session)`, and a `log` entry "Profile created".
5. If `sendEmail`, send `selectionEmail` via `sendHrMail` and push a `mailLog` entry with `ok` and `error`. **A mail failure must not roll back the onboarding.** Return `{ onboarding, mail: { ok, error } }` so the UI can show "Profile created, but the email failed — Resend".
6. Return 201 with `serializeOnboardingForHr`.

`POST /api/hr-admin/onboarding/[id]/resend-link` mints a new token, extends the expiry, sends `reminderEmail` (pending plus rejected docs) or `selectionEmail` if nothing has been uploaded yet, and logs it. It is blocked for `CANCELLED`.

## 3. UI — `/hr-admin/candidates` and `/hr-admin/candidates/selected`
Build one client component `src/components/hrAdmin/CandidatesPage.jsx` used by both routes (`selected` presets `status=Selected`).

Layout (top to bottom):
- `PageHeader`: title "Candidates" or "Selected candidates", a one-line description, and actions **Add candidate** (primary) + **Export** (Excel via `src/lib/exportToExcel.js`, current filters).
- Status tabs as a segmented control with counts: All, Applied, Interview scheduled, Selected, On hold, Rejected. These are hidden on the Selected route.
- Filter row: search (name/phone/email, debounced with `src/lib/useDebounced.js`), position, source, date range quick-picks (Today / 7 days / 30 days / This month / Custom), Onboarding (Any / Not started / In progress), and Clear.
- Table (`table` class map, sticky header): Candidate (name + phone under it), Position, Source, Interview date, Score (average of the 1–10 ratings, shown as `7.4/10`), Status badge, Onboarding badge (Not started / Docs pending x/y / Docs submitted / Employee created / Offer issued), and a row action menu.
- Row actions: **View / edit** (opens a side drawer with the full interview form, read and edit, saved through PATCH), **Mark selected**, **Reject**, **Start onboarding** (only for Selected with no onboarding), **Open onboarding** (when one exists).
- `Pagination` at the bottom, with loading skeleton rows, `EmptyState` and `ErrorState` with retry.

**Add candidate** opens a `Modal` with the interview form in `FormSection`s:
1. Candidate: name*, phone, email, address, position*, source, reference.
2. Experience: experienceType (Fresher/Experienced), years, previous company, position, contact, reason for leaving, previous salary, expected salary.
3. Interview: interview date, ratings 1–10 (communication, technical, personality, motivation, stability) as compact number steppers, HR comments, final salary, final remarks, assigned HR (from `/api/hr/employees`), status.

## 4. The selection popup — `src/components/hrAdmin/StartOnboardingModal.jsx`
Opens automatically when a candidate is changed to **Selected** in hr-admin (from the status action or the drawer), and from "Start onboarding".

Content (`Modal`, size `lg`):
- Header: "Create profile & request documents", with the candidate name and position beneath.
- **Section "Send to"**: Email* (pre-filled; shows an inline error if empty or invalid, because the link can't be sent without it), Phone, Designation (combobox: same options as the employee form, free text allowed), Branch (`SmartSelect` over `ALL_BRANCHES`), Joining date (optional), Monthly salary (optional, pre-filled from final salary).
- **Section "Documents to collect"**: checkboxes grouped by `HR_DOCUMENT_GROUPS`, each showing the label + hint, pre-ticked by `defaultChecklistFor(candidate)`. Group headers have a "select all" tick. A live count reads "7 documents will be requested".
- Checkbox under the sections: "Email the selection letter and upload link now" (default on).
- A small preview line: "From hr@ryanmedihub.com · Link valid for 14 days".
- Footer: Cancel and **Create profile & request documents** (primary, `loading` while posting).
- On success: a toast saying "Profile created — email sent to x@y.com". If the mail failed, show a warning toast with the error and a "Resend" action. Then navigate to `/hr-admin/onboarding/<id>`.
- If the status was changed to Selected and the user cancels the popup, the candidate stays Selected and the row shows **Start onboarding**.

## Acceptance checks
- Changing a candidate to Selected in hr-admin opens the popup with the right documents pre-ticked (fresher: no experience docs).
- Submitting creates an `Onboarding` (`DOCS_PENDING`), sets the candidate to Selected, and the selection email arrives from **hr@ryanmedihub.com** with a working link and the document list. Check Gmail on mobile and desktop: the layout must not break.
- With HR SMTP env vars missing, the profile is still created and the UI shows the email failure clearly.
- A second attempt on the same candidate returns 409 and the UI offers "Open onboarding".
- The `/hr` panel candidates page is unchanged.
- Commit: `feat(hr-admin): candidates, selection popup and selection email`.
