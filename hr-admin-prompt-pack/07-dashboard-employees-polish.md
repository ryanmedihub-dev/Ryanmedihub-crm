# Phase 07 — HR-admin dashboard, employees, final UI/UX pass and QA

Ryan CRM repo, `main`, JavaScript only. Phases 01–06 are done. This phase completes the panel so it feels like one professional product, using the same light-blue identity as the other panels.

## House rules
- Same as before: `/hr` panel untouched, UI from `src/components/ui/*`, `PRODUCT.md` and the `REDESIGN_PROGRESS.md` design decisions (light blue `indigo-*` brand, grey-blue neutrals, emerald/amber/rose only for meaning, no gradients, blur, emoji icons or fake numbers).
- Pages fetch only what they show, and lists paginate on the server.
- Honest states everywhere: skeletons while loading, an `ErrorState` with retry on failure, never stale or zero numbers pretending to be real.
- Every API: `requireSession(["hr-admin","super-admin"])` + `withDB`. Use `cached()` from `src/lib/cache.js` only for the dashboard (TTL 60s), and invalidate on onboarding/employee/offer writes under a new `"hr-admin"` namespace.

## 1. Dashboard — `/hr-admin/dashboard`
API: `GET /api/hr-admin/dashboard?from&to` (period default: this month).

Layout:
1. `PageHeader` "HR overview" with today's date; actions **Add candidate** and **Onboarding**. A period segmented control: Today / 7 days / 30 days / This month / Custom (remembered in localStorage, wrapped in try/catch).
2. **KPI strip** (`src/components/dashboard/StatCard.jsx`), each with change vs the previous equal period and a link: Candidates interviewed · Selected · Onboarding in progress · Documents awaiting review · Employees created · Offer letters issued.
3. **Needs your attention** panel (the most important panel; place it first on the left, wide). These are actionable rows, each with a one-click action:
   - Documents submitted, not yet reviewed → "Review"
   - Rejected documents waiting for the candidate → "Remind"
   - Upload links expiring within 2 days, or expired with docs pending → "Resend link"
   - Emails that failed (last 7 days) → "Retry"
   - Employees created with complete documents but no offer letter → "Issue offer letter"
   - Selected candidates with no onboarding started → "Start onboarding"
   Show an empty state "You're all caught up" when there's nothing.
4. **Hiring funnel** (right column): Interviewed → Selected → Docs submitted → Employee created → Offer issued for the period, as horizontal bars with stage-to-stage %. Use a single brand hue and no rainbow.
5. **Onboarding pipeline**: a compact table of the 8 most recently updated active onboardings (name, designation, docs x/y meter, status, updated).
6. **Recent activity**: the latest 10 log entries across onboardings ("Priya verified Aadhaar for Rahul K. · 10 min ago").

## 2. Employees list — `/hr-admin/employees`
API: `GET /api/hr-admin/employees` (paginated). Filters: search (name/phone/email/employeeId), branch, designation, active/inactive, documents (`complete` / `incomplete` / `none` = no onboarding), offer (`issued` / `not_issued`). Sort: name, employeeId, dateOfJoining, newest.

UI:
- `PageHeader` "Employees", with actions **Export** (Excel, current filters) and **Add from candidates** (link to Selected).
- Table: Employee (avatar initials + name, phone under it), Employee ID, Designation, Branch, Joined, Documents (`7/7` emerald / `4/7` amber / "Not requested" gray), Offer letter ("Issued 14 Dec" / "Not issued"), Status (Active/Inactive), and a row menu (Open profile, Request documents, Issue offer letter (respects eligibility), Copy upload link).
- Bulk-selection is not needed.
- Note: hr-admin does **not** get the finance columns or the patient-count columns that `StaffTable` shows for admin. This is a separate component (`src/components/hrAdmin/EmployeesPage.jsx`); don't modify `StaffTable.jsx`.

## 3. Employee profile — `/hr-admin/employees/[id]`
API: `GET /api/hr-admin/employees/[id]` (employee + onboarding + latest offer letter + candidate interview summary) and `PATCH /api/hr-admin/employees/[id]`.

PATCH whitelist: name, phone (normalised), email, employeeId (same uniqueness rule as Phase 05), designation (`normalizeEmployeeRoleForSave`), branch, dateOfJoining, reportingTo, isactive, and profile fields. **Not** salary or incentive. Compensation stays with admin/super-admin through the existing employee edit, except the salary captured in the offer letter snapshot. Invalidate `"employees", "owner", "patients"` caches.

Layout:
- **Header card**: initials avatar, name, designation · branch · Employee ID, Active/Inactive badge, joined date, and quick actions (Edit, Request documents / Copy upload link, **Issue offer letter**).
- **Tabs** (URL `?tab=`): **Overview** (job details + contact + personal details + emergency contact, each panel with Edit in a `Modal`), **Documents** (reuse the Phase 05 documents panel component against the linked onboarding, with the same verify/reject/upload/preview; if there's no onboarding, show an `EmptyState` with **Request documents**), **Offer letter** (`OfferLetterPanel` from Phase 06), **Interview** (the original interview form read-only, if from a candidate), **Activity** (onboarding log + mail log + offer letter events, merged and sorted).

## 4. Polish pass across all `/hr-admin/**` pages and `/onboarding/[token]`
- One vocabulary: the same badge colours for the same states everywhere. Create `src/components/hrAdmin/statusStyles.js` and use it in every page:
  - Docs pending: amber
  - Docs submitted: indigo
  - Employee created: gray-blue
  - Offer issued: emerald
  - Cancelled: gray
  - Rejected doc: rose
  - Verified: emerald
- Every table: sticky header, right-aligned numbers, `tabular-nums`, a row hover tint, keyboard-reachable row actions, and visible focus.
- Every form: labels, `required` marks, inline errors under fields, a disabled + spinner state on submit, and Esc closes modals (the shared `Modal` already does this).
- Dark mode: check every new page in dark mode (`ThemeSync` / theme picker in the sidebar). There must be no white flashes or unreadable text.
- Responsive: the panel stays usable at 1280px and 1440px, tables scroll horizontally below 1024px, and the portal is perfect at 360px.
- Empty and error states on every list.
- Copy: short, plain, sentence case. No exclamation marks except "Welcome" on the portal.
- If the repo's `impeccable` skill is available (`.claude/skills/impeccable`), run its audit/critique on the new pages and apply the fixes it finds that fit these rules.

## 5. QA script — `scripts/hr-admin/smoke-check.mjs`
A read-only Node script (use the existing `scripts/entity/alias-loader.mjs` pattern for `@/` imports, and `MONGODB_URI` from env) that prints:
- onboardings by status
- onboardings whose status disagrees with `documentsComplete` (should be 0)
- employees whose `documentsComplete` flag disagrees with their onboarding (should be 0)
- duplicate non-empty `employeeId`s among non-merged employees
- `OfferLetter`s with `override: true` but missing `overrideReason` (should be 0)
- more than one `ISSUED` letter per employee (should be 0)

Add `"check:hr-admin": "node --env-file=.env --import ./scripts/entity/alias-loader.mjs scripts/hr-admin/smoke-check.mjs"` to `package.json` scripts.

## 6. End-to-end walkthrough (do it, then write the results in `REDESIGN_PROGRESS.md`)
1. A super-admin creates an `hr-admin` user, who logs in and lands on the dashboard.
2. Add a candidate (fresher) → mark Selected → the popup opens with no experience docs → create profile, and the selection email arrives from hr@ryanmedihub.com.
3. Open the link on a phone → upload everything + personal details → HR gets "documents received".
4. Reject PAN with a reason + email → the candidate sees the reason and re-uploads → verify all.
5. Fill Employee ID → Create employee → the employee is visible in admin/super-admin/hr employee lists and the patient-form pickers.
6. Issue the offer letter → PDF emailed and stored → the dashboard counts update.
7. As hr-admin, try issuing for an old employee without docs: blocked. As super-admin: the override with a reason works.
8. Run `npm run check:hr-admin`: all consistency checks are 0.

## Acceptance checks
- Lint 0 errors, `next build` passes, and the walkthrough above passes.
- The `/hr` panel is visually and functionally unchanged (open its dashboard, candidates and employees to confirm).
- Commit: `feat(hr-admin): dashboard, employees, polish and smoke checks`.
