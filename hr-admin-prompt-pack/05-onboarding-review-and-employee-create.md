# Phase 05 — Onboarding review + "Create employee"

Ryan CRM repo, `main`, JavaScript only. Phases 01–04 are done. HR now reviews each onboarding profile, checks the documents, completes the **mandatory Email, Phone and Employee ID**, and creates the real `Employee`. From that moment the employee appears in every employee page, picker, report and owner view, because those all read the `Employee` collection.

## House rules
- Don't change the `/hr` panel or the existing employee create/update APIs. hr-admin gets its own routes.
- UI from `src/components/ui/*`, `SmartSelect`, `Toast`, `lucide-react`. Follow `PRODUCT.md` and the design decisions in `REDESIGN_PROGRESS.md`.
- Every API: `requireSession(["hr-admin","super-admin"])` + `withDB`. Log every HR action in `Onboarding.log` with `hrActor(session)`.
- Finish with lint + build, a `REDESIGN_PROGRESS.md` note and a commit on `main`.

## 1. APIs — `src/app/api/hr-admin/onboarding/**`
| Method & path | Does |
|---|---|
| `GET /api/hr-admin/onboarding` | Paginated list. Params `status` (or `active` = not cancelled and not offer-issued), `search` (name/phone/email/employeeId), `branch`, `page`, `pageSize`. Each row: details, status, progress, link expiry, last mail (ok/err), candidate position. Also `counts` per status for the tabs. |
| `GET /api/hr-admin/onboarding/[id]` | `serializeOnboardingForHr`, populated with candidate (interview form fields) and employee (`_id, name, employeeId, isactive`). |
| `PATCH /api/hr-admin/onboarding/[id]` | Edit `details` (whitelist), `personal` (same whitelist as the portal), and the checklist: add an item (new key from `HR_DOCUMENTS`) or mark an item not required. Removing an item that has files is refused. Recompute the status afterwards. |
| `POST /api/hr-admin/onboarding/[id]/documents/[docKey]/verify` | Status → `VERIFIED`, `verifiedBy/At`. Only when it has ≥1 file. |
| `POST /api/hr-admin/onboarding/[id]/documents/[docKey]/reject` | Body `{ reason }` (required, 5–300 chars). Status → `REJECTED`. Optional `notify: true` sends `reminderEmail` with the reason and a **new** link (re-mint token like resend-link). |
| `POST /api/hr-admin/onboarding/[id]/cancel` | Body `{ reason }` (required). Status → `CANCELLED`, token cleared. Files are kept. Blocked if `EMPLOYEE_CREATED` or later (deactivate the employee instead). |
| `POST /api/hr-admin/onboarding/[id]/create-employee` | See section 2. |
| `POST /api/hr-admin/onboarding/[id]/resend-link` | Already built in Phase 03. Wire it in the UI. |

After every document state change, call `recomputeOnboardingStatus` + `syncEmployeeDocFlags`.

## 2. Create employee — `POST /api/hr-admin/onboarding/[id]/create-employee`
Body: the final `details` as reviewed on screen (the server re-validates everything).

**Mandatory** (400 with a field-level `errors` object if missing or invalid):
- `name`
- `email`: valid format
- `phone`: 10-digit Indian mobile after `normalizePhone` (`src/lib/phone.js`)
- `employeeId`: non-empty, trimmed, max 30 chars, `[A-Za-z0-9/_-]`
- `designation`
- `branch` in `ALL_BRANCHES`

Optional: `dateOfJoining`, `reportingTo`, `monthlySalary`.

Checks:
- The onboarding must not be `CANCELLED` and must not already have `employee`: return 409 with a link to the existing employee.
- **Employee ID uniqueness**: case-insensitive match against `Employee.employeeId` among non-merged employees (`mergedInto: null`). A duplicate returns 409 `{ errors: { employeeId: "Already used by <name>" } }`. Don't add a unique DB index, because existing data may have blanks or duplicates.
- **Duplicate person warning**: if an active employee already has the same normalised phone or the same email, return 409 `{ duplicate: { _id, name, employeeId } }` unless the body has `confirmDuplicate: true`. The UI shows "Create anyway / Open existing".

Then, in a Mongoose transaction (`mongoose.startSession()`), fall back to sequential writes if transactions aren't supported:
1. `new Employee({ name, phone, email (lowercase), employeeId, role: normalizeEmployeeRoleForSave(designation), branch, isactive: true, dateOfJoining, reportingTo, profile: onboarding.personal (mapped), onboarding: onboarding._id, documentsComplete: documentsComplete(onboarding.documents), salaryStructure: monthlySalary ? { baseSalary: monthlySalary, salaryType: "Monthly", effectiveFrom: dateOfJoining || now } : undefined })`.
2. `onboarding.employee = emp._id`, `details` = final values, `status = "EMPLOYEE_CREATED"`, log "Employee created (<employeeId>)".
3. If there's a candidate: `Interviewer.hiredEmployeeId = emp._id` and status `Selected`. This also makes the owner panel's "Joined" badge (`src/lib/owner/interviewColumns.jsx`) light up automatically.
4. `cacheInvalidate("employees", "owner", "patients")` (same as `src/app/api/employees/create/route.js`).

Return `{ employee, onboarding }`.

## 3. UI — `/hr-admin/onboarding` (list)
`src/components/hrAdmin/OnboardingListPage.jsx`
- `PageHeader` "Onboarding", description "Selected candidates moving from documents to employee profile."
- Tabs with counts: **Active** (default), Docs pending, Docs submitted, Employee created, Offer issued, Cancelled.
- Filters: search, branch.
- Table: Name (+ designation under), Branch, Documents (a compact progress meter `5/7` with an amber dot if any are rejected), Status badge, Link (expires in N days, red if ≤2 days or expired), Last email (sent time, or a red "failed"), Updated. Clicking a row opens the profile.
- Empty state for Active: "No one is onboarding right now. Select a candidate to start." with a link to Candidates.

## 4. UI — `/hr-admin/onboarding/[id]` (the profile review page)
`src/components/hrAdmin/OnboardingProfilePage.jsx`. Two-column layout on desktop (`lg:grid-cols-[1fr_380px]`), stacked on mobile.

**Header**: name, designation · branch, status badge, and a step tracker with 4 steps (Profile created → Documents → Employee created → Offer letter), where done steps are blue and the current step is outlined. Actions on the right depend on the state: **Resend link**, **Copy link** (resend-link returns the new link, so offer copy after it), **Cancel onboarding** (`ConfirmDialog` with a reason), and **Create employee** / **Open employee**.

**Left column**
1. **Basic details** panel (editable form, `FormSection`): Name*, Email*, Phone*, **Employee ID*** (shows "Required to create the employee"), Designation* (combobox), Branch*, Date of joining, Reporting to, Monthly salary. **Save** button (PATCH). Required fields are marked, and inline errors come from the API `errors` object.
2. **Documents** panel: grouped list. Each item shows the label, required/optional, a status pill, its files as thumbnail chips (images) or PDF chips, clicking which opens a **preview modal** (image viewer with zoom/rotate, or PDF in an `<iframe>`, plus "Open in new tab" and "Download"). Item actions: **Verify** (emerald), **Reject** (opens a small modal: reason + "Email the candidate a new link" tick), **Upload for candidate** (uses the Phase 04 HR upload route), and remove file. An "Add document" menu adds an unrequested item, and "Mark not required" removes one that has no files.
3. **Personal details** panel: read view of what the candidate filled, with Edit.

**Right column**
1. **Interview summary** card (from the candidate): position, source, experience, ratings (5 small bars), final salary, HR comments, and a "View full interview form" drawer.
2. **Create employee** card, the key action:
   - A checklist of the mandatory fields with ✓ or ✗ states (Email, Phone, Employee ID, Designation, Branch) using lucide `Check`/`X` icons.
   - The **Create employee** button is disabled until all are filled and saved. On click, a confirm modal summarises what will be created. Then handle the 409 duplicate flow ("A team member with this phone already exists: <name> (<id>). Create anyway / Open existing").
   - After success: the card turns into "Employee created · RYN-014 · Open employee profile".
   - Show a note: "Documents don't block employee creation. The offer letter needs all required documents."
3. **Emails** card: the mail log (type, to, time, ok/failed with error tooltip).
4. **Activity** card: `log` entries, newest first.

## Acceptance checks
- Creating an employee without an Employee ID shows the inline error. A duplicate Employee ID is refused and names the other employee.
- After **Create employee**, the person appears in: `/admin/employees`, `/super-admin/employees`, `/hr/employees`, patient form employee pickers (counsellor/doctor/reference etc. according to their designation), the expense "Agent" employee picker, and owner employee pages (after cache invalidation).
- The candidate shows `hiredEmployeeId` set, and the owner "Selected" report shows "Joined".
- Documents uploaded **after** employee creation still flow in, and `Employee.documentsComplete` flips to true when the last required one arrives.
- Verify, reject (with email), cancel and resend all write `log` / `mailLog` entries.
- Commit: `feat(hr-admin): onboarding review, document verification and employee creation`.
