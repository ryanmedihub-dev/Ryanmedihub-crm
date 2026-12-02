# Phase 0 — La Dolce entity separation: audit report

Read-only audit, 2026-12-02. No application code was changed. Inputs: `ladolce-prompts/00_README.md`, `01_phase0_audit.md`, `PRODUCT.md`, `REDESIGN_PROGRESS.md`, `docs/caching.md`, `docs/audits/money-entry-audit.md`.

- Part A (code) was built by grep over `src/` and then spot-read file by file. The "R/W", "Branch filter today" and "cacheKey" columns are grep-derived; the Notes column is hand-checked.
- Part B (DB) is the output of `node --env-file=.env scripts/entity/phase0-db-report.mjs`. The script only uses `find` / `aggregate` / `countDocuments`. Re-run it to refresh the numbers.

## Headline findings

1. **The Mumbai admin can see Ryan money today, and so can every admin.** 15 admin-gated finance read routes take `?branch=` straight from the query string, with no session lock (list in A.3.1). The Mumbai admin user (`Shaukeen`, branch `Mumbai`) can read every Ryan figure through them. `resolveBranchScope` (sales/*) and `transactions/get-by-id` also let any `admin` see all branches.
2. **Writes have almost no branch guard.** All four legacy create routes (`transactions/{transplant,service,medicine}/create` and `expense/create`) accept any `branch` from the request body, from **any role**. The 8 legacy update/delete routes have **no role or branch check at all**: any logged-in user can edit or delete any transaction by id, including changing its `branch`. The only real write guard is `src/lib/entryCore/guards.js`, and that sits behind `/api/entries/create`, **which no UI calls**.
3. **Security hole (Phase 1 already plans to fix it):** the NextAuth `jwt` callback copies `session.branch` from the client on `trigger === "update"` (`src/app/api/auth/[...nextauth]/route.js:102-105`). A client can call `update({ branch: "All" })` and widen its own scope.
4. **The period lock is global, not per branch.** `periodLock.js` and `close-book/close` only use `AccountPeriod` rows with `branch: null`. All 8 existing `accountperiods` rows are branch-specific opening seeds (Delhi ×6, Hyderabad ×2). None is a global close, so **today no lock is actually active**, and none involves Mumbai.
5. **Mumbai money mostly sits in `Mumbai Receipts`, but also in the shared loan accounts.** Of 2,135 Mumbai transactions (₹2.93 Cr), 1,554 go to `Mumbai Receipts`, 88 to `Bajaj Loan`, 81 to `Fibe Loan`, 1 to `Paytm ( Delhi T44P )`, and **411 have no `furtherMode` at all** (₹54.1 L). All 23 Mumbai contras move `Bajaj Loan` → `Mumbai Receipts` (₹25.8 L), except one `Cash Book` → `Cash ( backend )`.
6. **Collab settlement is always Ryan.** `CollabCase.clinic` and `CollabSettlement.clinic` are enums of `COLLAB_BRANCHES` only, with 0 Mumbai rows. La Dolce users simply get empty collab-settlement results.
7. **444 finance documents have `branch: null`** (143 transactions, 123 payables, 208 transfers, 70 suspense). Under "entity derived from branch" they fall on the Ryan side. All of them use Ryan accounts (HDFC Skin / ICICI Medihub / Cash Book / Paytm …), so that default looks right, but it needs sign-off (decision D5).

---

## Part A — code inventory

### A.1 Inventory table (158 files)

The 146 seed files plus 12 more found by the extended grep: the client pages importing `lib/ageing`, `owner/finance/{branch-profitability,trend}`, `entryCore/guards.js` and `sanya/tools.js`. The seed files `src/lib/ageing.js` and `src/lib/entryCore/index.js` don't import a model; they are included by hand.

Legend for "Branch filter today":
- `resolveBranchFilter`: `lib/branches.js`. Locks the user to their branch unless the branch is `All`. Admins with `All` see everything.
- `resolveBranchScope`: `lib/apiGuard.js`. **admin / super-admin / owner always see all.**
- `query param read directly`: `?branch=` is used as given, with no session check.
- `body / session`: a write that stamps `body.branch || session.user.branch`.
- `hand-rolled session.user.branch`: an inline lock written in the route itself.
- "string only" in Notes: the route keeps the filter only when it is a single string (`typeof … === "string"`) and drops a `$in`. The shared helpers (`accountRollup`, `accountBalances`, `payableAggregation`, `owner/metrics/*`) take a **single string `branch`**. Phase 3 must give them an object filter, because "Ryan" = `{ branch: { $ne: "Mumbai" } }` cannot be a string.

| File | R/W | Collections | Branch filter today | cacheKey | Notes |
|---|---|---|---|---|---|
| `src/app/admin/assets/receivables/page.jsx` | UI | — | none | no | Client screen; imports `lib/ageing` for labels only — affected via the APIs it calls (see Client screens). |
| `src/app/api/account-transfers/[id]/route.js` | Both (PUT,PATCH,DELETE) | AccountTransfer | none | no | No branch check on edit/delete → needs 404 rule. |
| `src/app/api/account-transfers/balances/route.js` | — (GET) | — | none | yes — session | Per-account balances; no branch filter at all → all entities' balances. |
| `src/app/api/account-transfers/create/route.js` | Both (POST) | AccountTransfer, Transactions | body / session | no | branch stamped from body or session; no entity check. Period lock on both accounts. |
| `src/app/api/account-transfers/list/route.js` | Reads (GET) | AccountTransfer | query param read directly | yes — session | `?branch=` used raw, no session lock → **leaks**. |
| `src/app/api/admin/dashboard/drilldown/route.js` | Reads (GET) | Transactions, Payable, Receivable, SuspenseEntry | resolveBranchFilter | no | resolveBranchFilter, but only keeps a *string* branch (drops `$in`). |
| `src/app/api/admin/dashboard/route.js` | Reads (POST) | Transactions | query param read directly | yes — NO session | Hand-rolled: admin with a fixed branch is locked; others use body.branch. cacheKey keys on resolved branch, **not session**. |
| `src/app/api/admin/expense-by-head/route.js` | Reads (GET) | Transactions, Payable | query param read directly | yes — session | `?branch=` raw → **leaks** (owner/admin). |
| `src/app/api/admin/logs/route.js` | Reads (GET) | Transactions | query param read directly | yes — NO session | Hand-rolled session lock. cacheKey without session (keys on resolved branch). |
| `src/app/api/admin/patient-data/route.js` | Reads (GET) | Transactions | hand-rolled session.user.branch | yes — NO session | Patient record + populated `payments.transactions`. Patient is shared, but the populated transactions are finance. cacheKey without session (keys on scope). |
| `src/app/api/admin/reports/filters/route.js` | Reads (GET) | Transactions | none | no | Filter dropdown values only. |
| `src/app/api/admin/reports/route.js` | Reads (GET) | Transactions, Payable, Receivable, Borrowing, Advance, SuspenseEntry, AccountTransfer | query param read directly | no | Patient/finance report export; branch from query, locked for non-admin. `/reports` UI must not be redesigned. |
| `src/app/api/admin/sales-summary/route.js` | Reads (GET) | Transactions | query param read directly | yes — session | `?branch=` raw → **leaks**. |
| `src/app/api/advances/[id]/route.js` | Both (GET,PUT,PATCH,DELETE) | Advance, Receivable, Payable | none | no | GET/PUT/PATCH/DELETE, no branch check; PUT can change `branch` → needs 404 + write rule. |
| `src/app/api/advances/create/route.js` | Both (POST) | Advance, Receivable | body / session | no | branch from body or session; no entity check. |
| `src/app/api/advances/grouped/route.js` | Reads (GET) | Receivable, Transactions, Advance | resolveBranchFilter | yes — session | resolveBranchFilter (string only). |
| `src/app/api/advances/list/route.js` | Reads (GET) | Advance, Receivable | resolveBranchFilter | yes — session | resolveBranchFilter (string only). |
| `src/app/api/advances/open-for-party/route.js` | Reads (GET) | Advance | query param read directly | yes — session | `?branch=` raw → **leaks**. |
| `src/app/api/borrowings/[id]/route.js` | Both (GET,PUT,PATCH,DELETE) | Borrowing, Payable, Receivable | none | no | No branch check; can change `branch`. |
| `src/app/api/borrowings/create/route.js` | Both (POST) | Borrowing, Payable | body / session | no | branch from body or session; no entity check. |
| `src/app/api/borrowings/grouped/route.js` | Reads (GET) | Payable, Transactions, Borrowing | resolveBranchFilter | yes — session | resolveBranchFilter (string only). |
| `src/app/api/borrowings/list/route.js` | Reads (GET) | Borrowing | resolveBranchFilter | yes — session | resolveBranchFilter (string only). |
| `src/app/api/close-book/accounts/route.js` | Reads (GET) | Transactions | resolveBranchFilter | yes — session | resolveBranchFilter → getAccountRollup({branch: string}). |
| `src/app/api/close-book/balance-sheet/route.js` | Reads (GET) | Transactions | query param read directly | yes — session | `?branch=` raw → **leaks**. |
| `src/app/api/close-book/cash-flow/route.js` | Reads (GET) | Transactions | query param read directly | yes — session | `?branch=` raw → **leaks**. |
| `src/app/api/close-book/close/route.js` | Both (GET,POST) | AccountPeriod | none | no | Writes AccountPeriod with `branch: null` (global close). Needs entity. |
| `src/app/api/close-book/ledger/route.js` | Reads (GET) | Transactions | query param read directly | yes — session | `?branch=` raw → **leaks**. |
| `src/app/api/close-book/opening-balance/route.js` | Both (GET,POST) | AccountPeriod | body / session | no | Reads/writes opening seeds per account(+branch). |
| `src/app/api/close-book/overview/route.js` | Reads (GET) | Payable, Receivable, Advance, SuspenseEntry, Transactions | resolveBranchFilter | yes — session | resolveBranchFilter (string only). |
| `src/app/api/close-book/pnl/route.js` | Reads (GET) | Transactions, Payable, Receivable | query param read directly | yes — session | `?branch=` raw → **leaks**. |
| `src/app/api/close-book/reopen/route.js` | Both (GET,POST) | AccountPeriod | none | no | super-admin only; AccountPeriod `branch: null`. |
| `src/app/api/collab-settlement/balances/route.js` | Reads (GET) | CollabCase, Payable, Receivable, Transactions | none | yes — session | `clinic` ∈ COLLAB_BRANCHES → always Ryan. La Dolce users must get empty. |
| `src/app/api/collab-settlement/cases/[id]/collection/route.js` | Reads (POST) | CollabCase | none | no | Always Ryan. |
| `src/app/api/collab-settlement/cases/[id]/route.js` | Both (PATCH,DELETE) | CollabCase, CollabSettlement, Transactions, Payable, Receivable | hand-rolled session.user.branch | no | Always Ryan. |
| `src/app/api/collab-settlement/cases/route.js` | Reads (GET) | CollabCase, Transactions, Payable, Receivable | none | yes — session | Always Ryan (clinic enum is collab-only). |
| `src/app/api/collab-settlement/settlements/[id]/route.js` | Both (DELETE) | CollabSettlement, Transactions | hand-rolled session.user.branch | no | Always Ryan. |
| `src/app/api/collab-settlement/settlements/create/route.js` | Both (POST) | CollabSettlement, CollabCase, Payable, Receivable, Transactions | hand-rolled session.user.branch | no | Generated txns get `branch` = clinic (collab) → Ryan. F11 non-atomic. |
| `src/app/api/collab-settlement/settlements/route.js` | Reads (GET) | CollabSettlement | none | yes — session | Always Ryan. |
| `src/app/api/collab/dashboard/route.js` | Reads (POST) | Transactions | none | no | Collab branches only → always Ryan. |
| `src/app/api/collab/prp/route.js` | Both (GET,POST,PATCH) | Transactions | resolveBranchFilter | no | PRP sessions (service txns) for collab branches → always Ryan. |
| `src/app/api/employees/[id]/incentives/route.js` | Reads (GET) | Payable, Transactions | none | no | Reads patient incentives + INCENTIVE payables; no branch filter. |
| `src/app/api/employees/delete/[id]/route.js` | Both (DELETE) | Payable, Advance, Borrowing, Receivable, Transactions | hand-rolled session.user.branch | no | Cascade: counts finance refs across both entities (reference guard). Read-only on finance. |
| `src/app/api/employees/finance-summary/route.js` | Reads (GET) | Payable, Advance, Transactions | query param read directly | no | `?branch=` raw → **leaks** per-employee finance (StaffTable, employee page). |
| `src/app/api/entries/create/route.js` | — (POST) | — | none | no | Unified engine endpoint; **no UI caller today**. Guards in entryCore/guards.js (role, branch, period lock, back-date). |
| `src/app/api/incentives/target/route.js` | Both (POST) | Payable | body / session | no | Creates target INCENTIVE payable; branch from body/session. |
| `src/app/api/master-data/[id]/impact/route.js` | Reads (GET) | Payable | none | no | Counts usages of a master-data value across finance collections. |
| `src/app/api/master-data/routing/[id]/route.js` | Both (PATCH,DELETE) | BankRoutingRule | none | no | BankRoutingRule edit/delete. |
| `src/app/api/master-data/routing/route.js` | Both (GET,POST) | BankRoutingRule | body / session | no | BankRoutingRule CRUD (branch-keyed). 15 Mumbai rules. |
| `src/app/api/owner/dashboard/route.js` | Reads (GET) | Transactions | query param read directly | yes — session | Owner KPIs incl. revenue; `branch` param. Needs switcher. |
| `src/app/api/owner/finance/branch-profitability/route.js` | — (POST) | — | none | no | Uses owner/metrics/finance; per-branch P&L. Needs switcher. |
| `src/app/api/owner/finance/expenses/route.js` | Reads (GET) | Transactions | none | yes — session | `branch` param. Needs switcher. |
| `src/app/api/owner/finance/salary-incentive/route.js` | Reads (GET) | Payable | none | yes — session | Employee-centric payroll/incentive spend. Needs switcher. |
| `src/app/api/owner/finance/trend/route.js` | — (GET) | — | body / session | yes — session | getFinanceTrend({branch}). Needs switcher. |
| `src/app/api/owner/marketing/campaign-leads/[batchId]/revert/route.js` | Both (POST) | UploadBatch | none | no | Not finance — lead-import batch revert. |
| `src/app/api/owner/marketing/campaign-leads/[batchId]/sync-source/route.js` | Both (POST) | UploadBatch | none | no | Not finance — lead-import batch. |
| `src/app/api/owner/marketing/campaign-leads/batches/route.js` | Reads (GET) | UploadBatch | none | no | Imports UploadBatch only; marketing, not finance money. |
| `src/app/api/owner/marketing/campaign-leads/commit/route.js` | Both (POST) | UploadBatch | hand-rolled session.user.branch | no | UploadBatch (campaign leads) — not finance. Not finance — UploadBatch here is a lead-import log. |
| `src/app/api/owner/patients/[id]/route.js` | Reads (GET) | Transactions | none | yes — session | Patient detail with populated transactions; owner/super-admin only → switcher. |
| `src/app/api/patients/delete/route.js` | Both (DELETE) | Transactions | none | no | Cascade: deletes all transactions of pre-2026 patients (any branch). super-admin only. |
| `src/app/api/patients/update/route.js` | Both (PUT) | Transactions | hand-rolled session.user.branch | no | Only populates `payments.transactions` for the response; no finance write. |
| `src/app/api/payables/[id]/route.js` | Both (GET,PATCH,DELETE) | Payable, Transactions, Advance | hand-rolled session.user.branch | no | No branch check on GET/PATCH/DELETE. |
| `src/app/api/payables/bulk/[batchId]/revert/route.js` | Both (POST) | UploadBatch, Payable, Transactions | none | no | Deletes payables of a batch; no branch check. |
| `src/app/api/payables/bulk/commit/route.js` | Both (POST) | UploadBatch | hand-rolled session.user.branch | no | Bulk Excel→Payable; branch per row from sheet. Needs entity check per row. |
| `src/app/api/payables/bulk/template/route.js` | — (GET) | Payable | none | no | Template download; may list branches. |
| `src/app/api/payables/create/route.js` | Writes (POST) | Payable | body / session | no | branch from body or session; no entity check. |
| `src/app/api/payables/grouped/route.js` | Reads (GET) | Payable, Transactions | resolveBranchFilter | yes — session | resolveBranchFilter (string only). |
| `src/app/api/payables/list/route.js` | Reads (GET) | Payable, Transactions | resolveBranchFilter | yes — session | resolveBranchFilter (full filter object). |
| `src/app/api/payables/summary/route.js` | Reads (GET) | Payable, Transactions | query param read directly | yes — session | `?branch=` raw → **leaks** (also used by owner + AI). |
| `src/app/api/payments/grouped/route.js` | Reads (GET) | Transactions | resolveBranchFilter | yes — session | resolveBranchFilter. |
| `src/app/api/receipts-payments/reconciliation/route.js` | — (GET) | — | body / session | no | `?branch=` raw → **leaks**. |
| `src/app/api/receipts/grouped/route.js` | Reads (GET) | Transactions | resolveBranchFilter | yes — session | resolveBranchFilter. |
| `src/app/api/receivables/[id]/receipt/route.js` | Both (POST) | Receivable, Transactions | body / session | no | Receipt txn branch = body || receivable.branch || session; no check. No period lock (F2b). |
| `src/app/api/receivables/[id]/route.js` | Both (GET,PATCH,DELETE) | Receivable, Transactions, Borrowing | hand-rolled session.user.branch | no | No branch check. |
| `src/app/api/receivables/create/route.js` | Writes (POST) | Receivable | body / session | no | branch from body or session; no entity check. |
| `src/app/api/receivables/grouped/route.js` | Reads (GET) | Receivable, Transactions | resolveBranchFilter | yes — session | resolveBranchFilter (string only). |
| `src/app/api/receivables/list/route.js` | Reads (GET) | Receivable, Transactions | resolveBranchFilter | yes — session | resolveBranchFilter (full filter object). |
| `src/app/api/receivables/summary/route.js` | Reads (GET) | Receivable, Transactions | query param read directly | yes — session | `?branch=` raw → **leaks**. |
| `src/app/api/reception/dashboard/route.js` | Reads (POST) | Transactions | hand-rolled session.user.branch | no | Hand-rolled: `branch === 'All'` users pick any branch. |
| `src/app/api/reception/prp/route.js` | Both (GET,POST,PATCH,DELETE) | Transactions | body / session | no | Session branch; 'All' sees all. |
| `src/app/api/sales/dashboard/route.js` | Reads (POST) | Transactions | hand-rolled session.user.branch | no | Hand-rolled; privileged pick any branch. |
| `src/app/api/sales/get-patients/route.js` | Reads (GET) | Transactions | resolveBranchScope | no | resolveBranchScope (admin/owner/super-admin = all). Patient list + revenue fields. |
| `src/app/api/sales/performance/route.js` | Reads (GET) | Transactions | resolveBranchScope | no | resolveBranchScope — **admin always sees all** regardless of own branch. |
| `src/app/api/sales/transactions/route.js` | Reads (GET) | Transactions | resolveBranchScope | no | resolveBranchScope — admin always all. |
| `src/app/api/stocks/audit/route.js` | Reads (GET) | Transactions | hand-rolled session.user.branch | no | Stock audit incl. medicine sale txns; session branch for non-admin. |
| `src/app/api/super-admin/dashboard/route.js` | Reads (POST) | Transactions | query param read directly | no | super-admin/owner; body.branch. Needs switcher. |
| `src/app/api/super-admin/logs/route.js` | Reads (GET) | Transactions | query param read directly | no | Patient edit logs; imports Transactions. Mostly patient data. |
| `src/app/api/super-admin/performance/route.js` | Reads (POST) | Transactions | query param read directly | no | super-admin/owner; revenue per branch. Needs switcher. |
| `src/app/api/super-admin/reports/route.js` | Reads (GET) | Transactions | query param read directly | no | super-admin/owner; reports export. Needs switcher. |
| `src/app/api/suspense/[id]/route.js` | Both (PUT,PATCH,DELETE) | SuspenseEntry, Transactions | body / session | no | No branch check. |
| `src/app/api/suspense/route.js` | Both (GET,POST) | SuspenseEntry | resolveBranchFilter | no | resolveBranchFilter (string only); POST stamps session branch. |
| `src/app/api/transactions/[id]/cancel-loan/route.js` | Both (GET,POST) | Transactions, AccountTransfer | hand-rolled session.user.branch | no | admin/super-admin; no branch check on the source txn. |
| `src/app/api/transactions/[id]/reverse/route.js` | Reads (GET,POST) | Transactions, CollabCase | hand-rolled session.user.branch | no | admin/super-admin; no branch check. |
| `src/app/api/transactions/expense/create-with-settlement/route.js` | — (POST) | — | none | no | admin/super-admin; delegates to entryCore (period lock inside). |
| `src/app/api/transactions/expense/create/route.js` | Both (POST) | Transactions, Payable | body / session | no | **Any role**, branch from body unchecked. No period lock (F2 still true). |
| `src/app/api/transactions/expense/delete/route.js` | Both (DELETE) | Transactions | hand-rolled session.user.branch | no | **No role or branch check** — any logged-in user can delete by id. |
| `src/app/api/transactions/expense/update/route.js` | Both (PUT) | Transactions | hand-rolled session.user.branch | no | No role/branch check; can change `branch`. |
| `src/app/api/transactions/get-all/route.js` | Reads (GET) | Transactions | resolveBranchFilter | yes — session | resolveBranchFilter + multi-branch `$in` intersect. Main list. |
| `src/app/api/transactions/get-by-id/route.js` | Reads (GET) | Transactions | hand-rolled session.user.branch | no | Branch check skipped for `role === 'admin'` → a Mumbai admin can read any txn. |
| `src/app/api/transactions/get-data/route.js` | Reads (GET) | Transactions | hand-rolled session.user.branch | yes — session | Session branch; 'All' = everything. |
| `src/app/api/transactions/invoice-data/route.js` | Reads (GET) | Transactions | query param read directly | no | Bill data; privileged roles skip branch check. |
| `src/app/api/transactions/medicine/create/route.js` | Both (POST) | Transactions | hand-rolled session.user.branch | no | Any role; branch from body unchecked; no period lock. |
| `src/app/api/transactions/medicine/delete/route.js` | Both (DELETE) | Transactions | hand-rolled session.user.branch | no | No role/branch check. |
| `src/app/api/transactions/medicine/update/route.js` | Both (PUT) | Transactions | body / session | no | No role/branch check; can change `branch`. |
| `src/app/api/transactions/service/create/route.js` | Both (POST) | Transactions | hand-rolled session.user.branch | no | Any role; branch from body unchecked; no period lock. |
| `src/app/api/transactions/service/delete/route.js` | Both (DELETE) | Transactions | hand-rolled session.user.branch | no | No role/branch check. |
| `src/app/api/transactions/service/update/route.js` | Both (PUT) | Transactions | body / session | no | No role/branch check; can change `branch`. |
| `src/app/api/transactions/transplant/create/route.js` | Both (POST) | Transactions | body / session | no | Any role; branch from body unchecked; no period lock. |
| `src/app/api/transactions/transplant/delete/route.js` | Both (DELETE) | Transactions | hand-rolled session.user.branch | no | No role/branch check. |
| `src/app/api/transactions/transplant/update/route.js` | Both (PUT) | Transactions | hand-rolled session.user.branch | no | No role/branch check; can change `branch`. |
| `src/app/api/whatsapp/webhook/route.js` | Both (GET,POST) | Transactions | none | no | Expense approval via WhatsApp; no session — admin numbers from env. Writes approvalStatus. |
| `src/app/owner/finance/assets/page.jsx` | UI | — | none | no | Client screen; imports `lib/ageing` for labels only — affected via the APIs it calls (see Client screens). |
| `src/app/owner/finance/liabilities/page.jsx` | UI | — | none | no | Client screen; imports `lib/ageing` for labels only — affected via the APIs it calls (see Client screens). |
| `src/components/finance/DocumentDetailModal.jsx` | UI | — | none | no | Client screen; imports `lib/ageing` for labels only — affected via the APIs it calls (see Client screens). |
| `src/components/finance/DrillDownTable.jsx` | UI | — | none | no | Client screen; imports `lib/ageing` for labels only — affected via the APIs it calls (see Client screens). |
| `src/components/finance/LedgerOverview.jsx` | UI | — | none | no | Client screen; imports `lib/ageing` for labels only — affected via the APIs it calls (see Client screens). |
| `src/components/finance/PayablesGroupPage.jsx` | UI | — | none | no | Client screen; imports `lib/ageing` for labels only — affected via the APIs it calls (see Client screens). |
| `src/components/finance/VendorLedgerModal.jsx` | UI | — | none | no | Client screen; imports `lib/ageing` for labels only — affected via the APIs it calls (see Client screens). |
| `src/lib/accountBalances.js` | Reads | AccountPeriod | none | no | Contra/balance helpers take a **single string** `branch` → need `$in`/`$nin` support for entity. |
| `src/lib/accountPeriods.js` | Both | Transactions, AccountPeriod | none | no | Recompute/seed AccountPeriod; uses `branch: null` rows. |
| `src/lib/accountRollup.js` | Reads | Transactions | none | no | getAccountRollup({branch: string}). |
| `src/lib/ageing.js` | — | — | none | no | Not finance — pure bucket/format helpers, no DB. |
| `src/lib/ai/features/finance.js` | — | — | none | no | Owner AI: calls finance APIs internally → inherits their scoping. |
| `src/lib/cascadeIntegrity.js` | Both | Payable, Receivable, Transactions | none | no | Txn delete/update cascades to linked payables/receivables (same branch by construction). |
| `src/lib/cashFlowAggregation.js` | — | — | none | no | Takes a `branchFilter` object (good — can accept entity filter). |
| `src/lib/collabDerivation.js` | Both | Transactions, CollabCase, Payable, Receivable | none | no | Collab case payables/receivables; branch = clinic → Ryan. |
| `src/lib/collabPatientLookup.js` | Reads | CollabCase | none | no | Collab lookups; Ryan only. |
| `src/lib/employees/mergeEngine.js` | Both | Payable, Advance, Borrowing, Receivable, Transactions | none | no | Cascade: rewrites employee refs on finance docs across both entities (by design — employees shared). |
| `src/lib/entryCore/createAdvance.js` | Both | Advance, Receivable | caller-supplied | no | entryCore writer; stamps `payload.branch` as given. Guarding is the caller's job (guards.js for /api/entries/create). |
| `src/lib/entryCore/createBorrowing.js` | Both | Borrowing, Payable | caller-supplied | no | entryCore writer; stamps `payload.branch` as given. Guarding is the caller's job (guards.js for /api/entries/create). |
| `src/lib/entryCore/createCollabSettlement.js` | Both | CollabSettlement, CollabCase, Receivable, Transactions | none | no | entryCore writer; stamps `payload.branch` as given. Guarding is the caller's job (guards.js for /api/entries/create). |
| `src/lib/entryCore/createContra.js` | Both | AccountTransfer, Transactions | caller-supplied | no | entryCore writer; stamps `payload.branch` as given. Guarding is the caller's job (guards.js for /api/entries/create). |
| `src/lib/entryCore/createExpense.js` | Both | Transactions, Payable | caller-supplied | no | entryCore writer; stamps `payload.branch` as given. Guarding is the caller's job (guards.js for /api/entries/create). |
| `src/lib/entryCore/createExpenseWithSettlement.js` | Both | Advance, Payable, Transactions | none | no | entryCore writer; stamps `payload.branch` as given. Guarding is the caller's job (guards.js for /api/entries/create). |
| `src/lib/entryCore/createPayable.js` | Writes | Payable | caller-supplied | no | entryCore writer; stamps `payload.branch` as given. Guarding is the caller's job (guards.js for /api/entries/create). Also used per row by payables/bulk/commit. |
| `src/lib/entryCore/createReceivable.js` | Writes | Receivable | caller-supplied | no | entryCore writer; stamps `payload.branch` as given. Guarding is the caller's job (guards.js for /api/entries/create). |
| `src/lib/entryCore/createRevenue.js` | Both | Transactions | none | no | entryCore writer; stamps `payload.branch` as given. Guarding is the caller's job (guards.js for /api/entries/create). |
| `src/lib/entryCore/createSuspense.js` | Writes | SuspenseEntry | caller-supplied | no | entryCore writer; stamps `payload.branch` as given. Guarding is the caller's job (guards.js for /api/entries/create). |
| `src/lib/entryCore/guards.js` | — | — | hand-rolled session.user.branch | no | Only real branch guard on writes: non-admin must post own branch; admin/super-admin may post any. |
| `src/lib/entryCore/index.js` | Writes | (via create* modules) | none | no | dispatchEntry → create* modules. |
| `src/lib/entryCore/settleAdvanceAgainstPayable.js` | Both | Advance, Receivable, Payable, Transactions | none | no | entryCore writer; stamps `payload.branch` as given. Guarding is the caller's job (guards.js for /api/entries/create). Used by advances/[id]. |
| `src/lib/entryCore/settleReceivable.js` | Both | Receivable, Transactions | none | no | entryCore writer; stamps `payload.branch` as given. Guarding is the caller's job (guards.js for /api/entries/create). |
| `src/lib/externalPartyDerivation.js` | Both | Payable, Receivable | none | no | Creates external payable/receivable with the txn's branch. |
| `src/lib/incentiveDerivation.js` | Both | Payable, Transactions | none | no | INCENTIVE payable find-or-create per employee+month — **keyed without branch** (shared payees, see B5). |
| `src/lib/masterData/guardrails.js` | Reads | Transactions, Payable, Receivable, AccountPeriod, AccountTransfer, Advance, Borrowing, SuspenseEntry, BankRoutingRule | none | no | Usage counts before retiring a master value. |
| `src/lib/masterData/index.js` | Reads | BankRoutingRule | none | no | accountsSync/getRoutingRule(branch, …). Entity tag for ACCOUNT/PAYMENT_METHOD lands here (Phase 4). |
| `src/lib/muskanCommission.js` | Both | Payable | none | no | Auto PATIENT_COMMISSION payable from revenue txn; copies txn branch. |
| `src/lib/owner/employeeReportQuery.js` | Reads | Payable, Transactions | none | yes — session | Owner employee report; cacheKey with session. |
| `src/lib/owner/metrics/finance.js` | Reads | Transactions | none | no | Owner finance metrics; string `branch`. |
| `src/lib/owner/metrics/patients.js` | Reads | Transactions | none | no | Patient metrics incl. revenue; string `branch`. |
| `src/lib/payableAggregation.js` | — | — | none | no | Grouped stages take string `branch`. |
| `src/lib/periodLock.js` | Reads | AccountPeriod | none | no | Checks **only `branch: null`** AccountPeriod rows, by account. No entity concept. |
| `src/lib/prpSessions.js` | Reads | Transactions | none | no | Takes branchFilter objects. |
| `src/lib/receivableAggregation.js` | — | — | none | no | Pipeline stages; no branch. |
| `src/lib/receivableAllocation.js` | Both | Receivable, Transactions | none | no | Auto-allocates revenue to open receivables of the patient — **not branch-scoped** (could pick a receivable from the other entity). |
| `src/lib/reverseTransaction.js` | Both | Transactions, Advance | none | no | Reversal entries copy source branch. |
| `src/lib/sanya/tools.js` | — | — | caller-supplied | no | Owner assistant tool-calls; branch param passed through. |
| `src/lib/uploads/resolveRefs.js` | Reads | Payable | none | no | Bulk upload ref resolution. |
| `src/lib/uploads/validatePipeline.js` | — | Payable | none | no | Bulk upload validation; branch column validated vs ALL_BRANCHES. |

### A.2 Client screens affected (which page calls which finance API)

- `src/app/admin/assets/advances/page.jsx` → advances/list
- `src/app/admin/assets/cash-book/page.jsx` → close-book/accounts
- `src/app/admin/assets/loan-accounts/page.jsx` → close-book/accounts
- `src/app/admin/assets/receivables/page.jsx` → receivables/summary, receivables/[id]/receipt, receivables/[id]
- `src/app/admin/close-book/page.jsx` → close-book/balance-sheet, close-book/close, close-book/ledger, close-book/opening-balance, close-book/reopen
- `src/app/admin/collab-settlement/patient/page.jsx` → collab-settlement/cases
- `src/app/admin/dashboard/useDashboardData.js` → admin/expense-by-head, admin/sales-summary, close-book/accounts, close-book/balance-sheet, close-book/cash-flow, close-book/pnl, payables/summary, receivables/summary, suspense
- `src/app/admin/employees/[id]/page.jsx` → advances/open-for-party, employees/finance-summary, employees/[id]/incentives
- `src/app/admin/financing/page.jsx` → advances/list, borrowings/list, payables/list, receivables/list
- `src/app/admin/liabilities/borrowings/page.jsx` → borrowings/grouped
- `src/app/admin/liabilities/suspense/page.jsx` → suspense
- `src/app/admin/patients/edit/[id]/page.jsx` → admin/patient-data, patients/update
- `src/app/admin/patients/[id]/page.jsx` → admin/patient-data
- `src/app/admin/payments/page.jsx` → payments/grouped
- `src/app/admin/prp/page.jsx` → reception/prp
- `src/app/admin/receipts/page.jsx` → receipts/grouped
- `src/app/admin/reports/reportExport.js` → admin/reports
- `src/app/admin/reports/reportsConfig.js` → admin/logs
- `src/app/admin/settings/master-data/page.jsx` → master-data/routing, master-data/routing/[id], master-data/[id]/impact
- `src/app/admin/transactions/create/page.jsx` → advances/open-for-party, payables/create, payables/list, payables/summary, transactions/expense/create, transactions/expense/create-with-settlement, transactions/get-all, transactions/medicine/create, transactions/service/create, transactions/transplant/create
- `src/app/admin/transactions/edit/[id]/page.jsx` → payables/[id], receivables/[id]/receipt, receivables/[id], transactions/expense/update, transactions/get-by-id, transactions/medicine/update, transactions/service/update, transactions/transplant/update
- `src/app/admin/uploads/page.jsx` → payables/bulk/commit, payables/bulk/template, payables/bulk/[batchId]/revert
- `src/app/admin/vendors/page.jsx` → payables/grouped, receivables/grouped
- `src/app/admin/vouchers/page.jsx` → payables/create, receivables/create
- `src/app/collab/dashboard/page.jsx` → collab/dashboard
- `src/app/collab/patients/edit/[id]/page.jsx` → admin/patient-data, patients/update
- `src/app/collab/patients/[id]/consultation-form/page.jsx` → admin/patient-data
- `src/app/collab/patients/[id]/page.jsx` → admin/patient-data
- `src/app/collab/prp/page.jsx` → collab/prp
- `src/app/collab/reports/page.js` → admin/reports/filters, admin/reports
- `src/app/collab/transactions/create/page.js` → transactions/medicine/create, transactions/service/create, transactions/transplant/create
- `src/app/collab/transactions/edit/[id]/page.jsx` → transactions/expense/update, transactions/get-by-id, transactions/medicine/update, transactions/service/update, transactions/transplant/update
- `src/app/counsellor/patients/edit/[id]/page.jsx` → admin/patient-data, patients/update
- `src/app/owner/dashboard/page.jsx` → owner/dashboard
- `src/app/owner/finance/assets/page.jsx` → receivables/summary
- `src/app/owner/finance/expenses/page.jsx` → owner/finance/expenses
- `src/app/owner/finance/liabilities/page.jsx` → payables/summary
- `src/app/owner/finance/page.jsx` → close-book/balance-sheet, close-book/cash-flow, close-book/pnl, owner/finance/branch-profitability, owner/finance/trend
- `src/app/owner/finance/rent/page.jsx` → payables/list
- `src/app/owner/finance/salary-incentive/page.jsx` → owner/finance/salary-incentive
- `src/app/owner/finance/transactions/page.jsx` → transactions/get-all
- `src/app/owner/marketing/campaign-leads/page.jsx` → owner/marketing/campaign-leads/batches, owner/marketing/campaign-leads/commit, owner/marketing/campaign-leads/[batchId]/revert, owner/marketing/campaign-leads/[batchId]/sync-source
- `src/app/owner/patients/[id]/page.jsx` → owner/patients/[id]
- `src/app/reception/dashboard/page.jsx` → reception/dashboard
- `src/app/reception/patients/edit/[id]/page.jsx` → admin/patient-data, patients/update
- `src/app/reception/patients/[id]/consultation-form/page.jsx` → admin/patient-data
- `src/app/reception/patients/[id]/page.jsx` → admin/patient-data
- `src/app/reception/prp/page.jsx` → reception/prp
- `src/app/reception/reports/page.js` → admin/reports/filters, admin/reports
- `src/app/reception/transactions/create/page.js` → transactions/expense/create, transactions/medicine/create, transactions/service/create, transactions/transplant/create
- `src/app/reception/transactions/edit/[id]/page.jsx` → transactions/expense/update, transactions/get-by-id, transactions/medicine/update, transactions/service/update, transactions/transplant/update
- `src/app/sales/dashboard/page.jsx` → sales/dashboard
- `src/app/sales/patients/[id]/page.jsx` → admin/patient-data
- `src/app/sales/performance/page.js` → sales/performance
- `src/app/sales/transactions/create/page.js` → transactions/expense/create, transactions/medicine/create, transactions/service/create, transactions/transplant/create
- `src/app/sales/transactions/edit/[id]/page.jsx` → transactions/expense/update, transactions/get-by-id, transactions/medicine/update, transactions/service/update, transactions/transplant/update
- `src/app/stocks/audit/page.jsx` → stocks/audit
- `src/app/stocks/transactions/create/page.js` → transactions/expense/create, transactions/medicine/create, transactions/service/create, transactions/transplant/create
- `src/app/stocks/transactions/edit/[id]/page.jsx` → transactions/expense/update, transactions/get-by-id, transactions/medicine/update, transactions/service/update, transactions/transplant/update
- `src/app/super-admin/dashboard/page.jsx` → super-admin/dashboard
- `src/app/super-admin/performance/page.jsx` → super-admin/performance
- `src/app/super-admin/reports/page.jsx` → super-admin/logs, super-admin/reports
- `src/app/surgery/patients/edit/[id]/page.jsx` → admin/patient-data, patients/update
- `src/app/surgery/patients/[id]/page.jsx` → admin/patient-data
- `src/components/BillGenerator.js` → transactions/invoice-data
- `src/components/collab/CollabModals.jsx` → collab-settlement/cases/[id]/collection, collab-settlement/cases/[id], collab-settlement/settlements/create
- `src/components/collab/CollabSettlementView.jsx` → collab-settlement/balances, collab-settlement/cases, collab-settlement/cases/[id]/collection, collab-settlement/cases/[id], collab-settlement/settlements, collab-settlement/settlements/[id], transactions/get-all
- `src/components/CollabSettlementPanel.jsx` → payables/list, transactions/expense/create
- `src/components/ContraEntryForm.jsx` → account-transfers/balances, account-transfers/create
- `src/components/ContraManager.jsx` → account-transfers/list, account-transfers/[id]
- `src/components/finance/CancelLoanModal.jsx` → transactions/[id]/cancel-loan, transactions/[id]/reverse
- `src/components/finance/CashReconciliation.jsx` → payments/grouped, receipts/grouped, receipts-payments/reconciliation
- `src/components/finance/DocumentDetailModal.jsx` → payables/[id], receivables/[id]/receipt, receivables/[id]
- `src/components/finance/DrillDownTable.jsx` → close-book/ledger, payables/[id], receivables/[id]/receipt, receivables/[id], suspense, transactions/expense/delete, transactions/get-all, transactions/medicine/delete, transactions/service/delete, transactions/transplant/delete
- `src/components/finance/EditAdvanceModal.jsx` → advances/[id]
- `src/components/finance/EditBorrowingModal.jsx` → borrowings/[id]
- `src/components/finance/FinancingTransactions.jsx` → advances/list, borrowings/list
- `src/components/finance/LedgerOverview.jsx` → close-book/overview, payables/[id]
- `src/components/finance/LoanRowActions.jsx` → transactions/[id]/cancel-loan, transactions/[id]/reverse
- `src/components/finance/LoanSettlementModal.jsx` → account-transfers/create, transactions/[id]/cancel-loan, transactions/[id]/reverse
- `src/components/finance/MetricDrillPanel.jsx` → admin/dashboard/drilldown
- `src/components/finance/NewPayableModal.jsx` → payables/create
- `src/components/finance/NewReceivableModal.jsx` → receivables/create
- `src/components/finance/PayablesGroupPage.jsx` → payables/grouped, payables/[id]
- `src/components/finance/RecordAdvanceModal.jsx` → advances/create
- `src/components/finance/RecordBorrowingModal.jsx` → borrowings/create
- `src/components/finance/RecordPaymentModal.jsx` → transactions/expense/create
- `src/components/finance/RecordReceiptModal.jsx` → receivables/[id]/receipt, receivables/[id]
- `src/components/finance/ReverseTransactionModal.jsx` → transactions/[id]/cancel-loan, transactions/[id]/reverse
- `src/components/finance/RevisePayableModal.jsx` → payables/[id]
- `src/components/finance/ReviseReceivableModal.jsx` → receivables/[id]/receipt, receivables/[id]
- `src/components/finance/SettleAgainstModal.jsx` → advances/[id], borrowings/[id], payables/list, payables/[id], receivables/list
- `src/components/finance/TransactionDetailModal.jsx` → transactions/get-by-id
- `src/components/finance/VendorLedgerModal.jsx` → payables/grouped, payables/[id], transactions/get-all
- `src/components/prp/PrpSessionsPage.jsx` → transactions/service/delete
- `src/components/reports/ReportsSnapshot.jsx` → admin/dashboard
- `src/components/StaffTable.jsx` → employees/delete/[id], employees/finance-summary
- `src/components/SuspenseEntryForm.jsx` → suspense, suspense/[id]
- `src/components/SuspenseManager.jsx` → suspense, suspense/[id]
- `src/components/TargetIncentiveForm.jsx` → incentives/target
- `src/components/transactions/TransactionsListPage.jsx` → payables/[id], receivables/[id]/receipt, receivables/[id], transactions/expense/delete, transactions/get-all, transactions/medicine/delete, transactions/service/delete, transactions/transplant/delete
- `src/components/TransactionTable.jsx` → transactions/expense/delete, transactions/get-all, transactions/medicine/delete, transactions/service/delete, transactions/transplant/delete
- `src/lib/ai/features/dashboard.js` → owner/dashboard, payables/summary, receivables/summary
- `src/lib/ai/features/finance.js` → close-book/balance-sheet, close-book/cash-flow, close-book/pnl, owner/finance/branch-profitability, owner/finance/expenses, owner/finance/salary-incentive, owner/finance/trend, payables/grouped, payables/summary, receivables/summary, transactions/get-all
- `src/lib/ai/features/marketing.js` → owner/marketing/campaign-leads/batches
- `src/lib/ai/features/patients.js` → owner/patients/[id]
- `src/lib/entryEngine/registry.js` → account-transfers/create, advances/create, borrowings/create, collab-settlement/settlements/create, payables/create, receivables/create, suspense, transactions/expense/create, transactions/medicine/create, transactions/service/create, transactions/transplant/create
- `src/lib/finance/headedExport.js` → admin/reports, close-book/ledger
- `src/lib/finance/ledgerExport.js` → advances/list, borrowings/grouped, close-book/accounts, payables/grouped, payables/list, receivables/grouped, receivables/list, suspense

### A.3 Special lists

#### A.3.1 Routes that let `admin` see every branch (they leak today)

**`?branch=` read straight from the query, with no session lock.** Any admin (including the Mumbai admin) and the owner can read every branch:

- `account-transfers/list`, `account-transfers/balances` (no filter at all)
- `admin/expense-by-head`, `admin/sales-summary`
- `advances/open-for-party`
- `close-book/balance-sheet`, `close-book/cash-flow`, `close-book/ledger`, `close-book/pnl`, `close-book/opening-balance`
- `payables/summary`, `receivables/summary`
- `receipts-payments/reconciliation`
- `employees/finance-summary`, `employees/[id]/incentives` (no filter)

**These use `resolveBranchFilter`.** They are safe for a fixed-branch admin but open to any admin whose branch is `All` (9 of the 10 admins today):

- `advances/{list,grouped}`, `borrowings/{list,grouped}`
- `payables/{list,grouped}`, `receivables/{list,grouped}`
- `payments/grouped`, `receipts/grouped`
- `suspense`, `close-book/{accounts,overview}`
- `admin/dashboard/drilldown`, `transactions/get-all`

**These use `resolveBranchScope`.** admin / owner / super-admin always see all:

- `sales/performance`, `sales/transactions`, `sales/get-patients`

**These use hand-rolled privileged paths:**

- `admin/dashboard`: only an admin with a fixed branch is locked.
- `admin/reports`: admin / super-admin are not locked.
- `reception/dashboard`, `reception/prp`, `transactions/get-data`, `sales/dashboard`: users with branch `All` see all.
- `transactions/get-by-id`: `role === "admin"` skips the check.
- `transactions/invoice-data`: privileged roles skip the check.
- `stocks/audit`: admin is not locked.

**Owner / super-admin only** (these get the switcher, not a lock):

- `owner/dashboard`, `owner/finance/*`, `owner/patients/[id]`
- `super-admin/{dashboard,performance,reports,logs}`
- `lib/ai/features/finance.js`, `lib/sanya/tools.js`

**cacheKey without `session`:** `admin/dashboard`, `admin/logs` and `admin/patient-data`. They key on the server-resolved branch, which is safe today. Phase 1's cache-key change won't reach them automatically, so add the entity explicitly.

#### A.3.2 Single-document finance routes (they need the 404 rule)

None of these compares the document's `branch` with the user's entity today:

| Route | Methods | Today |
|---|---|---|
| `transactions/get-by-id` | GET | branch check, skipped for `admin` |
| `transactions/invoice-data` | GET | branch check, skipped for privileged roles |
| `transactions/{transplant,service,medicine,expense}/update` | PUT | **no role or branch check**; can change `branch` |
| `transactions/{transplant,service,medicine,expense}/delete` | DELETE | **no role or branch check** |
| `transactions/[id]/reverse`, `transactions/[id]/cancel-loan` | GET, POST | admin / super-admin; no branch check |
| `payables/[id]` | GET, PATCH, DELETE | none |
| `receivables/[id]` | GET, PATCH, DELETE | none |
| `receivables/[id]/receipt` | POST | none; receipt branch = `body.branch \|\| receivable.branch \|\| session` |
| `advances/[id]` | GET, PUT, PATCH, DELETE | none; PUT can change `branch` |
| `borrowings/[id]` | GET, PUT, PATCH, DELETE | none; PUT can change `branch` |
| `account-transfers/[id]` | PUT, PATCH, DELETE | none |
| `suspense/[id]` | PUT, PATCH, DELETE | none |
| `collab-settlement/cases/[id]`, `cases/[id]/collection`, `settlements/[id]` | various | none (always Ryan; La Dolce users → 404) |
| `payables/bulk/[batchId]/revert` | POST | none (deletes the batch's payables) |
| `master-data/routing/[id]` | PATCH, DELETE | super-admin / owner only (combined) |
| `admin/patient-data`, `owner/patients/[id]` | GET | patient is shared, but the response populates `payments.transactions` |

#### A.3.3 Cascades from non-finance writes

| File | Finance effect | Entity concern |
|---|---|---|
| `api/patients/delete` | super-admin only. Deletes **all transactions** of pre-2026 patients, any branch, in one session. | Crosses entities by design; super-admin is combined. No change needed beyond noting it. |
| `api/patients/update` | Only `populate("payments.transactions")` for the response. No finance write. | The response would show the other entity's transactions to a fixed-entity user. Decide whether to filter the populate (D7). |
| `api/employees/delete/[id]` | Read-only reference guard: counts Payable / Advance / Borrowing / Receivable / Transactions refs (via `EMPLOYEE_REFERENCES`). | Must keep counting **both** entities, or a Ryan HR user could delete an employee who has La Dolce payables. Keep it unscoped. |
| `lib/employees/mergeEngine.js` | Rewrites employee refs on finance docs in both entities. Also shows a finance summary in the preview. | The rewrite must stay unscoped. The preview totals mix both entities, so decide whether to show them per entity. |
| `lib/cascadeIntegrity.js` | Txn update/delete cascades to linked payables / receivables (external party, commission). | Linked docs share the txn's branch by construction. The risk is a txn `branch` edit moving it across entities while its links stay behind (see D8). |
| `lib/muskanCommission.js` | Revenue txn → PATIENT_COMMISSION payable with the txn's branch. | Fine (follows branch). |
| `lib/receivableAllocation.js` | Revenue auto-allocates to the patient's open receivables **with no branch filter**. | A Mumbai sale could settle a Delhi receivable for the same patient. 0 shared payers today, but it needs a guard (Phase 2). |
| `lib/incentiveDerivation.js` | `findOrCreateIncentivePayable` keys on employee + month, **no branch**. | A Mumbai incentive attaches to an existing Delhi INCENTIVE payable for the same month, and vice versa. 12 employees already have incentive payables in both (B5). Needs a decision (D4). |

#### A.3.4 Legacy create routes vs `/api/entries/create`

| UI | Posts to |
|---|---|
| `admin/transactions/create` | `transactions/{transplant,service,medicine}/create`, `expense/create`, `expense/create-with-settlement`, `payables/create` |
| `reception`, `sales`, `stocks` `transactions/create` | `transactions/{transplant,service,medicine,expense}/create` |
| `collab/transactions/create` | `transactions/{transplant,service,medicine}/create` |
| `CollabSettlementPanel`, `RecordPaymentModal` | `transactions/expense/create` |
| **`/api/entries/create`** | **No UI caller.** `lib/entryEngine/registry.js` only lists the legacy endpoints as metadata. |

**F2 is still true:** none of the four legacy create routes imports `periodLock` (grep: 0 matches each). They also run no branch or role guard beyond "logged in" plus `backDateGuard`. `expense/create-with-settlement` delegates to `entryCore` (period lock inside) and is admin / super-admin only.

Consequence for Phase 2: the entity check has to go **into the legacy routes** (or a shared helper they all call). Guarding only `entryCore/guards.js` would protect nothing that is in use.

#### A.3.5 Account / method constant usage

| Symbol | Where |
|---|---|
| `accountsSync()` (server, master-data backed) | `account-transfers/{[id],balances,create,list}`, `admin/dashboard/drilldown`, `admin/expense-by-head`, `advances/{[id],create}`, `borrowings/{[id],create}`, `close-book/{accounts,balance-sheet,cash-flow,close,ledger,opening-balance,overview,pnl}`, `receipts-payments/reconciliation`, `suspense`, `suspense/[id]`, `lib/accountBalances`, `lib/accountRollup`, `lib/entryCore/{createAdvance,createBorrowing,createContra,createSuspense}`, `lib/masterData/index`, `lib/owner/metrics/finance`, `lib/periodLock` |
| `ACCOUNTS` (static; stale read per audit F4) | `admin/close-book/page`, `admin/dashboard/page`, `admin/dashboard/useDashboardData`, `ContraEntryForm`, `ContraManager`, `finance/{EditAdvanceModal,EditBorrowingModal,LoanSettlementModal,RecordAdvanceModal}`, `SuspenseEntryForm`, `SuspenseManager` (+ infra `constants/bankRouting`, `masterData/{index,lists}`, `useMasterData`) |
| `EXPENSE_METHODS` | `CollabSettlementPanel` (+ `constants/paymentMethods`, `masterData/lists`) |
| `REVENUE_METHODS` | `receivables/[id]/receipt`, `collab/CollabModals`, `CollabCaseForm`, `entryCore/settleReceivable` (+ `constants/paymentMethods`, `masterData/lists`) |
| `FURTHER_MODES` | `transactions/TransactionFilterPanel` (+ `constants/bankRouting`) |
| `RECEIPT_MODES` | infra only: `constants/bankRouting`, `masterData/{index,lists}`, `useMasterData` |
| `BANK_ROUTING_MAP` | `constants/bankRouting.js` only. Its `Mumbai` block routes cash / card / upi → `Mumbai Receipts`, bajaj → `Bajaj Loan`, fibe → `Fibe Loan`. The DB has 15 `bankroutingrules` rows for Mumbai. |

Phase 4 implication: the 10 static `ACCOUNTS` readers won't see an entity tag on master data. They need to move to `useMasterData()` or a server-filtered list, or La Dolce users will still be offered Ryan accounts.

---

## Part B — database facts

### B1. Mumbai vs everything else, per collection

Amount = raw sum of the amount field, cancelled rows included (`isCancelled` count shown separately). `bad branch` = missing / null / not in `ALL_BRANCHES`.

| collection | branch field | total | Mumbai # | Mumbai ₹ | rest # | rest ₹ | bad branch # | cancelled # |
|---|---|---|---|---|---|---|---|---|
| transactions | branch | 49853 | 2135 | 2,93,40,992.76 | 47718 | 33,89,76,749.31 | 143 | 0 |
| payables | branch | 2360 | 46 | 38,446 | 2314 | 7,08,15,407.37 | 123 | 132 |
| receivables | branch | 828 | 1 | 0 | 827 | 1,29,75,516.6 | 0 | 235 |
| advances | branch | 625 | 1 | 34,493 | 624 | 6,27,25,73,27,374.09 | 0 | 139 |
| borrowings | branch | 75 | 0 | 0 | 75 | 75,42,399 | 0 | 6 |
| accounttransfers | branch | 2253 | 23 | 25,82,512 | 2230 | 18,04,98,659.59 | 208 | 0 |
| suspenseentries | branch | 296 | 3 | 2,67,893.48 | 293 | 26,10,800.26 | 70 | 0 |
| collabcases | clinic | 305 | 0 | 0 | 305 | 1,57,76,410 | 0 | 0 |
| collabsettlements | clinic | 37 | 0 | 0 | 37 | 8,05,702 | 0 | 0 |
| bankroutingrules | branch | 60 | 15 | n/a | 45 | n/a | 0 | 0 |

#### Bad-branch values (if any)

| collection | value | count |
|---|---|---|
| transactions | null | 143 |
| payables | null | 123 |
| accounttransfers | null | 208 |
| suspenseentries | null | 70 |

#### Null-branch rows broken down (these fall on the Ryan side by default)

| collection | group | count | sum ₹ | first created | last created |
|---|---|---|---|---|---|
| transactions | transactionCategory=EXPENSE, method=hdfc_skin_bank_transfer, furtherMode=HDFC Skin | 96 | 31,53,733 | — | — |
| transactions | transactionCategory=EXPENSE, method=icici_medihub_bank_transfer, furtherMode=ICICI Medihub | 40 | 18,96,220 | — | — |
| transactions | transactionCategory=EXPENSE, method=cash, furtherMode=Cash Book | 7 | 35,000 | — | — |
| payables | purpose=MEDICINE_PROCUREMENT | 67 | 66,90,138.1 | 2026-03-31 | 2026-08-10 |
| payables | purpose=MEDICAL_CONSUMABLES | 39 | 12,04,034 | 2026-03-31 | 2026-07-19 |
| payables | purpose=PROFESSIONAL_EXPENSES | 15 | 13,19,500 | 2026-03-31 | 2026-08-01 |
| payables | purpose=INCENTIVE | 2 | 3,000 | 2026-09-10 | 2026-09-24 |
| accounttransfers | transferKind=MANUAL, fromAccount=Paytm ( Delhi T44P ), toAccount=HDFC Skin | 68 | 27,37,817.73 | 2026-09-05 | 2026-09-24 |
| accounttransfers | transferKind=MANUAL, fromAccount=Bajaj Loan, toAccount=HDFC Skin | 50 | 19,83,682 | 2026-09-02 | 2026-09-22 |
| accounttransfers | transferKind=MANUAL, fromAccount=ICICI Medihub, toAccount=HDFC Skin | 19 | 10,24,700 | 2026-08-31 | 2026-09-24 |
| accounttransfers | transferKind=MANUAL, fromAccount=HDFC Skin, toAccount=ICICI Medihub | 16 | 11,15,000 | 2026-09-07 | 2026-09-22 |
| accounttransfers | transferKind=MANUAL, fromAccount=Fibe Loan, toAccount=HDFC Skin | 15 | 27,28,862.64 | 2026-09-04 | 2026-09-24 |
| accounttransfers | transferKind=MANUAL, fromAccount=HDFC Skin, toAccount=Cash ( backend ) | 11 | 9,36,500 | 2026-09-03 | 2026-09-23 |
| accounttransfers | transferKind=MANUAL, fromAccount=Paytm ( Noida CK5Y ), toAccount=HDFC Skin | 10 | 2,31,506.06 | 2026-09-05 | 2026-09-22 |
| accounttransfers | transferKind=MANUAL, fromAccount=Cash Book, toAccount=Cash ( backend ) | 6 | 74,300 | 2026-08-31 | 2026-09-19 |
| accounttransfers | transferKind=MANUAL, fromAccount=ICICI Medihub, toAccount=Cash ( backend ) | 4 | 11,00,000 | 2026-09-04 | 2026-09-21 |
| accounttransfers | transferKind=MANUAL, fromAccount=Pine Lab, toAccount=HDFC Medihub | 2 | 81,720.24 | 2026-09-05 | 2026-09-09 |
| accounttransfers | transferKind=MANUAL, fromAccount=HDFC Medihub, toAccount=ICICI Medihub | 2 | 70,000 | 2026-09-07 | 2026-09-16 |
| accounttransfers | transferKind=∅, fromAccount=ICICI Medihub, toAccount=Paytm ( Delhi T44P ) | 2 | 6,850 | 2026-08-12 | 2026-08-18 |
| accounttransfers | transferKind=∅, fromAccount=HDFC Skin, toAccount=Cash ( backend ) | 1 | 49,900 | 2026-08-13 | 2026-08-13 |
| accounttransfers | transferKind=∅, fromAccount=Cash Book, toAccount=HDFC Skin | 1 | 12,500 | 2026-08-12 | 2026-08-12 |
| accounttransfers | transferKind=∅, fromAccount=Cash ( backend ), toAccount=Cash Book | 1 | 3,72,000 | 2026-08-13 | 2026-08-13 |
| suspenseentries | account=Paytm ( Delhi T44P ), direction=IN | 49 | 4,05,116.82 | 2026-08-18 | 2026-09-15 |
| suspenseentries | account=Paytm ( Delhi T44P ), direction=OUT | 7 | 1,55,565.07 | 2026-08-28 | 2026-08-28 |
| suspenseentries | account=Cash Book, direction=IN | 4 | 2,980 | 2026-08-13 | 2026-08-13 |
| suspenseentries | account=ICICI Medihub, direction=IN | 3 | 11,550 | 2026-08-14 | 2026-08-18 |
| suspenseentries | account=Paytm ( Noida CK5Y ), direction=IN | 2 | 4,960 | 2026-08-29 | 2026-08-29 |
| suspenseentries | account=Fibe Loan, direction=OUT | 1 | 4,10,154.26 | 2026-09-25 | 2026-09-25 |
| suspenseentries | account=Cash ( backend ), direction=IN | 1 | 14,500 | 2026-08-13 | 2026-08-13 |
| suspenseentries | account=HDFC Medihub, direction=IN | 1 | 5,145 | 2026-09-08 | 2026-09-08 |
| suspenseentries | account=Paytm ( Noida CK5Y ), direction=OUT | 1 | 163.21 | 2026-08-29 | 2026-08-29 |
| suspenseentries | account=Pine Lab, direction=OUT | 1 | 651.34 | 2026-09-05 | 2026-09-05 |

#### Largest advances (sanity check on the advances total)

| _id | date | branch | account | direction | amount ₹ | cancelled |
|---|---|---|---|---|---|---|
| 6abd39074bcec7c95606e6fc | 2026-09-29 | Delhi | HDFC Skin | OUT | 6,27,24,45,61,547 | yes |
| 6aaa8775766283b920b415c9 | 2026-09-16 | Delhi | HDFC Skin | OUT | 2,90,000 |  |
| 6ada3a1892ca6b4a985fb164 | 2026-10-05 | Delhi | Fibe Loan | OUT | 1,65,332.32 | yes |
| 6abb4d427d2dadae49222ff4 | 2026-09-28 | Delhi | HDFC Skin | OUT | 1,64,900 |  |
| 6acf6d02eab2b7ec30755598 | 2026-10-14 | Delhi | HDFC Skin | OUT | 1,50,000 |  |

### B2. Mumbai transactions grouped

#### by `furtherMode`

| furtherMode | count | sum ₹ |
|---|---|---|
| Mumbai Receipts | 1554 | 1,66,64,921 |
| (none) | 381 | 53,88,333 |
| Fibe Loan | 81 | 37,77,111.76 |
| Bajaj Loan | 88 | 34,82,181 |
|  | 30 | 18,446 |
| Paytm ( Delhi T44P ) | 1 | 10,000 |

#### by `method`

| method | count | sum ₹ |
|---|---|---|
| upi | 1281 | 1,15,12,222 |
| bajaj_loan | 233 | 91,91,627 |
| fibe_loan | 83 | 38,64,662.76 |
| cash | 465 | 35,78,155 |
| card | 39 | 10,14,100 |
| banking | 3 | 1,35,768 |
| other | 1 | 26,012 |
| paid_by_other | 30 | 18,446 |

#### by `transactionCategory`

| transactionCategory | count | sum ₹ |
|---|---|---|
| TRANSPLANT | 1406 | 2,81,43,471.76 |
| SERVICE | 249 | 9,70,397 |
| MEDICINE | 450 | 2,08,678 |
| EXPENSE | 30 | 18,446 |

#### by `costType`

| costType | count | sum ₹ |
|---|---|---|
| Revenue | 2105 | 2,93,22,546.76 |
| Expenses | 30 | 18,446 |

#### Mumbai transactions with no `furtherMode`, by method

| method | count | sum ₹ |
|---|---|---|
| upi | 249 | 25,92,623 |
| bajaj_loan | 41 | 16,74,485 |
| cash | 78 | 7,88,113 |
| card | 11 | 2,54,000 |
| banking | 1 | 53,100 |
| other | 1 | 26,012 |
| paid_by_other | 30 | 18,446 |

#### Mumbai transactions routed to an account Ryan branches use for their own collections (excl. shared loan accounts)

| _id | date | furtherMode | method | category | amount ₹ |
|---|---|---|---|---|---|
| 6addaf1536a1237ecf585c8c | 2026-10-24 | Paytm ( Delhi T44P ) | upi | TRANSPLANT | 10,000 |

### B3. Non-Mumbai transactions with `furtherMode: "Mumbai Receipts"` (mis-routed)

#### by `branch`

| branch | count | sum ₹ |
|---|---|---|
| Delhi | 4 | 7,000 |
| Gurgaon | 1 | 5,000 |

#### by `method`

| method | count | sum ₹ |
|---|---|---|
| upi | 3 | 6,000 |
| paid_to_external | 1 | 5,000 |
| other | 1 | 1,000 |

#### by `transactionCategory`

| transactionCategory | count | sum ₹ |
|---|---|---|
| TRANSPLANT | 2 | 7,000 |
| SERVICE | 3 | 5,000 |

#### by `costType`

| costType | count | sum ₹ |
|---|---|---|
| Revenue | 5 | 12,000 |

#### Rows (first 200 of 5)

| _id | date | branch | category | costType | method | amount ₹ |
|---|---|---|---|---|---|---|
| 6ad220a99a3020aca3c2e2fc | 2026-10-16 | Delhi | SERVICE | Revenue | other | 1,000 |
| 6ad2234f9a3020aca3c2e316 | 2026-10-16 | Delhi | SERVICE | Revenue | upi | 2,000 |
| 6ad30491babc9564d43d5b91 | 2026-10-17 | Gurgaon | TRANSPLANT | Revenue | paid_to_external | 5,000 |
| 6ad8740090e1ff1290e12f8f | 2026-10-21 | Delhi | TRANSPLANT | Revenue | upi | 2,000 |
| 6b0d248c2cbc6f2530825054 | 2026-11-30 | Delhi | SERVICE | Revenue | upi | 2,000 |

#### Accounts used by Mumbai transactions vs by Ryan transactions

| account (furtherMode) | Mumbai txns | Ryan txns | classification |
|---|---|---|---|
| Bajaj Loan | 88 | 1166 | SHARED in use |
| Cash ( backend ) | 0 | 1793 | Ryan only |
| Cash Book | 0 | 15919 | Ryan only |
| Fibe Loan | 81 | 496 | SHARED in use |
| HDFC Medihub | 0 | 16 | Ryan only |
| HDFC Skin | 0 | 4939 | Ryan only |
| ICICI Medihub | 0 | 14693 | Ryan only |
| Mumbai Receipts | 1554 | 5 | SHARED in use |
| Paytm ( Delhi T44P ) | 1 | 3918 | SHARED in use |
| Paytm ( Noida CK5Y ) | 0 | 569 | Ryan only |
| Pine Lab | 0 | 48 | Ryan only |

Mumbai-only accounts used below: `Mumbai Receipts`

### B4. Account transfers that cross entities

A row is listed when exactly one side is a Mumbai-only account, OR when the transfer's `branch` is Mumbai but neither side is Mumbai-only (or vice versa).

| _id | date | branch | from | to | kind | amount ₹ | cancelled |
|---|---|---|---|---|---|---|---|
| 6a82b465b71cd0c78e803c6f | 2026-04-01 | Mumbai | Bajaj Loan | Mumbai Receipts | MANUAL | 33,600 |  |
| 6a82b4b7a944a80c4f2c8b0b | 2026-04-03 | Mumbai | Bajaj Loan | Mumbai Receipts | MANUAL | 30,000 |  |
| 6a82b4dca944a80c4f2c8b0d | 2026-04-05 | Mumbai | Bajaj Loan | Mumbai Receipts | MANUAL | 50,000 |  |
| 6a82b523a944a80c4f2c8b0f | 2026-04-07 | Mumbai | Bajaj Loan | Mumbai Receipts | MANUAL | 43,600 |  |
| 6a82b572a944a80c4f2c8b11 | 2026-04-08 | Mumbai | Bajaj Loan | Mumbai Receipts | MANUAL | 54,500 |  |
| 6a82b5b6b71cd0c78e803c71 | 2026-04-09 | Mumbai | Bajaj Loan | Mumbai Receipts | MANUAL | 64,000 |  |
| 6a82b5d8b71cd0c78e803c73 | 2026-04-12 | Mumbai | Bajaj Loan | Mumbai Receipts | MANUAL | 1,53,000 |  |
| 6a82c4f11b7ce4fd3a61960b | 2026-04-30 | Mumbai | Bajaj Loan | Mumbai Receipts | MANUAL | 1,43,560 |  |
| 6a82e3da21d03b43faefa321 | 2026-05-01 | Mumbai | Bajaj Loan | Mumbai Receipts | MANUAL | 40,000 |  |
| 6a82e7e4e039fc82a81ea605 | 2026-05-02 | Mumbai | Bajaj Loan | Mumbai Receipts | MANUAL | 59,000 |  |
| 6a82e9a3e039fc82a81ea607 | 2026-05-09 | Mumbai | Bajaj Loan | Mumbai Receipts | MANUAL | 47,000 |  |
| 6a82f177d2df0d6310050ce4 | 2026-05-14 | Mumbai | Bajaj Loan | Mumbai Receipts | MANUAL | 34,000 |  |
| 6a830f0390c566437dfbf862 | 2026-05-15 | Mumbai | Bajaj Loan | Mumbai Receipts | MANUAL | 37,000 |  |
| 6a8307774316476f32ee6d05 | 2026-05-21 | Mumbai | Bajaj Loan | Mumbai Receipts | MANUAL | 49,000 |  |
| 6a8307cc4316476f32ee6d07 | 2026-05-21 | Mumbai | Bajaj Loan | Mumbai Receipts | MANUAL | 54,000 |  |
| 6a830834012960a5a7ac0373 | 2026-05-24 | Mumbai | Bajaj Loan | Mumbai Receipts | MANUAL | 53,000 |  |
| 6a830879012960a5a7ac0375 | 2026-05-24 | Mumbai | Bajaj Loan | Mumbai Receipts | MANUAL | 24,000 |  |
| 6a8309ba4316476f32ee6d09 | 2026-05-25 | Mumbai | Bajaj Loan | Mumbai Receipts | MANUAL | 84,105 |  |
| 6a830a364316476f32ee6d0b | 2026-05-29 | Mumbai | Bajaj Loan | Mumbai Receipts | MANUAL | 39,000 |  |
| 6a830a664316476f32ee6d0d | 2026-05-31 | Mumbai | Bajaj Loan | Mumbai Receipts | MANUAL | 28,000 |  |
| 6a86f2d52fc1bc7e2607a1e9 | 2026-06-30 | Mumbai | Bajaj Loan | Mumbai Receipts | MANUAL | 8,20,824 |  |
| 6a86f3052fc1bc7e2607a1eb | 2026-07-31 | Mumbai | Bajaj Loan | Mumbai Receipts | MANUAL | 6,06,623 |  |
| 6acf789af94e4e653be3ace0 | 2026-10-14 | Mumbai | Cash Book | Cash ( backend ) | MANUAL | 34,700 |  |

#### Advances / borrowings / suspense whose branch and account disagree on entity

| collection | _id | date | branch | account | amount ₹ |
|---|---|---|---|---|---|
| advances | 6ada26a3bdd9a10c634b9fa5 | 2026-09-06 | Mumbai | Fibe Loan | 34,493 |
| suspenseentries | 6ab159a544f13a876b761273 | 2026-08-31 | Mumbai | Bajaj Loan | 1,76,318 |
| suspenseentries | 6ada35de15670ff0f9b94782 | 2026-09-27 | Mumbai | Fibe Loan | 47,357.48 |
| suspenseentries | 6ae98609af121a6d06e53863 | 2026-10-31 | Mumbai | Fibe Loan | 44,218 |

### B5. Mumbai payables by purpose

| purpose | count | sum ₹ | cancelled |
|---|---|---|---|
| INCENTIVE | 16 | 20,000 | 0 |
| OTHER | 30 | 18,446 | 0 |

#### Mumbai payables whose payee.refId also has non-Mumbai payables (shared payees)

| refId | kind | label | Mumbai payables | Ryan payables | Mumbai ₹ |
|---|---|---|---|---|---|
| 6aaa56808f55612513e4b699 | EMPLOYEE | ALVIRA SHAIKH | 30 | 1 | 18,446 |
| 697f4098bf69b1889ad77a5e | EMPLOYEE | Ayushi | 1 | 4 | 2,500 |
| 6a8973abb669227e5fa56774 | EMPLOYEE | Kiran Sharma | 1 | 4 | 2,000 |
| 691e9d24164751f6ae6a30a6 | EMPLOYEE | Beauty Chodhery | 1 | 4 | 2,000 |
| 691e9d24164751f6ae6a30da | EMPLOYEE | Sunita | 2 | 4 | 2,000 |
| 6a8842164f9e38445447999d | EMPLOYEE | Prabhjot | 1 | 4 | 2,000 |
| 691e9d24164751f6ae6a30de | EMPLOYEE | Aisha Khan | 1 | 5 | 1,500 |
| 6a8842164f9e384454479997 | EMPLOYEE | Krishna | 2 | 3 | 1,500 |
| 6a8842164f9e38445447999e | EMPLOYEE | Praveen | 1 | 4 | 1,500 |
| 691e9d24164751f6ae6a30bc | EMPLOYEE | Nitika | 1 | 3 | 1,000 |
| 6a8973adb669227e5fa567a0 | EMPLOYEE | Prachi | 1 | 3 | 1,000 |
| 6a8842164f9e384454479993 | EMPLOYEE | Isha Chandel | 1 | 3 | 500 |

### B5. Mumbai receivables by purpose

| purpose | count | sum ₹ | cancelled |
|---|---|---|---|
| ADVANCE_RECOVERY | 1 | 0 | 1 |

#### Mumbai receivables whose payer.refId also has non-Mumbai receivables (shared payers)

| refId | kind | label | Mumbai receivables | Ryan receivables | Mumbai ₹ |
|---|---|---|---|---|---|
| _none_ |  |  |  |  |  |

### B6. accountperiods

Total rows: 8; closed: 8; opening seeds (periodStart === periodEnd, per `isOpeningSeed` in models/AccountPeriod.js): 8.

| account | branch | periodStart | periodEnd | isClosed | openingSeed | closing ₹ |
|---|---|---|---|---|---|---|
| Bajaj Loan | Delhi | 2026-04-01 | 2026-04-01 | yes | yes | 0 |
| Cash Book | Delhi | 2026-04-01 | 2026-04-01 | yes | yes | -37 |
| Cash Book | Hyderabad | 2026-04-01 | 2026-04-01 | yes | yes | 9,950 |
| HDFC Medihub | Delhi | 2026-04-01 | 2026-04-01 | yes | yes | 611.39 |
| HDFC Skin | Delhi | 2026-04-01 | 2026-04-01 | yes | yes | 10,679.49 |
| ICICI Medihub | Delhi | 2026-04-01 | 2026-04-01 | yes | yes | 12,458.36 |
| Paytm ( Delhi T44P ) | Delhi | 2026-04-01 | 2026-04-01 | yes | yes | 49,338.17 |
| Pine Lab | Hyderabad | 2026-04-01 | 2026-04-01 | yes | yes | 64,696.21 |

### B7. Master data: ACCOUNT and PAYMENT_METHOD

| kind | value | label | isActive | isSystem | isNonCash | isUnsettled | other fields |
|---|---|---|---|---|---|---|---|
| ACCOUNT | Cash Book | Cash Book | true | false | false | false | parent, appliesTo, log, ownedElsewhere, payablePurpose, settlementType |
| ACCOUNT | HDFC Skin | HDFC Skin | true | false | false | false | parent, appliesTo, log, ownedElsewhere, payablePurpose, settlementType |
| ACCOUNT | HDFC Medihub | HDFC Medihub | true | false | false | false | parent, appliesTo, log, ownedElsewhere, payablePurpose, settlementType |
| ACCOUNT | ICICI Medihub | ICICI Medihub | true | false | false | false | parent, appliesTo, log, ownedElsewhere, payablePurpose, settlementType |
| ACCOUNT | Mumbai Receipts | Mumbai Receipts | true | false | false | false | parent, appliesTo, log, ownedElsewhere, payablePurpose, settlementType |
| ACCOUNT | Cash ( backend ) | Cash ( backend ) | true | false | false | false | parent, appliesTo, log, ownedElsewhere, payablePurpose, settlementType |
| ACCOUNT | Paytm ( Delhi T44P ) | Paytm ( Delhi T44P ) | true | false | false | false | parent, appliesTo, log, ownedElsewhere, payablePurpose, settlementType |
| ACCOUNT | Paytm ( Noida CK5Y ) | Paytm ( Noida CK5Y ) | true | false | false | false | parent, appliesTo, log, ownedElsewhere, payablePurpose, settlementType |
| ACCOUNT | Bajaj Loan | Bajaj Loan | true | false | false | false | parent, appliesTo, log, ownedElsewhere, payablePurpose, settlementType |
| ACCOUNT | Fibe Loan | Fibe Loan | true | false | false | false | parent, appliesTo, log, ownedElsewhere, payablePurpose, settlementType |
| ACCOUNT | Pine Lab | Pine Lab | true | false | false | false | parent, appliesTo, log, ownedElsewhere, payablePurpose, settlementType |
| PAYMENT_METHOD | cash | Cash | true | false | false | false | parent, appliesTo, log, ownedElsewhere, payablePurpose, settlementType |
| PAYMENT_METHOD | card | Card | true | false | false | false | parent, appliesTo, log, ownedElsewhere, payablePurpose, settlementType |
| PAYMENT_METHOD | upi | UPI | true | false | false | false | parent, appliesTo, log, ownedElsewhere, payablePurpose, settlementType |
| PAYMENT_METHOD | banking | Bank Transfer | true | false | false | false | parent, appliesTo, log, ownedElsewhere, payablePurpose, settlementType |
| PAYMENT_METHOD | bajaj_loan | Bajaj Loan | true | false | false | false | parent, appliesTo, log, ownedElsewhere, payablePurpose, settlementType |
| PAYMENT_METHOD | fibe_loan | Fibe Loan | true | false | false | false | parent, appliesTo, log, ownedElsewhere, payablePurpose, settlementType |
| PAYMENT_METHOD | hdfc_skin_bank_transfer | HDFC Skin Bank Transfer | true | false | false | false | parent, appliesTo, log, ownedElsewhere, payablePurpose, settlementType |
| PAYMENT_METHOD | hdfc_ryan_medihub_bank_transfer | HDFC Ryan Medihub Bank Transfer | true | false | false | false | parent, appliesTo, log, ownedElsewhere, payablePurpose, settlementType |
| PAYMENT_METHOD | icici_medihub_bank_transfer | ICICI Medihub Bank Transfer | true | false | false | false | parent, appliesTo, log, ownedElsewhere, payablePurpose, settlementType |
| PAYMENT_METHOD | offset_settlement | Offset Settlement | true | true | true | false | parent, appliesTo, log, ownedElsewhere, payablePurpose, settlementType |
| PAYMENT_METHOD | including-package | Including Package | true | false | true | false | parent, appliesTo, log, ownedElsewhere, payablePurpose, settlementType |
| PAYMENT_METHOD | paid_to_external | Paid to External | true | true | true | true | parent, appliesTo, log, ownedElsewhere, payablePurpose, settlementType |
| PAYMENT_METHOD | paid_by_other | Paid by Other | true | true | true | true | parent, appliesTo, log, ownedElsewhere, payablePurpose, settlementType |
| PAYMENT_METHOD | other | Other | true | false | false | false | parent, appliesTo, log, ownedElsewhere, payablePurpose, settlementType |

### B8. Users by role × branch

| role | branch | count |
|---|---|---|
| admin | All | 9 |
| admin | Mumbai | 1 |
| collab | Collab | 1 |
| hr | All | 4 |
| hr | Delhi | 4 |
| owner | (unset → session 'All') | 1 |
| owner | All | 1 |
| reception | Delhi | 2 |
| reception | Gurgaon | 1 |
| reception | Hyderabad | 1 |
| reception | Mumbai | 1 |
| reception | Noida | 1 |
| sales | All | 1 |
| stock | Delhi | 2 |
| stock | Gurgaon | 1 |
| stock | Hyderabad | 1 |
| stock | Mumbai | 1 |
| stock | Noida | 1 |
| super-admin | All | 2 |
| surgery | All | 1 |
| surgery | Delhi | 2 |

#### Users with branch Mumbai

| _id | name | role |
|---|---|---|
| 6b0172af75b21c8b196919cb | Shaukeen | admin |
| 6969cfd7eb7279a9d1507a8d | Anita | reception |
| 6a8fd485fa12de96dc6646b6 | La Dolce | stock |

---

## Needs a business decision

Not resolved here. Each item affects a later phase.

**D1. Shared loan accounts: `Bajaj Loan` and `Fibe Loan`.**
- Bajaj: 88 Mumbai txns and 1,166 Ryan txns. Fibe: 81 Mumbai and 496 Ryan.
- Plus 233 Mumbai `bajaj_loan`-method txns overall, 41 of them with no `furtherMode`.
- Plus 22 Mumbai contras `Bajaj Loan` → `Mumbai Receipts` (₹25.5 L).
- Plus 1 Mumbai advance and 3 Mumbai suspense entries on these accounts.

Are these one shared lender account (entity `SHARED`, so each entity sees only its own branch's rows) or two separate accounts (split into `Bajaj Loan (La Dolce)` and so on)? This drives Phase 4's account tag and Phase 6's migration.

**D2. Mis-routed transactions.**
- 5 non-Mumbai transactions are routed to `Mumbai Receipts`: 4 Delhi + 1 Gurgaon, ₹12,000, ids in B3.
- 1 Mumbai transaction is routed to `Paytm ( Delhi T44P )`: `6addaf1536a1237ecf585c8c`, ₹10,000.

Under branch-derived entity, these put money in the other entity's bank account. Fix the `furtherMode`, fix the `branch`, or leave them?

**D3. One Mumbai contra between Ryan accounts:** `6acf789af94e4e653be3ace0`, `Cash Book` → `Cash ( backend )`, ₹34,700, branch Mumbai. Both are Ryan-only accounts. Is the branch wrong, or is this a real inter-entity movement?

**D4. Shared payees (employees working for both).**
- 12 employees have INCENTIVE / OTHER payables in both entities (B5).
- `ALVIRA SHAIKH`: 30 Mumbai `OTHER` payables (₹18,446, all `paid_by_other`) plus 1 Ryan payable.
- `incentiveDerivation` merges a month's incentives into one payable regardless of branch.

Should incentive payables be per employee + month **+ entity**? Should a shared employee's advances and payables net across entities in the Party Net Balance report?

**D5. 444 null-branch documents** (B1 / "Null-branch rows"):
- 143 bank-transfer expense transactions.
- 123 bulk-uploaded payables (MEDICINE_PROCUREMENT / MEDICAL_CONSUMABLES / PROFESSIONAL_EXPENSES, Mar–Sep 2026).
- 208 contras.
- 70 suspense entries.

All use Ryan accounts. Confirm they are Ryan. If so, should Phase 6 back-fill a real branch (which?) or leave them `null` and treat null as Ryan?

**D6. 411 Mumbai transactions with no `furtherMode`** (₹54.1 L: upi 249, cash 78, bajaj 41, card 11, paid_by_other 30, other 2). They hit no account in the cash book or close book, for either entity. Back-fill them to `Mumbai Receipts` (and loans), or leave them?

**D7. Patient detail screens:** `admin/patient-data`, `patients/update` and `owner/patients/[id]` populate all of a patient's transactions. Patients are shared. Should a Ryan user see a patient's La Dolce payments on the patient page (patient data), or should they be filtered (finance data)?

**D8. Cross-entity branch edits.** The txn / advance / borrowing update routes let a user change `branch`. Should changing a record between Mumbai and a non-Mumbai branch be blocked, or allowed for super-admin only?

**D9. Data anomaly, not entity-related but distorting totals:** advance `6abd39074bcec7c95606e6fc` (Delhi, cancelled) has amount ₹6,27,24,45,61,547. It is excluded from live totals because it is cancelled, but it inflates raw sums. Leave or correct?

**D10. Mumbai users to migrate (Phase 6):** `Shaukeen` (admin), `Anita` (reception), `La Dolce` (stock).
- The stock role isn't finance, but it does post medicine sales.
- `sales` (1 user) and `surgery` / `hr` users with branch `All` would become Ryan users.

Confirm that no `All`-branch admin belongs to La Dolce's accounts team. Only one admin is on `Mumbai` today.
