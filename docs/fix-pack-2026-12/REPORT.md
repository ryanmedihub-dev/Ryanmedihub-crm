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
