# Fix pack 2026-12 — report

## Phase 0 — Baseline

Taken on `main` at `ff5b9f6`, before any code change.

| Check | Result |
|---|---|
| `npm run lint` | exit 1 — 31 problems (6 errors, 25 warnings). **All 6 errors are in the stale copy `.claude/worktrees/agent-a2e8a9ae1491a9452/`**, none in `src/`. |
| `npm run check:entity` | pass — 316 files scanned, every finance file covered or exempt |
| `npm run build` | pass (only the existing Mongoose warning about the `errors` path) |
| `node --test src/lib/*.test.mjs src/constants/*.test.mjs src/lib/storage/storage.test.mjs` | 56 tests, 54 pass, **2 fail** |

Failures that exist before this pack (HR, out of scope):

1. `src/lib/hrPagination.test.mjs` — "13. API errors do not appear as an empty candidate list": expects the text `fetchError` in the HR candidates page.
2. `src/lib/hrValidation.test.mjs` — "isEligibleHrReference: all six currently approved HR references are accepted": Farhin Gul's id is no longer accepted.

**Database for write smoke tests: none available.** `MONGODB_URI` in `.env` points at the Atlas cluster, and there is no local MongoDB or staging URI. Per rule 7, no write smoke test was run against a database in any phase. What was done instead is listed per phase.

Not part of this pack and never committed by it: uncommitted work that was already in the tree (`ai-review` page, its route and `src/lib/aiReview.js`, `scripts/backups/`, `scripts/random-delete-transactions.mjs`, `scripts/restore-transactions.mjs`).

## Phase 1 — Transplant amount mismatch (issue 7)

**Files:** `src/app/api/transactions/transplant/create/route.js`, `src/lib/entryCore/createRevenue.js`, new `src/lib/entryCore/transplantAmount.js` (+ `.test.mjs`), new `scripts/reports/patient-amount-drift.mjs`.

**Behaviour changes**
- A transplant payment keeps its paise. ₹10,000.50 is now stored as `10000.5` on the transaction, in the receivable allocation / external receivable and in `payments.amountReceived`. Before, the transaction stored `10000` and the patient got `10000.50`.
- An amount that isn't a positive number after rounding to paise (`"abc"`, `0.001`) is a 400 "Amount must be positive". Before, `"abc"` passed the check and failed later. A missing / zero amount still gives the older "Patient, procedure, amount, and payment method are required".
- The patient update on create is still incremental (no recompute), so imported `amountReceived` values are safe.

**Checks:** build pass · check:entity pass (318 files) · lint unchanged, 0 errors in `src/` and `scripts/` · tests 58, 56 pass, the same 2 HR failures · new `transplantAmount.test.mjs` 2/2.

**Drift report (read-only run against the live database, raw driver, no models or hooks loaded):**
- 5,686 patients have a transplant transaction.
- **7 have the fraction-only drift** this bug leaves. The patient holds more than the linked transactions:

| Patient id | Branch | `amountReceived` | Linked revenue | Difference |
|---|---|---|---|---|
| 696c86c361f555ab285350d0 | Hyderabad | 49333.98 | 49333 | 0.98 |
| 696cab195f223fd4dc41c934 | Mumbai | 37999.99 | 37999 | 0.99 |
| 6975be65398bcd935339794c | Delhi | 29999.99 | 29999 | 0.99 |
| 6a2955b43b6908e9fe8b5272 | Delhi | 31952.60 | 31952 | 0.60 |
| 6a74073fcff749d3643ac9f2 | Delhi | 35374.40 | 35374 | 0.40 |
| 6a79c57406a199f7e44ce672 | Mumbai | 123040.84 | 123040 | 0.84 |
| 6a96d19fba09948c6f66a4fd | Delhi | 30952.60 | 30952 | 0.60 |

- 33 patients have larger differences, probably imports. Reported only.

**Needs your decision:** whether to correct those 7, and on which side. The money actually received was probably the amount with paise, so the transaction may be the wrong number, not the patient total.

## Phase 2 — One implementation of create logic (issue 1)

**Files:** new `src/lib/entryCore/preflight.js` (+ `.test.mjs`); `entryCore/{createRevenue,createExpense,createExpenseWithSettlement,guards}.js`; the four `src/app/api/transactions/*/create/route.js` (now adapters of 40–60 lines); `scripts/entity/alias-hooks.mjs` (its `next/headers` stub lacked `headers`, so no script could load `entityContext`); `docs/entity-separation/{QUESTIONS,COVERAGE}.md`.

### Difference table (before the merge)

"Core" = `entryCore` writer. `runGuards` covered part of it, for `/api/entries/create` only.

**All three revenue kinds**

| Check / side effect | Route | Core | Resolution |
|---|---|---|---|
| Session, 401 shape | yes | no | stays in each route |
| Back-date guard | yes, first | `runGuards`, last | `preflight` |
| Branch in `ALL_BRANCHES` → "Branch is required" | yes | **no** | `preflight` |
| `writeDenied` / `accountDenied` | yes | `runGuards` | `preflight` |
| Period lock, 423 | yes | `runGuards` | `preflight`, once per request |
| "Account (received-in account) is required" | yes | **no** (entries only checked non-revenue) | `preflight` |
| Field, patient, item, stock and external-party validation | yes | same | writer |
| Receivable allocation / external receivable, `batchId`, pro-rata discount | yes | same | writer |
| Stock `$inc` after the write (medicine) | yes | same | writer |
| `patient.payments` + editor push: transplant and service yes, **medicine no** | yes | same | writer, unchanged (audit F12) |
| Transplant bad-procedure text | "…, or Beard Transplant" | comma list | route text wins |

**Expense**

| Check / side effect | Route | Core | Resolution |
|---|---|---|---|
| Back-date guard | yes | `runGuards` | `preflight` |
| Branch in `ALL_BRANCHES` | **no** (the model rejects it → 500) | no | left as is; see "Found" below |
| `writeDenied` / `accountDenied` | yes | yes | both call `booksDenied`; kept in the writer for `createExpenseWithSettlement` |
| Period lock, 423 | yes | `runGuards`; **missing** on `create-with-settlement` when no advance is applied | `preflight`; see behaviour change 2 |
| `furtherMode` required when paying a payable in cash, giver checks, expense type, vendor lookup, payable lookup / `settlementDenied` / cancelled / overpayment, `isSettlement`, external payable, `taxDetails`, vendor pointer | yes | same | writer |
| No-giver category list | local `NO_GIVER_CATEGORIES` | `EXPENSE_NO_GIVER_CATEGORIES` | local list deleted. **The two were identical** (same 7 values, same order) |
| `advanceSettlementIds` | not accepted | read from the payload | now a separate argument, so a request body can't set it |
| Runs inside a caller's DB session | no | yes | writer |

### Behaviour changes
1. When one request has **several** problems at once, a different one can be reported first. The request-level checks (branch, books, account, period lock) now run before the field checks, as the pack asks. A request with a single problem gets the same answer as before.
2. `expense/create-with-settlement` with **no** advance selected now honours the period lock (423). Before, it could write into a closed period, while the same request with an advance could not. The fix existed in one copy only, so it was kept (rule 4).
3. `/api/entries/create` (no UI caller) now applies the same branch and received-in-account checks as the routes.

### Verification
- **No database was used** (see Phase 0). Instead, the old and the new route handlers were run in one process over in-memory fake models, with the same requests and a frozen clock. Status, JSON, every save / create / stock update and the cache calls were compared. **135 requests, 0 differences**: each role, both books, back-dated, closed period, walk-in, external party, allocations, every payable case and every validation error. The same harness run against the pre-Phase 1 code reports 13 differences, so it does detect changes. The harness is not in the repo. Real Mongoose validation and post-save hooks were not exercised by it; every writer still saves through `Transactions.create` / `new Transactions().save()`, so the hooks are untouched.
- Response keys, success (201):

| Route | Keys |
|---|---|
| `transplant/create` | `success, message, data, updatedPatient` |
| `service/create` | `message, transactions, batchId, summary, updatedPatient` |
| `medicine/create` | `message, transactions, batchId, summary` |
| `expense/create` | `message, transaction` |

- `preflight.test.mjs` 6/6. The period lock is covered too, with its one query (`AccountPeriod.find`) replaced. Nothing skipped.
- Build pass · check:entity pass (320 files) · 0 lint errors in `src/` and `scripts/` · tests 64, 62 pass, the same 2 HR failures.
- Third-copy grep: `computeItemFinalAmount`, `recomputePatientPayments`, `validTransplantProcedures` and `NO_GIVER_CATEGORIES` no longer appear in any create route. `transplant/update` has its own procedure list and recompute (update logic, not in this phase).

### Found, not changed
- `payables/bulk/commit` uses `createPayable`, and `advances/[id]` uses `settleAdvanceAgainstPayable`. Neither calls the revenue or expense writers, unlike the pack's description.
- `expense/create` with an unknown or missing branch (a user on "All" who sends none) still ends in a 500 from the model instead of a 400. One line in `preflightExpense` would fix it. Say so if you want it.

## Phase 3 — Role and branch checks on transaction writes (issue 3)

**Files:** new `src/lib/transactionPermissions.js` (+ `.test.mjs`); `src/lib/branches.js` (`branchInScope`, re-exported by the helper); all 12 `transactions/{transplant,service,medicine,expense}/{create,update,delete}` routes; `transactions/get-by-id`; `entryCore/guards.js`; `src/lib/prpSessions.js` (three more fields on paid rows, so the button rule can see them); `DesktopTable`, `MobileTransactionCard`, `TransactionTable`, `PrpSessionsPage`; `docs/entity-separation/QUESTIONS.md` Q7.

### Limits checked against the UI and real usage
Read-only counts on the live database (all transactions and delete logs; no names):

| Limit for sales / reception / collab / stock | Evidence | Enforced |
|---|---|---|
| No `payableId` rows | 0 such rows ever created by these roles. The one screen that tries is the collab "Expense → Clinic Settlement" tab, and it can't get that far: `/api/payables/list` is admin-only, so its list is always empty. | yes |
| No `isSettlement` rows | 46 rows carry a collab user as creator, but the collab-case code creates them itself (`offset_settlement`), through a route outside this policy. 0 edited and 0 deleted by a scoped role. | yes |
| No reversal / reversed rows | 0 edited. Delete logs don't keep the flag, so deletes can't be checked. | yes |
| Expense payee VENDOR or MANUAL on create | 0 others ever created | yes |

### Behaviour changes
1. `surgery`, `counsellor`, `hr`, `hr-admin`, `owner` and any unknown role get 403 on all 12 routes. No screen of theirs calls these routes.
2. The scoped roles can only write to their own branch. **This will be noticed:** since 1 June, reception users created **10** rows on another branch than their own (e.g. Noida → Delhi 3, Mumbai → Delhi 3), and older edits moved 7 rows between branches. Those now get 403. The branch dropdown on their create page still lists every main branch (this pack changes no UI there).
3. The limits in the table above.
4. `get-by-id`: a "Collab" user can now open rows of any collab city. Before, they got 403 on every row, so **the collab edit page never loaded**. `super-admin` is no longer tied to a branch. Same 403 text.
5. `/api/entries/create` follows the same policy.
6. Edit and Delete buttons are hidden where the server would refuse. Back-dated rows still show them, because the back-date guard is a separate check.
7. A Ryan-only scoped user posting to Mumbai still gets 403, but with the own-branch message instead of the La Dolce one. Editing or deleting an other-books row by id still answers 404, because that check runs first.

### Verification
- `transactionPermissions.test.mjs` 6/6: role × action, Collab on Patna / Delhi, Delhi → Noida, settlement and reversed rows, payee types, and that all 12 routes plus `get-by-id` call the helper.
- Old-vs-new create comparison from Phase 2: 135 requests, 4 differences, all of them change 7 above.
- Build pass · check:entity pass (322 files) · 0 lint errors in `src/` and `scripts/` · tests 70, 68 pass, the same 2 HR failures.

### Questions
- **Collab "Clinic Settlement" tab:** it has never worked for collab users (see the table). Remove the tab, or open the payables list and settlement to collab?
- **PRP page:** `POST /api/reception/prp` and `/api/collab/prp` also create a paid SERVICE transaction. They have no role check or period lock and aren't among the 12 routes, so they're unchanged. Should they follow this policy?

## Phase 4 — WhatsApp approval respects the books (issue 4)

**Files:** `src/lib/whatsapp.js` (+ new `.test.mjs`); `src/app/api/whatsapp/webhook/route.js`; `docs/entity-separation/{QUESTIONS,COVERAGE}.md` (Q5 resolved).

### Env to set in Vercel
| Variable | Books | Needed? |
|---|---|---|
| `ADMIN_WHATSAPP_NUMBERS` | Ryan Medihub | already set, keep |
| `ADMIN_WHATSAPP_NUMBERS_LADOLCE` | La Dolce | optional; without it (or `_ALL`) **nobody can approve a Mumbai expense by WhatsApp** |
| `ADMIN_WHATSAPP_NUMBERS_ALL` | both | optional |

Comma-separated, same format as today. Not added to `.env` or `.env.example`.

### Behaviour changes
1. A number can only approve or reject expenses of its own books. Otherwise it gets "This expense belongs to La Dolce's books. Your number can't approve it."
2. The existing numbers are now Ryan-only. Until a La Dolce or `_ALL` number is set, they can't action Mumbai expenses dated from 1 Dec 2026. Earlier Mumbai expenses count as Ryan's.
3. Approving in a closed period is refused with the lock's reason. Rejecting is still allowed.
4. The finance and owner caches are cleared after an approval or rejection. Before, reports could stay stale.
5. Only the other approvers of the same books are told about the decision. A number listed twice gets one message.

### Verification
- Approval requests still aren't sent by any create route; only the sending function was updated, as asked.
- `connectDB()` runs before the handler, and `db.js` loads the legacy-settlement ids there, so `entityOfRow` sees them.
- `checkPeriodLock` gets the whole expense, not just account, date and branch, so a payment on a pre-cutover Mumbai payable is checked against Ryan's periods.
- `whatsapp.test.mjs` 4/4. The webhook route was also run with signed requests over a fake database and a fake WhatsApp API (nothing sent): unknown number, right and wrong books both ways, `_ALL` number, pre-cutover Mumbai, locked approve and reject, already actioned, two approvers at once. All 11 as specified. The vendor link on approval is unchanged and was not exercised.
- Build pass · check:entity pass (323 files) · 0 lint errors in `src/` and `scripts/` · tests 74, 72 pass, the same 2 HR failures.

## Phase 5 — One page instead of role copies (issue 2)

### 5a — `transactions/create`: reception, sales, stocks, collab
**Files:** new `src/components/transactions/TransactionCreatePage.jsx` (from the reception copy); the four `page.js` files are wrappers of 8–20 lines. Admin stays separate.

| Difference (vs reception) | Where | Now |
|---|---|---|
| Sidebar, list URL after save | all | props `Sidebar`, `basePath` |
| Incentive tab: patient + target switcher vs patient form only | reception vs sales, stocks, collab | prop `IncentiveForm` (default: patient form) |
| Branch dropdown: main vs collab cities; initial branch "Delhi" vs empty | collab | props `branchOptions`, `defaultBranch` |
| Extra "Collab Case" tab with its card and success message | collab | prop `CaseForm` |
| "Expense" tab shows "Settlement" and the clinic panel; vendors aren't fetched | collab | prop `SettlementPanel` |
| **Fix in some copies:** a branch the user picked isn't overwritten when the session arrives late | collab only | kept for all |
| **Fix in some copies:** forms follow the user's own branch once the session loads | missing in stocks | kept for all |
| **Fix in some copies:** medicine "including package" needs no payment id | missing in stocks | kept for all |
| Line breaks, unused imports | — | dropped, no effect |

**Behaviour changes:** stocks gets the last three fixes; reception and sales get the first of them. Everything else (fields, order, texts, validation, payloads, redirects) is the same code.

**Checks:** build pass · check:entity pass · 0 lint errors in `src/` · tests unchanged (same 2 HR failures) · `fetch(`, `useState` and `handleSave` no longer appear in the four page files.

### 5b — `transactions/edit/[id]`: reception, sales, stocks, collab (+ audit F1)
**Files:** new `src/components/transactions/TransactionEditPage.jsx`; new `src/lib/expenseGiver.js` (+ `.test.mjs`); four wrappers; admin edit page and `expense/update/route.js` (F1 only).

| Difference (vs reception) | Where | Now |
|---|---|---|
| Sidebar | all | prop |
| Branch dropdown, and the fallback when a row has no branch: "Delhi" vs empty | collab | props `branchOptions`, `defaultBranch` |
| `handleMedicineSelect` (never called) | reception | dropped |
| **Fix in some copies:** old rows with no category and an uppercase procedure (ALOPECIA, CANACOT, MESOTHERAPY, HEADWASH) open on the Service tab | missing in stocks | kept for all |

**Audit F1, still present, now fixed.** Opening and saving an expense paid to an employee or a patient turned the payee into a typed name and dropped its link. Now an untouched payee keeps its type and `refId`, on the shared page, the admin page and in the route. Changing the payee works as before.

**Behaviour changes:** the F1 fix (reception, sales, stocks, collab, admin); stocks gets the uppercase-procedure fix.

**Found:** the edit history shows **103** expenses that already lost their employee or patient link this way, and all 103 are still unlinked (read-only count). Reports by employee miss them. The history keeps the old type and the name, not the id, so a repair script would have to match by name and needs your review. Not done.

**Checks:** build pass · check:entity pass · 0 lint errors · `expenseGiver.test.mjs` 2/2 · tests 76, 74 pass, the same 2 HR failures. The route's one-line `refId` change was not run against a database.

> **Lint note (applies to the whole report):** the project's ESLint setup skips `.jsx` files, so `npm run lint` says nothing about most components. From 5a on I also check every `.jsx` file this pack touches, earlier phases included, with a separate config (undefined names, hook rules, duplicate keys): 0 errors. You may want to add `.jsx` to `eslint.config.mjs`; it will likely surface old warnings.

### 5c — `patients/[id]`: reception, collab, surgery
**Files:** new `src/components/patients/PatientDetailPage.jsx`; three wrappers. Admin stays separate.

| Difference (vs reception) | Where | Now |
|---|---|---|
| Sidebar, links | all | props `Sidebar`, `basePath` |
| Two "Consultation Form" links | not on surgery (it has no such page) | prop `consultationForm={false}` |
| **Fix in some copies:** the sessions table (screen and PDF) has a Type column | surgery called every session "PRP Session n", GFC and Mesotherapy too | kept for all |

**Behaviour change:** surgery's patient page and PDF now show the session type, with the headings reception already has ("PRP / GFC / Mesotherapy Sessions").

**Checks:** build pass · check:entity pass · 0 lint errors (`.jsx` included) · tests 76, 74 pass, the same 2 HR failures · old page files are wrappers only.

### 5d — `patients/edit/[id]`: reception, collab
**Files:** new `src/components/patients/PatientEditPage.jsx`; two wrappers.

Only two differences: the sidebar, and the branch list in two dropdowns (patient branch and payment rows). Both are props. The hard-coded lists held the same cities in the same order as `MAIN_BRANCHES` / `COLLAB_BRANCHES`, so those constants are used now. **No behaviour change.**

**Checks:** build pass · check:entity pass · 0 lint errors (`.jsx` included) · tests 76, 74 pass, the same 2 HR failures · old page files are wrappers only.

### 5e — `add-patient`: reception, collab
**Files:** new `src/components/patients/AddPatientPage.jsx`; two wrappers. Surgery's form is a different, shorter one and stays separate.

Two differences, both props: the sidebar and the branch list (same cities, same order as the constants). **No behaviour change.**

**Checks:** build pass · check:entity pass · 0 lint errors (`.jsx` included) · tests 76, 74 pass, the same 2 HR failures · old page files are wrappers only.

### 5f — `book-consult`: reception, collab
**Files:** new `src/components/patients/BookConsultPage.jsx`; two wrappers.

| Difference | Now |
|---|---|
| Sidebar, branch list | props |
| "Referred By (Agent)" is a plain select on reception, a searchable one on collab | prop `agentFieldType`, each role keeps its own |

**No behaviour change.** The public `src/app/book-consult/page.jsx` (281 lines) is **not** a copy: it has its own fields (Purpose of Visit, Interested Technique, Expected Budget) and no sidebar. Left alone.

**Checks:** build pass · check:entity pass · 0 lint errors (`.jsx` included) · tests 76, 74 pass, the same 2 HR failures · old page files are wrappers only.

### 5g — `patients/[id]/consultation-form`: reception, collab
**Files:** new `src/components/patients/ConsultationFormPage.jsx`; two wrappers. The copies differed only in the back link, now the `basePath` prop. **No behaviour change.**

**Checks:** build pass · check:entity pass · 0 lint errors (`.jsx` included) · tests 76, 74 pass, the same 2 HR failures · old page files are wrappers only.

## Summary

12 phase commits on `main`, not pushed. About 13,000 fewer lines in `src/`.

| Phase | What changed |
|---|---|
| 1 | Transplant payments use one rounded amount everywhere |
| 2 | The four create routes call the `entryCore` writers; request checks live once, in `preflight.js` |
| 3 | Role, branch and row-kind checks on all 12 transaction write routes; buttons follow the same rule |
| 4 | WhatsApp approvers belong to a set of books; approval honours the period lock and clears caches |
| 5a–5b | One create page and one edit page for reception, sales, stocks and collab |
| 5c–5g | One page each for patient detail, patient edit, add patient, book consult and consultation form |

### Every intentional behaviour change
1. Transplant amounts keep their paise on the transaction (Phase 1). An amount that isn't a positive number is a 400.
2. A request with several faults may report a different one first (Phase 2).
3. An expense saved through `create-with-settlement` with no advance selected can't go into a closed period (Phase 2).
4. `/api/entries/create` applies the same checks as the create routes (Phases 2 and 3; no screen uses it).
5. Surgery, counsellor, hr, hr-admin, owner and unknown roles can't create, edit or delete transactions (Phase 3).
6. Sales, reception, collab and stock: own branch only. No settlements or reversals. New expenses only to a vendor or a typed name (Phase 3).
7. Collab can open and edit transactions of any collab city; before, the edit page never loaded for them (Phase 3).
8. Edit and Delete are hidden where the server would refuse (Phase 3).
9. WhatsApp: own books only, no approval in a closed period, caches cleared, decisions sent only to approvers of those books (Phase 4).
10. An employee or patient payee survives an expense edit, admin page included (Phase 5b).
11. Create page: a branch you picked isn't overwritten by a late session load (reception, sales, stocks). Stocks also follows the user's own branch and asks for no payment id on "including package" (Phase 5a).
12. Stocks edit page opens old uppercase procedures on the Service tab (Phase 5b).
13. Surgery's patient page and PDF show the session type (Phase 5c).

### Env to set in Vercel
`ADMIN_WHATSAPP_NUMBERS_LADOLCE` and/or `ADMIN_WHATSAPP_NUMBERS_ALL`, **before deploying** if anyone approves Mumbai expenses by WhatsApp. `ADMIN_WHATSAPP_NUMBERS` stays as it is (now Ryan only).

### Open questions
1. **7 patients with a paise difference** (ids in Phase 1): correct them, and on which side?
2. **103 expenses that lost their employee or patient link** (Phase 5b): write a name-matching repair script for you to review?
3. **Reception entering for another branch** is now refused. It happened 10 times since 1 June. Is that right, or should reception be allowed? Their create page still lists all main branches.
4. **Collab "Settlement" tab** has never worked for collab users (Phase 3): remove it, or give collab access to its payables?
5. **The PRP page's own routes** create paid transactions without the new role check or a period lock (Phase 3): bring them under the same policy?
6. **`.jsx` files aren't linted** by `npm run lint` (note in 5b): turn it on?
7. `expense/create` with a missing or unknown branch is still a 500 instead of a 400 (Phase 2): fix?

### Not verified
- No write was tested against a real database: there is no staging copy, and the live one is off limits. Create routes and the webhook ran over in-memory fakes. Update and delete routes got the permission check but weren't run.
- No page was opened in a browser (login needed). Hence the checklist.
- 2 HR unit tests fail, as they did before Phase 0.

### Click-through checklist
Use a staging copy or test entries you can delete. The expected branch list is *main* (Delhi, Mumbai, Hyderabad, Noida, Gurgaon) or *collab* (19 cities, Patna to Dehradun).

**Create transaction**

| Role | URL | Check |
|---|---|---|
| reception | `/reception/transactions/create` | 1. Branch starts on your own, list is *main*. 2. Save a transplant with no amount → "Please enter amount". 3. Save a service → goes to `/reception/transactions`. 4. Another branch → "own branch" error. 5. Incentive tab has Patient and Target. |
| sales | `/sales/transactions/create` | 1. List is *main*. 2. Save an expense to a vendor → goes to `/sales/transactions`. 3. UPI without an id → "Please add transaction id". 4. Incentive tab is the patient form only. |
| stocks | `/stocks/transactions/create` | 1. Branch is your own. 2. Medicine sale → stock goes down, goes to `/stocks/transactions`. 3. "Including package" saves without a payment id. 4. Incentive tab is the patient form only. |
| collab | `/collab/transactions/create` | 1. Branch is empty, list is *collab*. 2. Save a transplant for Patna → goes to `/collab/transactions`. 3. Collab Case tab: save one, read the payable / receivable message. 4. Settlement tab opens (its list stays empty, see question 4). |

**Edit transaction** (open with the pencil in the list)

| Role | URL | Check |
|---|---|---|
| reception, sales, stocks | `/<role>/transactions/edit/<id>` | 1. Form is filled on the right tab. 2. Change the remarks, save → back to the list. 3. Clear the amount → error. 4. Branch list is *main*. |
| collab | `/collab/transactions/edit/<id>` | 1. It loads (it never did before). 2. Save a remark. 3. Branch list is *collab*. |
| admin | `/admin/transactions/edit/<id>` | 1. Expense to an employee: change only the remarks, save, reopen → still linked to the employee in the Day Book. 2. Change the payee name → saved as typed. |

**Transactions list**

| Role | URL | Check |
|---|---|---|
| collab | `/collab/transactions` | Settlement rows have no Edit or Delete; normal rows do. |
| reception | `/reception/transactions`, `/reception/prp` | Own rows can be edited and deleted. Deleting a paid session works. |
| admin | `/admin/transactions` | Edit and Delete on every row. |

**Patients**

| Role | URL | Check |
|---|---|---|
| reception, collab | `/<role>/patients/<id>` | 1. It loads with sessions and documents. 2. Edit button → edit page. 3. Both Consultation Form links open. 4. PDF export works. |
| surgery | `/surgery/patients/<id>` | 1. It loads. 2. **No** Consultation Form links. 3. Sessions show a Type column, on screen and in the PDF. |
| reception, collab | `/<role>/patients/edit/<id>` | 1. Fields are filled. 2. Save a small change. 3. Leave a required field empty → error. 4. Branch list is *main* / *collab*, also in the payment rows. |
| reception, collab | `/<role>/add-patient` | 1. Walk through the 6 steps. 2. Missing detail → jumps to that step with a message. 3. Save → success, form resets. 4. Branch list. |
| reception, collab | `/<role>/book-consult` | 1. Save a booking. 2. Missing name or phone → error. 3. Agent field: plain list on reception, searchable on collab. 4. Branch list. |
| reception, collab | `/<role>/patients/<id>/consultation-form` | 1. Filled with the patient's details and clinic logo. 2. Back link → that patient. 3. Print preview looks right. |

**WhatsApp:** approve one Ryan expense from a Ryan number, then tap the same button again → "already been actioned".
