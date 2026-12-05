# La Dolce entity separation — rollout

Branch `ladolce-entity-separation` (Phases 0–6). Finance documents themselves are **not** migrated: their books come from `branch` (Mumbai = La Dolce). The migration only sets `User.entity`, `MasterData.entity` (accounts / payment methods) and `AccountPeriod.entity`, and swaps one index.

## Checklist

1. **Backup.** Nothing below runs `--apply` without it:
   ```
   mongodump --uri="$MONGODB_URI" --out=backup-before-ladolce-$(date +%F)
   ```
2. **Deploy the code** with `CACHE_VERSION=v2`, or leave the env var unset: the code default is `v2`, and every session-scoped key also changed shape, so old `ryan:v1:*` keys simply stop matching. The app works before the migration runs: rows with no entity fall back to the same defaults the migration writes (QUESTIONS Q14). Users get their entity on their next login or within 5 minutes.
3. **Dry run** and review the output with both accounts teams: the La Dolce user list, mis-routed rows and shared opening balances. Output from 2026-12-02 is below.
   ```
   node --env-file=.env --import ./scripts/entity/alias-loader.mjs scripts/entity/migrate-entities.mjs
   ```
4. **Rehearse on a restored copy first**, never production first:
   ```
   mongorestore --uri="<staging uri>" backup-before-ladolce-<date>
   MONGODB_URI=<staging uri> node --import ./scripts/entity/alias-loader.mjs scripts/entity/migrate-entities.mjs --apply --backup-confirmed
   MONGODB_URI=<staging uri> node --import ./scripts/entity/alias-loader.mjs scripts/entity/verify-separation.mjs      # must exit 0
   ```
5. **Apply on production:** `… migrate-entities.mjs --apply --backup-confirmed`. It writes a before-image to `scripts/entity/out/migration-<ts>.json` (git-ignored). Undo a run with `node --env-file=.env scripts/entity/revert-migration.mjs <that file>`. Running it twice changes nothing the second time.
6. **Verify:** `… verify-separation.mjs` must exit 0. Optionally add `--compare <git worktree of 70e90f7>` (with `node_modules` linked) to re-prove that Combined figures equal the pre-separation code.
7. **Set up La Dolce's own money accounts** (super-admin, Master data):
   - Accounts → add La Dolce's cash book / bank account(s) with Books = La Dolce.
   - Payment methods → add a La Dolce bank-transfer method (Books = La Dolce).
   - Bank routing → point the Mumbai rules at those accounts where they should land.
   - Manage users → set Books = La Dolce for any La Dolce accounts-team user whose branch is "All".
8. **Sessions** pick up the change within 5 minutes (or ask users to log out and in).
9. **Browser spot-check** as a Ryan admin, a La Dolce admin and a super-admin on each switcher setting. The checklist is in QUESTIONS.md Q20; save screenshots to `screens/`.

## Status on 2026-12-02 (this session)

| Step | Done? |
|---|---|
| Dry run against production (read-only) | ✓ output below |
| `verify-separation.mjs` against production, **before** `--apply` (read-only) | ✓ exit 0, incl. `--compare 70e90f7`: Combined unchanged to the paisa in all 4 ranges ([verify-output.txt](verify-output.txt)) |
| `--apply` | **not run.** No `mongodump` / `mongorestore` / `mongod` on this machine, so no backup and no staging copy could be made. Steps 1, 4, 5, 6 are for someone with the MongoDB tools |
| `npm run build`, `npm run check:entity` | ✓ |
| `*.test.mjs` | ✓ except `hrPagination.test.mjs` (#13) and `hrValidation.test.mjs` (approved HR references). Both were already failing before this branch; it changes no HR files |

Side note: Mongoose auto-created the new entity-aware `AccountPeriod` indexes when the check scripts loaded the model. They only add an index; the old unique index is still in place until step 5 drops it.

## Dry run output (production, 2026-12-02)

See [migration-dry-run.txt](migration-dry-run.txt). In short:
- **Users:** 39 → ALL 4 (super-admin / owner), RYAN 32, **LADOLCE 3**: Anita (reception, Mumbai), "La Dolce" (stock, Mumbai), Shaukeen (admin, Mumbai). Confirm that is the La Dolce team (decision D10).
- **Master data:** 25 rows.
  - Accounts: Mumbai Receipts → LADOLCE; Bajaj Loan, Fibe Loan → SHARED (D1); every other account → RYAN.
  - Methods: the three HDFC / ICICI bank transfers → RYAN; all generic methods → SHARED (Q14).
- **Mis-routed rows** (listed, never moved; D2): Mumbai Receipts has 5 non-Mumbai transactions (₹12,000), and Paytm (Delhi T44P) has 1 Mumbai transaction (₹10,000).
- **Account periods:** 8 rows, all branch opening seeds (Delhi / Hyderabad) → RYAN. No closed company-level periods exist, so nothing is twinned into La Dolce.
- **Shared opening seed** kept on Ryan: Bajaj Loan / Delhi (₹0). La Dolce sets its own via Close Book → Opening balances.
- **Index swap:** drop `account_1_branch_1_periodStart_1_periodEnd_1` and `account_1_branch_1_isClosed_1_periodEnd_-1`; the new ones already exist.

## Open decisions still with the business

PHASE0_REPORT D1–D10 and QUESTIONS.md Q2–Q22. The ones that change what happens at rollout:
- **D1:** are Bajaj / Fibe shared?
- **D10:** who are the La Dolce users?
- **Q17:** La Dolce needs its own cash / bank account before recording cash or bank expenses.
- **D5 / D6:** null-branch documents count as Ryan; 411 Mumbai transactions have no account.
