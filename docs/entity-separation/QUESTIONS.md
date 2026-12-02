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

**Q6. The pack says `payables/bulk/commit`, `advances/[id]` and `transactions/expense/create-with-settlement` go through `runGuards`. They don't.**
They import `entryCore` modules directly, and `/api/entries/create` (the only `runGuards` caller) has no UI caller. The entity checks were put inside those `entryCore` modules and the routes themselves (see `COVERAGE.md`), so the effect is the same.

**Q7. Transaction update / delete routes still have no role check.** Any logged-in user can edit or delete any transaction of their own books by id; they now get 404 for the other books. Phase 0 flagged this as pre-existing. Adding role gates would change permissions, which the pack forbids, so it's left as is.
