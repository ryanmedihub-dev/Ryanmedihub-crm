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
