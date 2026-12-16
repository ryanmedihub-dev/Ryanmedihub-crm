# Entity separation — write-path coverage (Phase 2)

Every finance **write** path from the Phase 0 inventory, plus the extra writers found while doing Phase 2. Helpers are in `src/lib/entityContext.js`:

- `writeDenied(session, branch)`: 403 when a fixed-entity user writes a branch of the other books. super-admin and owner pass.
- `canAccessBranch(session, branch)`: false makes the route return its own **404** for an existing document of the other books.
- `settlementDenied(session, { docBranch, entryBranch })`: one entry linked to an existing document. Returns 404 (doc invisible), 403 (entry branch not writable) or **400** (the two sit in different books; applies to super-admin too).

Checks: `node --env-file=.env --import ./scripts/entity/alias-loader.mjs scripts/entity/phase2-write-checks.mjs`

## Central paths

| File | Guarded how |
|---|---|
| `lib/entryCore/preflight.js` | The shared request checks: `booksDenied` (`writeDenied` 403, `accountDenied` 400), branch, back-date, period lock. Run by the four `transactions/*/create` routes, `runGuards` and `createExpenseWithSettlement`. |
| `lib/entryCore/guards.js` → `runGuards` (`/api/entries/create`) | Via `preflight.js`. Transaction types run the same preflight as the create routes; other types check `draft.branch \|\| session branch`. Every `collab.*` type is checked as a collab city (Ryan), so La Dolce gets 403. |
| `lib/entryCore/createExpense.js` | `booksDenied` (`preflight.js`) on the branch and account. With `payableId`, `settlementDenied` against the payable. |
| `lib/entryCore/createExpenseWithSettlement.js` | `settlementDenied` against the payable. Every advance must be visible (404) and in the payable's books (400). |
| `lib/entryCore/settleAdvanceAgainstPayable.js` | Advance visible (404). `settlementDenied` payable ↔ advance. `unsettle…` is guarded by its routes. |
| `lib/entryCore/settleReceivable.js` | `settlementDenied` receivable ↔ receipt branch. |
| `lib/entryCore/createPayable.js` | `writeDenied` (also covers `payables/bulk/commit` per row). |
| `lib/entryCore/createContra.js` | `writeDenied` on the transfer branch (none = Ryan). Loan settlement: `settlementDenied` against the source txn. `TODO(phase4)` account check. |
| `lib/receivableAllocation.js` | Auto / manual allocation only offers open receivables of the **same books** as the sale's branch (new `branch` arg, passed by all 5 callers). |
| `lib/incentiveDerivation.js` → `findOrCreateIncentivePayable` | The incentive payable lookup is scoped to the incentive branch's books, so a Mumbai incentive never folds into a Ryan payable (see Q3). |
| `lib/cascadeIntegrity.js` → `checkCascadeOnDelete(txn, s, authSession)` | Blocked (409, existing `cascadeBlocked` shape) when a fixed user's delete would cancel a linked doc in the other books. The 4 delete routes pass the session. |
| `lib/uploads/validatePipeline.js` | `runValidatePipeline(rows, { session })`: a row with an un-writable branch gets a row-level error; other rows still validate. |
| `lib/employees/mergeEngine.js` → `otherEntityFinanceRefs` | Merge (by duplicate's refs) and revert (by touched doc ids) return 409 for a fixed user when other-books finance docs would be re-pointed. |

## Routes

| Route | Guarded how |
|---|---|
| `transactions/transplant/create` | Adapter: `preflightRevenue` (`writeDenied` 403, `accountDenied` 400), then `createTransplant`; allocation same-books |
| `transactions/service/create` | same, then `createService` |
| `transactions/medicine/create` | same, then `createMedicine` |
| `transactions/expense/create` | Adapter: `preflightExpense` 403 / 400, then `createExpense`; `payableId` → `settlementDenied` |
| `transactions/expense/create-with-settlement` | via `createExpenseWithSettlement` / `createExpense` |
| `transactions/{transplant,service,medicine,expense}/update` | existing doc `canAccessBranch` → 404; `writeDenied(newBranch \|\| existing.branch)` → 403; service / medicine `receivableId` relink → `settlementDenied` |
| `transactions/{transplant,service,medicine,expense}/delete` | `canAccessBranch` → 404 (medicine batch: every txn in the batch); cascade check with session |
| `transactions/[id]/reverse` (GET, POST) | source txn `canAccessBranch` → 404 before the reversal (reversal rows copy the source branch) |
| `transactions/[id]/cancel-loan` (GET, POST) | same |
| `payables/create` | `writeDenied` 403 |
| `payables/[id]` (GET, PATCH, DELETE) | `canAccessBranch` → 404. PATCH can't change branch. |
| `payables/bulk/validate`, `payables/bulk/commit` | pipeline row errors + `createPayable` `writeDenied` |
| `payables/bulk/[batchId]/revert` | 404 unless every payable in the batch is accessible |
| `receivables/create` | `writeDenied` 403 |
| `receivables/[id]` (GET, PATCH, DELETE) | `canAccessBranch` → 404 |
| `receivables/[id]/receipt` | receivable `canAccessBranch` → 404 (before the overpayment check, so outstanding isn't leaked); `settlementDenied` |
| `advances/create` | `writeDenied` 403; recovery against an existing receivable → 404 / `settlementDenied` |
| `advances/[id]` (GET, PATCH, PUT, DELETE) | `loadOr404(id, session)` → 404; PUT branch change → `writeDenied`; settle via `settleAdvanceAgainstPayable` |
| `borrowings/create` | `writeDenied` 403; repayment against an existing payable → 404 / `settlementDenied` |
| `borrowings/[id]` (GET, PATCH, PUT, DELETE) | `loadOr404(id, session)` → 404; PUT branch change → `writeDenied`; PATCH settle-receivable → `settlementDenied` |
| `account-transfers/create` | `writeDenied` 403 (none = Ryan); loan settlement → source txn 404 / `settlementDenied`; `TODO(phase4)` |
| `account-transfers/[id]` (PUT, PATCH, DELETE) | `loadOr404(id, session)` → 404; PUT branch change → `writeDenied` |
| `suspense` (POST) | `writeDenied` 403 |
| `suspense/[id]` (PUT, PATCH, DELETE) | `canAccessBranch` → 404; PUT branch change → `writeDenied`; resolve-against-txn: txn visible + same books (400) |
| `collab-settlement/cases/create` | `writeDenied(collab city)` → 403 for La Dolce |
| `collab-settlement/cases/[id]` (PATCH, DELETE) | same |
| `collab-settlement/cases/[id]/collection` | same |
| `collab-settlement/settlements/create` | same |
| `collab-settlement/settlements/[id]` (DELETE) | same |
| `incentives` (patient incentive) | `writeDenied(branch)` 403 |
| `patients/[id]/incentives` | `writeDenied(branch \|\| patient's branch)` 403 (same resolution as `recordPatientIncentive`) |
| `incentives/target` | `writeDenied(branch)` 403 |
| `reception/prp` (POST, PATCH) | `writeDenied` on the PRP service-transaction branch |
| `collab/prp` (POST, PATCH) | same |
| `employees/merge`, `employees/merge/[mergeId]/revert` | `otherEntityFinanceRefs` → 409 |

## Exempt (with reason)

| Route / file | Reason |
|---|---|
| `patients/delete` | super-admin only (multi-entity, so it always passes). Pre-2026 cleanup across all books by design. |
| `patients/update` | No finance write; it only populates `payments.transactions` for the response (read-side, Phase 3 / D7). |
| `employees/delete/[id]` | Never cascades: deletion is refused while **any** finance reference exists (both books counted). |
| `reception/prp` DELETE | Removes a PRP session from the patient record only; no transaction write. |
| `master-data/routing`, `master-data/routing/[id]` | super-admin / owner only (multi-entity). Account / method entity tags are Phase 4. |
| `close-book/close`, `close-book/reopen`, `close-book/opening-balance` | Period lock / close book per entity is Phase 4. |
| `whatsapp/webhook` | No user session: the sender's books come from the env-configured number lists (`entitiesForNumber`) and must match `entityOfRow(expense)`. Approving also checks the period lock. It only flips `approvalStatus` on an existing pending expense. See Q5. |
| `employees/[id]/incentives`, `stocks/audit`, `admin/reports` | Read-only (Phase 3). Phase 0 marked them "Both" by grep, but they don't write finance docs. |
| `owner/marketing/campaign-leads/*` | `UploadBatch` here is a lead-import log, not finance. |
| `lib/entryCore/createRevenue` | Reached through the `transactions/{transplant,service,medicine}/create` routes and `runGuards`, which both run `preflight.js` first. |
| `lib/entryCore/createAdvance/createBorrowing/createReceivable/createSuspense/createCollab*` | Only reached through `runGuards` (`/api/entries/create`); the legacy routes have their own guards above. |
| `lib/muskanCommission.js`, `lib/externalPartyDerivation.js`, `lib/reverseTransaction.js` | Derived documents copy the triggering transaction's branch, so they're always in the same books as a write that was already guarded. |


---

# Phase 3 — read-path coverage

Gate: `npm run check:entity` (`scripts/entity/check-coverage.mjs`). It fails when an API route / lib imports a finance model or aggregation lib without going through `lib/entities` / `lib/entityContext`, threading an `entity` option, using `{ finance: true }`, or carrying an `// entity: exempt — <reason>` comment.

Baseline: `scripts/entity/phase3-baseline.mjs --compare <worktree of the Phase 2 commit>`. For this month, last month and the last 12 months it checks RYAN + LADOLCE = ALL, and ALL (new code) = ALL (pre-phase code run seconds apart). The figures checked are revenue by category, branch profitability, expenses, payables and receivables opening / raised / settled / closing, cash-flow in / out, and every account's opening / movement / settled / closing. Route spot check: `scripts/entity/phase3-route-checks.mjs` (transactions list + admin dashboard drill-down per entity).

## How the active entity reaches every route

The NextAuth `session` callback sets `session.user.activeEntity` on every `getServerSession()`. Fixed users get their own entity; super-admin / owner get the `crm_entity` cookie, default ALL. So routes kept their existing session getter and read the books via `sessionEntity(session)`. `getScopedSession()` still exists and uses the same rule.

## Shared libs (each takes `entity`, default `"ALL"` inside the lib only)

| Lib | Where the filter applies |
|---|---|
| `lib/accountBalances.js` | every `build*Match` (balance, contra, suspense, borrowing, advance), so also every `$unionWith` / ledger union sub-pipeline; `compute*Movements`, `computeNetMovement`, `getOpeningBalance(s)`, `getAccountBalance`; per-branch seed anchors narrowed to the entity, company-level anchors only for ALL (Phase 4) |
| `lib/accountRollup.js` | passes `entity` to all of the above |
| `lib/payableAggregation.js`, `lib/receivableAggregation.js` | grouped stages' first `$match` |
| `lib/cashFlowAggregation.js` | `buildCashBasisMatch` (grouped + leaf) |
| `lib/accountPeriods.js` | `computeMovements` / `computePeriodFigures` take `entity` (used by Phase 4) |
| `lib/receivableAllocation.js` | `fetchOpenReceivablesForPatient(…, branch, entity)` |
| `lib/owner/metrics/finance.js` | `getBranchProfitability`, `getFinanceTrend`, `getExpenseSummary` |
| `lib/owner/metrics/patients.js` | cash-received figure only (patient counts stay shared) |
| `lib/owner/employeeReportQuery.js`, `lib/owner/employeeDetailQuery.js`, `lib/owner/metrics/employees.js` | salary / incentive payables (`buildCompensationMetrics`); agent metrics exempt |
| `lib/sanya/tools.js` (+ engine, route) | owner's active entity is passed as `ctx.entity` to every finance tool |
| `lib/ai/features/finance.js` | calls the finance route handlers in-process, so it inherits their scoping |

Inner `$lookup`s that join by document id (a payable's payments, a receivable's receipts, advance settlements) are not filtered separately. The outer document is already in the active books, and the DB has 0 cross-entity links (checked 2026-12-02). Phase 2's `settlementDenied` stops new ones (see Q9).

## Routes

| Route(s) | How |
|---|---|
| `payables/{list,grouped,summary}`, `receivables/{list,grouped,summary,open}` | `scopedMerge` / `mergeBranchFilter(entity, …)` on every `$match`; grouped stages get `entity`; level-4 payment rows too |
| `advances/{list,grouped,open-for-party}`, `borrowings/{list,grouped}` | same |
| `account-transfers/{list,balances}`, `suspense` (GET), `receipts-payments/reconciliation` | same / `entity` into balance helpers |
| `payments/grouped`, `receipts/grouped`, `sales/transactions`, `collab/prp` | `resolveBranchFilter` / `resolveBranchScope` with `{ finance: true }` |
| `close-book/{overview,ledger,pnl,balance-sheet,cash-flow,accounts}` | `entity` into every lib call and inline `$match` |
| `close-book/opening-balance` (GET) | branch seeds of the active books; company seeds only for ALL |
| `transactions/{get-all,get-data}` | `scopedMerge` on the query |
| `transactions/get-by-id`, `transactions/invoice-data`, `payables/[id]`, `receivables/[id]`, `advances/[id]`, `borrowings/[id]`, `account-transfers/[id]`, `suspense/[id]` | `canAccessBranch` (now active-entity aware) → 404 |
| `admin/dashboard` (+ cache key `entity`), `admin/dashboard/drilldown`, `admin/expense-by-head`, `admin/sales-summary`, `admin/logs` (+ cache key) | entity merged into every transaction / obligation / balance match |
| `admin/patient-data`, `owner/patients/[id]` | populate of `payments.transactions` restricted to the active books (patient stays shared) |
| `admin/reports` | every finance report: revenue, expenses, transactions, outstanding (txn part), payment collection, procedure revenue, payables / receivables all, party net balance, suspense, contra, day book, incentives, branch comparison / revenue. Patient reports untouched |
| `super-admin/{dashboard,reports,logs}`, `super-admin/performance` (company totals) | entity merged; agent rows exempt |
| `owner/dashboard`, `owner/finance/{expenses,salary-incentive,trend,branch-profitability}`, `owner/patients/overview`, `owner/employees/{overview,[id],*}`, `owner/ai/sanya` | entity into libs / matches |
| `reception/dashboard`, `sales/dashboard`, `collab/dashboard`, `reception/prp` | revenue matches merged |
| `employees/finance-summary`, `employees/[id]/incentives`, `stocks/audit` | payables / advances / incentive rows / sale txns merged |
| `collab-settlement/{balances,cases,settlements}` | `clinic` merged; all collab clinics are Ryan, so a La Dolce view returns empty |
| `sales/performance` | company revenue totals merged; per-agent revenue exempt |

## Exempt on purpose (Phase 3)

| File | Reason |
|---|---|
| `sales/performance` (per-agent rows), `super-admin/performance` (agent perf), `sales/get-patients`, `lib/owner/employeeReportQuery.js` `buildAgentMetrics` | agent performance is cross-entity (README) |
| `incentives/target`, `lib/incentiveDerivation.js`, `lib/muskanCommission.js` | incentive calculations are HR data. Writes are guarded (Phase 2), and the incentive payable lookup is per books (Q3) |
| `admin/reports/filters` | distinct dropdown labels only |
| `patients/update` | populate on a document that is saved back; filtering would drop other-books payment refs |
| `*/dashboard` "patients with payments" counts | patient metrics (shared) |
| everything listed with `// entity: exempt —` in code | reason on the comment line |


---

# Phase 4 — accounts, payment methods, close book, period lock

Checks: `scripts/entity/phase4-checks.mjs`. It disables every Mongoose write in its process and serves closed periods from memory, so it is safe on the live DB. Baseline still RYAN + LADOLCE = ALL, and ALL = Phase 3 code (`phase3-baseline.mjs --compare`).

## Books of accounts / methods

| Piece | What |
|---|---|
| `models/MasterData.js` | `entity: RYAN \| LADOLCE \| SHARED \| null` (ACCOUNT / PAYMENT_METHOD) |
| `constants/bankRouting.js` `ACCOUNT_ENTITY`, `constants/paymentMethods.js` `METHOD_ENTITY` | defaults for rows with no entity (same values the Phase 6 migration writes): Mumbai Receipts → LADOLCE; Bajaj / Fibe Loan → SHARED; other accounts → RYAN. Bank-transfer methods → RYAN; every generic method → SHARED |
| `lib/entities.js` | `accountEntityTag`, `methodEntityTag`, `tagUsableBy` (pure, client-safe) |
| `lib/masterData` | `accountEntitySync`, `methodEntitySync`, `accountsForEntity(Sync)`, `methodsForEntitySync`, `methodsForEntity` (lists.js); `accountsSync()` still returns every account |
| `/api/master-data/lists` + `useMasterData` | `accountEntity` / `methodEntity` maps; `accountsFor(branch)`, `accountsForEntity(entity)`, `getMethodOptions(cat, { branch })` |
| `/admin/settings/master-data` | "Books" select on Account and Payment-method rows (API is super-admin / owner only). Changes logged in the row log + `MasterDataAudit`. New rows default to the creator's active books (Combined → Ryan) |
| `lib/masterData/guardrails.js` `computeEntityConflict` | retagging is refused (409 + counts) while the other books' branches already use the value |

## Where accounts are enforced

- **Forms filter by the selected branch's books:** `BankRoutingFields`, `MethodField` (so `TransactionFieldSet`, `RevenueSection`, `DirectExpenseSection`), the admin create page's expense method / account, `ContraEntryForm`, `SuspenseEntryForm`, `RecordAdvanceModal`, `RecordBorrowingModal`, `EditAdvanceModal`, `EditBorrowingModal`, `LoanSettlementModal`. A default routed to the other books' account is left blank. Collab forms keep static lists (collab is Ryan only).
- **Server, `accountDenied(account, branch)` → 400** "HDFC Skin is a Ryan Medihub account; this entry belongs to La Dolce.":
  - `runGuards`
  - legacy `transactions/{transplant,service,medicine,expense}/create`
  - `createExpense`, `settleReceivable`, `receivables/[id]/receipt`
  - `advances/create`, `borrowings/create`, `suspense` POST
  - `account-transfers/create` + `createContra` (both sides; the `TODO(phase4)` markers are removed)
- **Edits** (`transactions/*/update`, `advances/[id]`, `borrowings/[id]`, `suspense/[id]`, `account-transfers/[id]` PUT): re-checked only when the account or branch changes (`accountChangeDenied`), so already mis-routed legacy rows (D2) stay editable.
- **Bank routing** (`master-data/routing`, `routing/[id]`): a rule may only route into its branch's books or a SHARED account. The literal Mumbai defaults are verified in phase4-checks.
- **Shared-account balances** always use the Phase 3 entity branch filter: Combined shows the combined balance, RYAN / LADOLCE their share.

## Close book & period lock per books

| Piece | What |
|---|---|
| `models/AccountPeriod.js` | `entity: RYAN \| LADOLCE` (default RYAN). Declares unique `{account, entity, branch, periodStart, periodEnd}` + `{account, entity, branch, isClosed, periodEnd}`; the DB index swap is Phase 6. `periodEntityMatch(entity)` treats rows without an entity as RYAN |
| `lib/accountBalances.js` | company-level closes / seeds are per books; the Combined opening = RYAN opening + LADOLCE opening |
| `lib/accountPeriods.js` | `computePeriodFigures(…, entity)`, `recomputeChain({ …, entity })` |
| `close-book/close`, `reopen`, `opening-balance` | books = `closeBookEntity(session)`: fixed users → own; super-admin / owner → switcher; **Combined → 400** "Choose Ryan Medihub or La Dolce to close books". Accounts = `accountsForEntitySync(entity)`; every AccountPeriod query / insert carries `entity`; a branch opening must belong to those books |
| `/admin/close-book` | "Closing La Dolce books" / Combined read-only line; Close / Close All hidden in Combined; account pickers use the books' accounts |
| `lib/periodLock.js` | `checkPeriodLock({ furtherMode, date, branch }, next)` locks per `entityOfBranch(branch)`. An edit into another branch checks the target books too. A missing `branch` means either books' close blocks (conservative). "All accounts closed" counts that books' accounts. `loadClosedPeriodSnapshot(entity?)`, `blockReasonFromSnapshot(…, entity)` |
| callers | all ~20 object-literal callers now pass the branch. The grouped routes' lock badges use the viewed entity (Combined = either books) |
| **Audit F2** | fixed: the four legacy create routes call `checkPeriodLock` (423, `periodLocked: true`) |


---

# Phase 5 — UI

| Piece | What |
|---|---|
| `components/EntitySwitcher.jsx` | `EntitySwitcher`: segmented **Ryan Medihub \| La Dolce \| Combined** (FilterBar `Segmented`, `role="radiogroup"`, `aria-label="Books"`), only for super-admin / owner. It writes the `crm_entity` cookie (`path=/; max-age=1y; SameSite=Lax`) and then reloads the page. The initial value comes from the cookie (missing → Combined). Labels shorten to Ryan / LDC / All below `md`. `EntityBadge`: neutral `Badge` with a fixed user's books |
| `Sidebars/AppSidebar.jsx` | the badge sits after the breadcrumb and the switcher left of page search. Brand reads "La Dolce" for a fixed La Dolce user ("RyanCRM" otherwise, same mark). Items marked `ryanOnly` are hidden while La Dolce's books are on screen (fixed La Dolce user, or the switcher on La Dolce) |
| `owner/OwnerTopbar.js` | switcher first in the top actions |
| Excel exports | `exportWorkbook` (all finance exports incl. `lib/finance/*Export.js`, payments, receipts, vendors, staff finance, entries report) plus the direct writers (close book, contra, suspense, dashboard drill-down, admin reports) put the books in the file name (`…_LaDolce.xlsx`, `…_RyanMedihub.xlsx`, `…_Combined.xlsx`) and a first row "Books: La Dolce" / "Books: Combined (Ryan Medihub + La Dolce)". Currency formatting and autofilter shifted by one row. The stock export opts out (`books: false`, shared data) |
| User management | `/super-admin/manage-users` (its own `UserModal`) and `components/UserFormModal.jsx` (currently unused) get a **Books** field. Super-admin / owner show read-only "All books". It defaults from the branch (Mumbai → La Dolce, otherwise Ryan); invalid combinations are disabled; a hint says changes apply within 5 minutes. A "Books" column is added to the list. The create / update APIs accept `entity` and return model validation errors as the modal's message (400) |
| Close book | Combined view: one quiet line "Combined view — choose Ryan Medihub or La Dolce to close books." (Phase 4 hides the buttons) |

## Ryan-only navigation (hidden in a La Dolce view)

| Item | Why |
|---|---|
| Admin → **Collab Settlement** (`/admin/collab-settlement`, incl. `/patient`) | collab clinics are all Ryan's books; the API returns empty lists / 403 for La Dolce (Phase 2 / 3), so a direct visit shows the page's normal empty state |
| The whole **collab** panel | collab users are always Ryan (branch "Collab") — no La Dolce user can reach it |

Nothing else returns Ryan-only data: every other finance screen follows the active books (Phase 3).

## Not done in this session

The browser screenshots (`docs/entity-separation/screens/`, light + dark at 1440px) need a browser and test logins, and neither is available here (no Playwright / Puppeteer in the repo, no browser tool attached). The same scenarios are covered server-side by `phase3-route-checks.mjs` (Ryan admin: no Mumbai rows; La Dolce admin: Mumbai only; Combined: both) and the baseline (Combined = Ryan + La Dolce). See the manual checklist in QUESTIONS.md Q20.
