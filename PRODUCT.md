# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
Staff of Ryan Clinic (hair transplant), working all day on office desktop monitors: front-desk reception at the main branches (Delhi, Mumbai, Hyderabad, Noida), one shared collab team that enters data for 19 partner cities, sales agents, counsellors, surgery staff, stock keepers, HR, finance/admin, and the super-admin/owner. Phones are secondary. Dense tables are fine.

## Product Purpose
Internal CRM and books of account for the clinic. It covers the patient journey (lead → consult → PRP / transplant → follow-ups), revenue and expense transactions, receipts and payments, receivables and payables, the close-book, stock and medicine inventory, HR hiring and incentives, and reporting. Success means staff record things correctly and fast, and management can trust the figures.

## Operating Context
- Roles: super-admin, admin, sales, reception, collab, surgery, counsellor, stock, hr, owner. Each role has its own sidebar and route prefix.
- Branch scoping is done server-side (`lib/branches.js`, `resolveBranchFilter`). A collab user's branch is the sentinel "Collab".
- Back-dated entries are restricted to admin and super-admin (`lib/backDateGuard.js`).
- Exports go to Excel. Invoices and consultation forms are printed as paper documents.

## Capabilities and Constraints
- Next.js App Router, JavaScript only, Tailwind v4, MongoDB/Mongoose, NextAuth. Keep the stack, APIs, schemas, permissions and business rules as they are.
- Never show stale financial, inventory or patient figures as if they were fresh.
- No invented data. Empty and error states must be honest.

## Brand Commitments
- Light-blue identity (user decision, 2026-11-29): one professional blue for everyone, with no accent picker. Primary actions are solid blue, and light-blue tints mark selected states. Neutrals are clean grey-blue. Semantic colours: green = success, amber = warning, red = error.
- Light, dark and system modes stay available. Dark mode is retuned to blue-slate.
- The public landing page "/" keeps its own gold world.

## Evidence on Hand
Real production data is reached through the APIs. There are no testimonials, metrics or claims to display.

## Product Principles
1. Correctness over appearance: a figure on screen must match the books.
2. Speed is a feature: pages fetch only what they show, and lists paginate on the server.
3. One vocabulary: the same control looks and behaves the same on every role's screens.
4. Quiet by default. Colour signals state or action, never decoration.
