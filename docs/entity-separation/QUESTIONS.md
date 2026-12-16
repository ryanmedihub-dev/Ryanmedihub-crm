# Entity separation — open questions

The business decisions D1–D10 are in `PHASE0_REPORT.md` → "Needs a business decision". This file holds the questions raised while implementing. Each one records the default that was applied, so nothing is blocked.

## Phase 2

**Q1. Is F2 still true? Yes.** `transactions/{transplant,service,medicine,expense}/create` still don't call the period lock (checked 2026-12-02). Not fixed here, per the pack; Phase 4 rewrites the period lock and fixes it there.

**Q2. Pack contradiction: "settle a Ryan receivable from a Mumbai receipt = 400" for a La Dolce admin.**
The README rule says a fixed-entity user gets **404** for a single document of the other books ("don't leak that the record exists"). A La Dolce admin can't see a Ryan receivable, so they get 404. The 400 ("separate books") applies when the user *can* see both documents: super-admin / owner, or legacy data where branches were already mixed. `scripts/entity/phase2-write-checks.mjs` asserts both. Say so if you want the 400 for fixed users too (it would confirm the receivable exists).

**Q3. Incentive payables are now per employee + month + books (decision D4).**
Before, `findOrCreateIncentivePayable` keyed on employee + month only, so a Mumbai incentive could fold into a Delhi INCENTIVE payable. That breaks the "never cross books" rule, so the lookup is now scoped to the incentive branch's entity.
- Existing mixed payables are untouched.
- 12 employees already hold incentive payables in both books (Phase 0 B5).

Confirm, or tell me to revert to one payable per employee + month.

**Q4. Company-level (no branch) contras, advances, borrowings and suspense count as Ryan.**
A La Dolce user must pick branch Mumbai, or they get 403. The contra form's "Company-level (no branch)" option (`ContraEntryForm`, `LoanSettlementModal`) is therefore Ryan-only. Phase 5 (UI) should hide it for La Dolce users or default the branch to Mumbai.

**Q5. WhatsApp expense approval (`whatsapp/webhook`) has no entity.**
Approvers are the numbers in `ADMIN_WHATSAPP_NUMBERS`, with no user record. Any configured number can approve a pending expense of either books. If La Dolce's accounts team should approve only Mumbai expenses, the numbers need an entity mapping (e.g. `ADMIN_WHATSAPP_NUMBERS_LADOLCE`). Unchanged for now.

**Resolved by fix pack Phase 4 (Dec 2026).** `ADMIN_WHATSAPP_NUMBERS` = Ryan Medihub, `ADMIN_WHATSAPP_NUMBERS_LADOLCE` (optional) = La Dolce, `ADMIN_WHATSAPP_NUMBERS_ALL` (optional) = both. A number can only approve or reject expenses of its own books (`src/lib/whatsapp.js`).

**Q6. The pack says `payables/bulk/commit`, `advances/[id]` and `transactions/expense/create-with-settlement` go through `runGuards`. They don't.**
They import `entryCore` modules directly, and `/api/entries/create` (the only `runGuards` caller) has no UI caller. The entity checks were put inside those `entryCore` modules and the routes themselves (see `COVERAGE.md`), so the effect is the same.

*Update (fix pack 2026-12, phase 2):* the request-level checks now live once, in `lib/entryCore/preflight.js`. The four `transactions/*/create` routes are thin adapters: preflight → `entryCore` writer. `runGuards` and `createExpenseWithSettlement` use the same preflight. `payables/bulk/commit` and `advances/[id]` still call their modules directly, as described above.

**Q7. Transaction update / delete routes still have no role check.** Any logged-in user can edit or delete any transaction of their own books by id; they now get 404 for the other books. Phase 0 flagged this as pre-existing. Adding role gates would change permissions, which the pack forbids, so it's left as is.

**Resolved by fix pack Phase 3 (Dec 2026).** All 12 create / update / delete routes check role, branch scope and row kind through `src/lib/transactionPermissions.js`, after the entity check (other-books rows still answer 404).


## Phase 3

**Q8. The active entity is resolved in the NextAuth `session` callback, not by swapping every route to `getScopedSession()`.** The callback runs inside every `getServerSession()`, so all ~100 finance routes get `session.user.activeEntity` with the same rule (fixed users: own entity, cookie ignored; super-admin / owner: `crm_entity` cookie, default ALL) without touching their session code. `getScopedSession()` remains available. `useSession()` on the client also sees `activeEntity`, which Phase 5's switcher can use.

**Q9. Id-linked `$lookup`s are not entity-filtered inside.** The pack asks for the filter inside every finance `$lookup`. I filtered every outer match and every independent-row `$unionWith` (contra / suspense / borrowing / advance). But the "paid" / "received" lookups join by `payableId` / `receivableId`, and the DB has **0** cross-entity links today (checked for txn↔payable, txn↔receivable, advance↔receivable / payable, borrowing↔payable, contra↔source txn). Phase 2's `settlementDenied` blocks new ones. Filtering those lookups as well would change nothing today, and if a legacy cross link ever appeared it would break RYAN + LADOLCE = ALL. Say so if you still want them.

**Q10. super-admin / owner see 404 for the other books while the switcher shows one entity.** `canAccessBranch` now follows the active entity. On "La Dolce", a Ryan payable opened by id is 404, and it can't be settled from that view. On "Combined" (ALL) everything works as before. Writes of new entries are not limited by the switcher (README).

**Q11. Patient pages (decision D7) — default applied: payments are filtered to the active books.** The patient record stays shared, but `admin/patient-data` and `owner/patients/[id]` list only the active books' payments. Fields stored on the patient (`payments.amountReceived`, `pendingAmount`) are unchanged and still combined.

**Q12. Opening balances under RYAN / LADOLCE use only that entity's branch seed rows.** Company-level (`branch: null`) closes and seeds are used only for ALL until Phase 4 gives `AccountPeriod` an entity. None exist today (all 8 rows are Delhi / Hyderabad seeds), so no figure changes.

**Q13. Baseline method.** A stored snapshot drifts on the live DB (staff entered 4 transactions during this phase). So `phase3-baseline.mjs --compare <worktree>` loads the Phase 2 libs and the new libs side by side and compares ALL seconds apart. Result: every figure equal in all 3 ranges, and RYAN + LADOLCE = ALL everywhere.


## Phase 4

**Q1 update — F2 is fixed.** The legacy create routes now honour the period lock (Phase 4 rewrote the lock).

**Q14. Rows with no entity use the migration's defaults, not "null = RYAN".** The pack says `null` reads as RYAN. But with the new server check, that would reject every Mumbai entry into Mumbai Receipts until Phase 6 runs. So a `null` row falls back to `ACCOUNT_ENTITY` / `METHOD_ENTITY`:
- Mumbai Receipts → LADOLCE
- Bajaj Loan, Fibe Loan → SHARED (**your decision D1 — default applied: shared**)
- every other account → RYAN
- HDFC / ICICI bank-transfer methods → RYAN
- all generic methods (cash, card, UPI, banking, loans, offset, paid-to / by-other, other) → SHARED

These are exactly the values the migration will write, so nothing changes when it runs.

**Q15. La Dolce admins can't add accounts / methods themselves.** `/api/master-data` is super-admin / owner only, and the pack forbids changing permissions. A super-admin / owner adds them; a new row gets the creator's active books (Combined → Ryan), editable in the new "Books" column.

**Q16. Until Phase 6 swaps the unique index, a shared account (Bajaj / Fibe) can't be closed for both books over the exact same period.** The DB still has the old unique `{account, branch, periodStart, periodEnd}` index, so the second close returns 409 ("A snapshot already exists…"). The model already declares the entity-aware index; Phase 6 drops the old one.

**Q17. La Dolce has no account of its own for paying expenses yet.** A Mumbai expense paid in cash can only land in a La Dolce or shared account: today Mumbai Receipts, Bajaj Loan or Fibe Loan. Ryan's Cash Book is refused. Add La Dolce's real cash book / bank account(s) in Master data → Accounts (Books = La Dolce), plus a matching bank-transfer payment method, before La Dolce's accounts team records cash or bank expenses. The pack says not to invent names in code.

**Q18. Account checks on edits fire only when the account or branch changes.** The 6 mis-routed legacy rows (D2) can still have their amount / notes edited. Moving them, or changing their account, must pick a valid account.

**Q19. Close-book "Opening balances" in the Combined view lists Ryan's company-level seeds only.** Per-branch seeds of both books are listed. Company-level seeds are per books now, and the screen shows one row per account; marked with a `ponytail:` comment.


## Phase 5

**Q20. Browser check still to do (needs a person with logins).** Run `npm run dev`, then at 1440px, in light and dark:
1. **super-admin:** the switcher sits in the header. Click Ryan Medihub, then La Dolce, then Combined: the page reloads each time, and the admin dashboard totals change (Combined = Ryan + La Dolce).
2. **owner:** the switcher sits in the owner top bar, and `/owner/finance` follows it.
3. **La Dolce admin** (e.g. Shaukeen, branch Mumbai): the brand reads "La Dolce", the badge reads "La Dolce", there is no Collab Settlement in the sidebar, and Transactions shows only Mumbai rows.
4. **Ryan admin:** the badge reads "Ryan Medihub" and there are no Mumbai rows.
5. **manage-users:** the Books field and column are there; choosing branch Mumbai switches Books to La Dolce.

Save screenshots to `docs/entity-separation/screens/`.

**Q21. The brand keeps the "R" mark for La Dolce.** The pack says "same mark, same styling", so only the word changes. Say so if La Dolce should get its own letter.

**Q22. Admin / super-admin `/reports` pages are not redesigned (your rule).** Only their Excel export gained the books in the file name and first row. Exports from reception / collab / super-admin report pages that write files themselves (patient-centric reports) are unchanged.
