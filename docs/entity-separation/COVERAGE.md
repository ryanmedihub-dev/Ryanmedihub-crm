# Entity separation — write-path coverage (Phase 2)

Every finance **write** path from the Phase 0 inventory, plus the extra writers found while doing Phase 2. Helpers are in `src/lib/entityContext.js`:

- `writeDenied(session, branch)`: 403 when a fixed-entity user writes a branch of the other books. super-admin and owner pass.
- `canAccessBranch(session, branch)`: false makes the route return its own **404** for an existing document of the other books.
- `settlementDenied(session, { docBranch, entryBranch })`: one entry linked to an existing document. Returns 404 (doc invisible), 403 (entry branch not writable) or **400** (the two sit in different books; applies to super-admin too).

Checks: `node --env-file=.env --import ./scripts/entity/alias-loader.mjs scripts/entity/phase2-write-checks.mjs`

## Central paths

| File | Guarded how |
|---|---|
| `lib/entryCore/guards.js` → `runGuards` (`/api/entries/create`) | `writeDenied` on `draft.branch \|\| session branch`. Every `collab.*` type is checked as a collab city (Ryan), so La Dolce gets 403. |
| `lib/entryCore/createExpense.js` | `writeDenied` on the branch. With `payableId`, `settlementDenied` against the payable. |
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
| `transactions/transplant/create` | `writeDenied(resolvedBranch)` 403; allocation same-books |
| `transactions/service/create` | same |
| `transactions/medicine/create` | same |
| `transactions/expense/create` | `writeDenied` 403; `payableId` → `settlementDenied` |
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
| `whatsapp/webhook` | No user session: approval comes from the env-configured `ADMIN_WHATSAPP_NUMBERS`. It only flips `approvalStatus` on an existing pending expense. See Q5. |
| `employees/[id]/incentives`, `stocks/audit`, `admin/reports` | Read-only (Phase 3). Phase 0 marked them "Both" by grep, but they don't write finance docs. |
| `owner/marketing/campaign-leads/*` | `UploadBatch` here is a lead-import log, not finance. |
| `lib/entryCore/createRevenue/createAdvance/createBorrowing/createReceivable/createSuspense/createCollab*` | Only reached through `runGuards` (`/api/entries/create`); the legacy routes have their own guards above. |
| `lib/muskanCommission.js`, `lib/externalPartyDerivation.js`, `lib/reverseTransaction.js` | Derived documents copy the triggering transaction's branch, so they're always in the same books as a write that was already guarded. |
