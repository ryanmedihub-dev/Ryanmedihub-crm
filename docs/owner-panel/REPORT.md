# Owner panel v3 — build report

One section per part: what was built, definitions used, checks, figures cross-checked, questions.
Cross-checks ran read-only against the live database (no index creation, no writes).

Not checked in any part unless a section says so: the pages with a real owner login in a browser.

---

## Part 01 — Foundation

### Built

| Area | Files |
|---|---|
| Filters, periods, formats | `src/lib/owner/{filters,periods,format}.js` |
| Definitions | `definitions.js` (plain-word text, client-safe), `matches.js` (the queries, server) |
| Metrics / downloads | `registry.js`, `params.js` (validator), `metrics/sales.js`, `datasets/debug.js` (not in production), `export.js` |
| API | `route.js` (`ownerRoute`), `/api/owner/{export,search,sales/kpis}` |
| UI | `src/components/owner/*`: sidebar, page frame, filter bar, KPI card, trend, bars, table, download, ⓘ, updated |
| Model | `OwnerExportLog` |

### Adaptations (the code differed from the spec)

- **No separate `OwnerTopBar`.** `AppSidebar` already draws the header (books switcher, theme, user menu, Ctrl+K). It got one optional `search` prop; panels that don't pass it are unchanged. So `GlobalSearch` is the same Ctrl+K palette, finding patients and staff as well as pages.
- **`definitions.js` is split.** The matches import server code (master data, database), which can't be loaded by the ⓘ in the browser, so they are in `matches.js`.
- `KpiGrid` is exported from `KpiCard.jsx`. `OwnerPage.jsx` was added: the shared title + filter bar + content frame.
- `lib/cache.js`: `cached()` accepts `meta.fresh` (skip the read, still store) for Refresh.
- The free SheetJS build can't freeze a header row, so `export.js` adds that element to the sheet XML.
- "This month" is compared with the same days of the month before, "This year" with the same days of the year before; every other period with as many days just before it.
- Super-admin sidebar: "Owner panel" link added.
- The sidebar lists every page of the sitemap; each opens once its part is built.

### Definitions audit

Owner panel: **earned** = Revenue entries, without settlements, pending/rejected entries and outside-party methods. **Visited** = status not NEW / NOT_VISITED. **Converted** = BOOKING_DONE, SURGERY_BOOKED, CLOSED. Nothing was changed on the other pages.

| Page | Figure | How it is counted there | Owner panel |
|---|---|---|---|
| admin/dashboard | Revenue | Revenue entries, no settlements, no outside-party methods; pending/rejected not excluded | Same today (no such rows in Nov–Dec) |
| | Visits | has a counsellor | Different rule |
| | Ready for surgery | this period: has a counsellor and any payment; **comparison period: `readyForSurgery` flag** | Different; the page compares two different rules |
| | Surgeries | surgery date in the period | Same |
| super-admin/dashboard | Revenue | as admin/dashboard | Same today |
| | Visited / Converted | has a counsellor / `readyForSurgery` flag | Different |
| | Not converted | status NOT_CONVERTED | Same |
| super-admin/performance | Visited / Converted | has a counsellor / `readyForSurgery`; for agents, status SURGERY_BOOKED or CLOSED | Different (leaves out part-paid) |
| | Agent revenue | total ever received on the patient (`payments.amountReceived`) | Different (not limited to the period) |
| | Revenue | as admin/dashboard, but one query (line 99) excludes neither settlements nor outside-party methods | Different in that query |
| sales/dashboard | Contacted | a list of statuses that leaves out BOOKING_DONE | Different (part-paid patients missing) |
| | Converted | has a counsellor and any payment | Close |
| | Revenue | as admin/dashboard | Same today |
| sales/performance | Visited / funnel | has a visit date / literal status CONSULTED, which is never set | Different (the CONSULTED step is always 0) |
| reception/dashboard | Visited / Converted | has a counsellor / any payment | Close |
| | Revenue | as admin/dashboard | Same today |
| surgery/dashboard | Surgeries / Ready | surgery date / `readyForSurgery` flag | Same / different |
| admin/reports, super-admin/reports | Revenue, expenses | `costType` queries; pending/rejected not excluded | Same today |
| | Surgery done | has a surgery date, including a future one | Different for future dates |

### Figures cross-checked

`sales.kpis` against the `/admin/dashboard` revenue formula, for Combined, Ryan and La Dolce, 1–16 Dec 2026, Nov 2026, and Nov 2026 Delhi: **difference 0 in amount and count in all 9** (e.g. Combined 1–16 Dec: ₹1,42,12,567.76, 2,550 payments). "Money received" equalled "money earned" in each: no payment in these periods used a non-cash method.

### Checks

- `npm run build` and `check:entity` pass; 0 lint errors in `src` and `scripts` (`.jsx` linted too, which `npm run lint` skips). `npm run lint` still prints 6 errors, all in an old copy under `.claude/worktrees`.
- Tests: 17 new ones pass. 2 HR tests fail, as they did before this work.
- Signed out: every `/api/owner/*` route gives 401, `/owner/dashboard` redirects to login.
- Components checked in screenshots (desktop and phone) with made-up data.

### Questions

1. Should the older dashboards move to the owner panel's "visited" and "converted" rules? Until then their counts won't match this panel.

---

## Part 02 — Sales & Revenue

### Built

- Metrics `sales.kpis`, `byGroup`, `topDays`, `agentLeaderboard`, `list`, `patientRevenue` (`metrics/sales.js`); downloads `sales.transactions`, `sales.daily`, `sales.byAgent`; page `/owner/sales`.
- Shared for later parts: `metricRoute.js` (a route in one line), `people.js` + `merged.js` (merged employees count as the one kept), `OwnerTabs`, `TableFilters`, `/api/owner/options` (choices for the filters).
- The table's filters are in the URL, so a filtered view can be shared.

### Definitions used

- **Agent / counsellor:** payments made in the period by their patients, whenever the patient first came. Payments without one are "Unattributed".
- **Average per patient** leaves out walk-in sales: they have no patient record to count, and would inflate the average.
- **Lowest day** leaves out today (it isn't over) and counts a day with no sales as ₹0.
- Cards and charts show whole rupees; tables and Excel keep paise.

### Figures cross-checked (Nov 2026, all branches, Combined)

| Check | Result |
|---|---|
| `sales.kpis.revenue` vs `/admin/dashboard`'s revenue formula | ₹2,61,02,495 both (part 01). `/super-admin/dashboard` uses the same formula |
| Sum by day, week, month, branch, category, procedure, method and account vs total | Difference 0 in amount and count, each |
| Agents + unattributed; counsellors + unattributed vs total | Difference 0. Unattributed: ₹53,30,311 (3,180 payments) by agent, ₹42,69,743 (3,095) by counsellor |
| Top agent's bar vs the table filtered by that agent | ₹23,31,761, 130 payments, both |
| Excel rows vs payments | 4,064 both |

The same sums also match for Ryan (Nov) and La Dolce (1–16 Dec). Speed: KPIs about 0.1 s, agents 0.6 s, filtered table up to 1 s, Excel for a month 2.6 s.

### Findings in the data (nothing changed)

- **2 payments (₹91,992) are dated in the future**, one of them 27 Sep 2027, entered Sep 2026, most likely a wrong year. They are missing from every current period until corrected.
- About 70% of payment entries are walk-in medicine sales without a patient record.

### Checks

Build, `check:entity`, lint and the new tests pass (same 2 older HR test failures). Page checked in desktop and phone screenshots with made-up data.

### Questions

2. Can someone correct the 2 future-dated payments?

---

## Part 03 — Patients and patient file

### Built

- Metrics `patients.funnel`, `statusCounts`, `newAdded`, `list`, `pendingDues` (`metrics/patients.js`) and `patients.details` (`metrics/patientDetails.js`); downloads `patients`, `patients.dues`, `patients.prpSessions`; routes under `/api/owner/patients/`.
- Pages `/owner/patients` (journey, KPIs, split by branch / agent / counsellor, list with status tabs and a Dues tab) and `/owner/patients/[id]` (patient file).
- Shared: `StatusBadge`, `datasets/batched.js`; `OwnerParamError` can carry a status (404 for an unknown patient).

### Definitions used

- Status words: Upcoming, Didn't come, Not converted, Booking done, Fully paid, Surgery done (`STATUS_LABELS` in `definitions.js`), in the CRM's existing status colours.
- The journey counts patients with a **visit date** in the period, by their status **today**. "Came for consult" = not Upcoming / Didn't come (the old CONSULTED status counts too, though no patient has it now).
- Pending = `payments.pendingAmount` on booked patients (Booking done, Fully paid, Surgery done), as of now; not limited to the period.
- Patient counts follow the books by the date they count on (visit, surgery or day added). PRP sessions in the download follow the books by each session's date.
- The patient file shows package figures as recorded on the patient and payments in the active books, with a note when the other books hold more.

### Adaptations

- The patient file has its own owner route: one call returns everything the page shows.
- **The assistant's `patients.details` never returns medical details or documents.** Only the page route adds them (part 10 relies on this).
- "Oldest" in the dues list puts patients with no recorded payment first, shown as "No payment recorded".

### Figures cross-checked (Nov 2026, all branches, Combined)

| Check | Result |
|---|---|
| Journey by branch / day / agent / counsellor vs total | Difference 0 for appointments and converted, each (also La Dolce, 1–16 Dec) |
| Status counts vs total | 910 = 910 |
| "Not converted" step vs list filtered to it | 354 = 354 |
| Patients download rows vs appointments | 910 = 910 |
| Dues total vs raw sum of `pendingAmount` on booked patients | 2,108 patients, ₹6,39,82,857.43, both |
| Appointments vs reception / admin dashboards | 910, same |
| Came for consult 898 vs dashboards' "visited" (has a counsellor) 815 | Different rule: 83 patients have paid but no counsellor recorded |
| Converted 544 vs reception's "converted" (has a linked payment) 532 vs super-admin's `readyForSurgery` 252 | Different rules (part 01 audit) |

Speed: journey 0.1 s, list 0.1–0.5 s, dues 0.2–0.8 s, patients Excel for a month 1.3 s, patient file 1.2–2.5 s (receivables and collab lookups; cached 30 s).

### Findings in the data (nothing changed)

- 3 patients are "Surgery done" with a surgery date in the future: the status hook sets Surgery done whenever a surgery date is filled in.
- 136 fully-paid / surgery-done patients have a negative pending amount (paid more than the package, or rounding). They don't appear in Dues.
- 1,243 surgery-done patients have no visit date, so they're in no period of the journey.

### Checks

Build, `check:entity`, lint (`.jsx` too) and tests pass (same 2 older HR failures). Pages checked in screenshots with made-up data.

### Questions

3. Should the 3 future surgery dates be corrected, or are they planned surgeries entered early? If planned, the status hook calls them "Surgery done" too soon.

---

## Part 04 — Team + employee 360

**Files:** `src/lib/owner/metrics/team.js`, `datasets/team.js`, `teamColumns.js`, `team.test.mjs`; `definitions.js` (ROLE_GROUPS, roleGroupOf), `format.js` (formatTenure), `metrics/patients.js` (exports periodMatch, isConsulted, isConverted), `metrics/sales.js` (sales.byGroup accepts the same filters as sales.list, so a person's trend works); routes `/api/owner/team/{headcount,list,performance,payroll,tl-teams,incentives,[id]}`; pages `/owner/team`, `/owner/team/[id]`; `TableFilters.jsx` (FilterSelect `allLabel`).

**Metrics:** team.headcount, team.list, team.performance (as agent / counsellor / surgery), team.details (id, employee ID or name; candidates when several), team.payroll (one month, default this month), team.tlTeams, team.incentives. Downloads: team.employees, team.performance, team.payroll, team.incentives.

**Definitions / adaptations**
- Role is free text (~80 values), so tabs use **role groups** from keyword rules in `definitions.js`. Real mapping today (role → staff count, merged duplicates excluded):

| Group | Roles |
|---|---|
| agents | agent 270, telecaller 48, tele caller 27, sales manager 2, bdm 1, collection sales 1, it sales 1, receptionist cum sales 1 |
| counsellors | counsellor 25, executive consultant 5 |
| doctors | doctor 28, medical director 1 |
| technicians | ot staff 81, implanter 35, technician 24, prp 5, tech 5, prp staff 2, junior lab technician 2, sr lab technician 1, ot helper 1 |
| reception | receptionist 22, cordinator 1, coordinator 1, customer support 1 |
| hr | hr 11, hr recruiter 4, hr generalist 2, trainer 1 |
| finance | accountant 3, mis executive 3, accountant intern 1, mis 1 |
| marketing | digital marketer 1, cameraman 1, marketing 1, seo executive 1 |
| management | team leader 7, clinic manager 2, manager 1, agm 1, center manager 1, store manager 1, ceo 1, gd manager 1, director 1 |
| other | others 51, office boy 13, nursing 8, nurshing 7, house keeping 4, after service 3, maid 2, nursing staff 2, full stack developer 2, housekeeping 1, medicine 1, field boy 1, clinic process 1, d 1, executive assistant 1, collaboration 1, medical 1, stock & medicine 1, pharmacist 1 |

- **Work counts follow the person, not the patient's branch.** A person's appointments/conversions/money count every patient they're recorded on (agent = `personal.reference`, counsellor = `counselling.counsellor`, surgery = any of the six surgery slots), in every branch; the branch filter picks staff by their own branch. Merged duplicates count as the kept employee.
- Agent figures use the Patients rules (appointment = visit date in period; came = consulted statuses; converted = paid something) and the Sales leaderboard for money, so Team, Patients and Sales agree.
- Counsellor package value = final package (`counselling.finlpackage`) of counselled patients who converted.
- Surgeries: one count per surgery per person even if they hold two slots; grafts are counted once per surgery. Grafts are mostly not recorded yet (Nov top doctor: 125 surgeries, 0 grafts).
- **Payroll** = SALARY + INCENTIVE payables with `period` month/year (not createdAt), in the active books, cancelled excluded. Paid/pending from the shared payable aggregation. **Not raised** = active staff with a base salary > 0, joined before the month ended, in the books' branches, with no SALARY payable for that month under any books.
- **TL teams** come from the free-text `tlName` field (only ~50 active staff have one; 8 teams). Manager = TlManagerMap (empty today), else the most common managerName among members (none set today, so blank).
- Patient incentives: `Patient.incentives` rows not cancelled, by incentive date; books via `incentives.branch`.
- Calls column/tab hidden until part 12 (`NEXT_PUBLIC_OWNER_CALLS`). HR record link shows for super-admin only.

**Cross-checks (read-only, live data, Nov 2026, all books):**
- Agent money earned summed over Team = Sales leaderboard total: ₹2,07,72,184 both. One agent's daily trend (sales.byGroup agentId) = their leaderboard figure (₹23,31,761).
- Team appointments 798 vs Patients funnel 910 / converted 467 vs 544: the difference is patients with no agent recorded (shown as "Unattributed" on Sales).
- Payroll Nov: salary raised ₹55,49,508.96 (326 rows) and incentives ₹5,53,368 (52) = raw payable sums. 136 active staff with base salary have no Nov salary raised (₹46,68,500 base).
- Patient incentives Nov: ₹47,000 / 25 rows = raw.
- Headcount 493 active / 246 left = earlier raw count (739 non-merged).
- check:entity passes (375 files); build ok; owner tests 21/21; full suite 95/97 (same 2 old HR failures).
- Speeds: list/performance/payroll 0.5–0.7 s uncached.

**Questions**
4. Role groups: are "sales manager" → agents, "executive consultant" → counsellors, nursing/office boy/pharmacist → other right? "others" (51) and "d" (1) can't be placed — fix the roles in HR, or tell me the rule.
5. Payroll "not raised" uses base salary > 0 and joining date; staff who left mid-month still count if marked active. OK?
6. Only ~50 staff have a TL recorded and no managers are mapped (TlManagerMap empty), so "By TL team" is thin until HR fills those.

---

## Part 05 — Surgery & OT + Inventory

**Files:** `src/lib/owner/metrics/surgery.js`, `metrics/inventory.js`, `datasets/surgery.js` (surgery + inventory downloads); `definitions.js` (LOW_STOCK_UNITS, stockState, stockValue); `metrics/patients.js` (duesRows takes another `match`, used for "waiting for a surgery date"; "oldest" sort now puts patients with no payment on record last — also affects the dues list); `datasets/patients.js` (`patients.prpSessions` now uses the shared PRP loader: paid + unpaid sessions, one dataset for both pages); `TrendChart.jsx` (optional `stack`, `right` axis, `color`, `format` per series); routes `/api/owner/surgery/{kpis,by-group,list,upcoming,prp}`, `/api/owner/inventory/{kpis,list,medicine-sales,movement}`; pages `/owner/surgery`, `/owner/inventory`; tests in `team.test.mjs` (expiry bucketing, low/out, stock value with missing cost).

**Definitions / adaptations**
- **Surgeries done** = surgery date in the period and not in the future (future dates are bookings; none in the period today). Books: `PatientSurgery` date. The existing `/surgery/dashboard` calls only surgeries with a doctor filled "completed" (133 of 272 in Nov) and the rest "scheduled" even when the date is past; the owner panel counts all 272 and shows "139 with no doctor recorded" instead.
- **Grafts** are recorded on few surgeries (50 of 272 in Nov), so the KPI says "recorded for X of Y" and the average is over surgeries with grafts recorded.
- Technique and location are free text; grouped after trim + upper-case ("fue", "FUE " → FUE). Blank = "Not recorded".
- By doctor: a surgery with two doctors counts for each (the split sums to more than the total; said on the panel). Two employee records "DR Panav Talreja" exist and show as two rows — merge them in HR.
- **Waiting for a surgery date** = status Booking done or Fully paid, no surgery date (3,717 today; many are old records). Sorted by longest since last payment.
- **PRP/GFC** uses `loadPrpSessions` as-is (paid = a payment of that procedure by that patient in the period; unpaid = a scheduled session with none). Books by session/payment date.
- **Stock** isn't split by branch or books (location is free text, 27 spellings: e.g. "GD BRANCH", "GD  BRANCH", "BRANCH GD", "GD BRNACH"). The branch filter is hidden on Inventory; medicine sales there are for all branches of the active books.
- Low stock = 1–10 units; out of stock = 0 or less (the stock dashboard's "Running low" = both together: 229 + 44 = 273 ✓).
- **Expired** = expiry date reached. The stock dashboard (`/api/stocks/get`) also counts items **with no expiry date** as expired (53 vs 19 here; 34 items have no expiry). Not changed there (other panel); flagged.
- Item history = the `editors` log on the item (purchases, transfers, edits), the same log `/api/stocks/audit` reads. No separate audit collection exists.

**Cross-checks (read-only, live, Nov 2026, all books)**
- Surgeries 272 = raw count by surgery date; every split (branch/technique/location/week) sums to 272.
- Medicine sales ₹14,21,519 = Sales `byGroup(category)` MEDICINE row ✓ (2,879 sales, 5,254 units).
- Stock: 555 items; value at MRP ₹25,66,602.96 = stock dashboard formula; at cost ₹20,69,908.54 (2 items without cost).
- PRP Nov: 1,601 sessions (266 paid, 1,335 unpaid).
- Checks: build ok, check:entity ok (387 files), 0 lint errors, owner tests pass; suite 97/99 (same 2 old HR failures).
- Speeds uncached: KPIs ~1 s, splits < 0.1 s, list 0.1 s, waiting 0.8 s; "waiting" Excel 6 s (3,717 rows with last-payment lookup).

**Questions**
7. Should "surgery done" need a doctor recorded (like `/surgery/dashboard`), or is a past surgery date enough (current)?
8. Fix the stock dashboard's "expired" count (items without expiry date)? It's another panel, so I didn't touch it.
9. 3,717 paid patients have no surgery date — most look like old records. Should a cutoff apply (e.g. paid in the last 12 months)?

---

## Part 06a — Finance report logic moved to libs (no output change)

**Moved** (code cut and pasted; only the function name and `export` changed):

| Route | Now calls | Lib |
|---|---|---|
| `/api/close-book/pnl` | `getPnl` | `src/lib/finance/reports/pnl.js` |
| `/api/close-book/balance-sheet` | `getBalanceSheet` | `balanceSheet.js` |
| `/api/close-book/cash-flow` | `getCashFlow` (was an inline closure) | `cashFlow.js` |
| `/api/close-book/overview` | `assetsOverview` / `liabilitiesOverview` | `closeBookOverview.js` |
| `/api/payables/summary` | `getPayablesSummary` | `payablesSummary.js` |
| `/api/receivables/summary` | `getReceivablesSummary` | `receivablesSummary.js` |

Routes keep their auth, roles, cache keys, TTLs and responses. `balanceSheet.js` / `cashFlow.js` carry the check:entity exemption note: they get `entity` and pass it to `buildBalanceMatch` / `balanceScopes`.

**Proof:** `scripts/owner/diff-finance-routes.mjs [git-ref]` loads each route as it is at the ref and as it is now, calls `GET` on the live DB with the cache off (read-only) for 20 queries × 3 books, and compares the JSON. Result: **all 60 responses identical**.
Note: the comparison ignores `elapsedMs`, sorts `$group` rows by `_id`, and rounds numbers to the paisa, because those routes don't sort their group rows: the unchanged code returns them in a different order run to run (seen in a sanity run before any change: 6 of 60 differed only in order / last float bits).

---

## Part 06b — Finance pages

**Files:** `src/lib/owner/metrics/finance.js`, `datasets/finance.js`; `src/lib/finance/reports/expenseByHead.js` (moved from `/api/admin/expense-by-head`, checked by the diff script: now **69 of 69 responses identical**); `closeBookOverview.js` exports `advanceRemainingStages`; `metrics/sales.js` exports `kpisFor`; routes `/api/owner/finance/{kpis,pnl,cash-bank,expenses,expense-list,receivables,payables,branch-profit,trend,books-compare,advances-loans,attention}`; page `/owner/finance` (tabs Summary, Profit & Loss, Cash & Bank, Expenses, Money to receive, Money to pay, Advances & Loans, Ryan vs La Dolce — the last only with Combined books).

**No new formula.** Each metric calls an existing function with the same inputs the admin pages send (IST day keys):

| Metric | Wraps |
|---|---|
| finance.kpis | `sales.kpisFor` (money earned), `getCashFlow` (spent, profit = cash-flow "net for period"), `getPnl` (books profit), `getAccountRollup(cash)`, `getReceivablesSummary` / `getPayablesSummary` (ageing=1, as the admin dashboard) |
| finance.pnl | `getPnl` + `getExpenseByHead` |
| finance.cashBank | `getAccountRollup` (cash, loans), `AccountPeriod` last closed, `getInterCompanyDue` + `interCompanyLine` |
| finance.expenses / expenseList | `buildBalanceMatch` (the cash-flow match), costType Expenses, grouped / listed |
| finance.receivables | `getReceivablesSummary` (+ ageing), `buildReceivableGroupedStages(groupBy party)` |
| finance.payables | `liabilitiesOverview` (groups), `getPayablesSummary` (ageing), `buildPayableAggregationStages` (overdue / due soon lists) |
| finance.branchProfit | `getBranchProfitability` (thin wrapper) |
| finance.trend | `getFinanceTrend`, grouped into weeks / months |
| finance.booksCompare | `financeKpis` for RYAN and LADOLCE + `getInterCompanyDue`; returns the "switch to Combined" note otherwise |
| finance.advancesLoans | `assetsOverview` / `liabilitiesOverview` sections |
| finance.attention | the above (overdue = `isOverdueBucket`) |

**Definitions / adaptations**
- **Summary is cash basis, P&L tab is the books (accrual).** Money earned = Sales revenue = cash-flow receipts (equal in every case checked); money spent = cash-flow payments; profit = earned − spent (= admin cash-flow "Net for period"). The close-book P&L also counts bills raised and not paid, so its profit differs (Nov, Combined: cash ₹57,86,990 vs P&L ₹19,28,933). The Profit card shows the P&L figure under it and the ⓘ explains. The pack asked for "revenue − expenses": with revenue = Sales revenue, the only existing expense figure on the same basis is cash-flow payments.
- P&L "income heads / expense sub-types" don't exist in close book (it has 3 totals) — the P&L tab shows income, expense **by head** (the admin dashboard's expense-by-head, which adds up to the P&L expense), profit. Not invented further.
- Expenses tab = payments made (cash basis), so its total = "Money spent". Head = `expense`, sub-type = `expenseType`, payee = `expenseGiver.name`.
- "Profit by branch" is `getBranchProfitability` as the admin uses it: all settled entries including those with no account, so its total (Nov ₹55,09,592) differs from the Summary profit (₹57,86,990).
- Finance libs take one branch or all: "Main branches" / "Collab" show "Pick a branch" on this page.
- Ledger tabs read "as of now" including today's entries (the admin ledger pages read as of the start of the chosen day).

**Cross-checks (read-only, live; ALL, RYAN, LADOLCE books; Nov 2026 all branches, Nov Delhi, 1–16 Dec):**
- finance.kpis.revenue = sales.kpis.revenue in all 9 combinations (e.g. Nov Combined ₹2,61,02,495; Dec Ryan ₹1,21,06,214.93, La Dolce ₹21,06,352.84) and = cash-flow receipts.
- Books profit = `/api/close-book/pnl` in all 9 (Nov Combined ₹19,28,932.82; Nov Delhi −₹69,28,592.87; Dec La Dolce ₹20,42,080.84).
- Cash & bank = cash-book rollup (Combined ₹2,10,24,188.98; Ryan ₹1,92,79,961.14; La Dolce ₹17,44,227.84).
- Payables pending = admin dashboard "Payables" (Combined ₹1,60,91,908.33); receivables pending = dashboard "Receivables" (₹47,82,807.49). Expense heads sum = P&L expense; every expense split, the payment list and the trend sum to money spent / receipts. Downloads: receivables, payables, advances rows sum to the on-screen totals.
- **Two admin pages disagree with each other (not with us), explained to the rupee:**
  - `/admin/liabilities` payables ₹1,58,67,244.43 vs dashboard ₹1,60,91,908.33: (a) the ledger "as of 16 Dec" stops at the start of 16 Dec (today's ₹1,01,411 not in); (b) 2 payables are overpaid by ₹1,23,252.90 in total — the ledger nets that, the dashboard can't go below zero per bill. 1,60,91,908.33 − 1,23,252.90 = 1,59,68,655.43 = the ledger as of now. The "Money to pay" tab groups come from the ledger, the "We owe" card from the dashboard summary.
  - `/admin/assets` receivables ₹46,18,495.49 vs dashboard ₹47,82,807.49: only (a); as of tomorrow they are equal.
- Speeds uncached: KPIs 0.3–0.5 s, payables/attention 0.6–0.8 s; Excel of open payables 6 s (823 rows).

**Questions**
10. Summary profit is cash basis (matches the cash-flow statement); the P&L profit is shown under it. Prefer the P&L figure as the headline?
11. 2 payables are overpaid (₹1,23,252.90): correct them in the admin panel so the two payables totals agree.
12. Accounts not closed in the last 2 months: Cash Book and most banks were last closed 1 Apr 2026 (13 accounts on Combined). Intended?

## Part 07 — Marketing (performance, campaigns, spend entry, lead uploads)

**Built**
- `src/lib/owner/marketing.js`: pure rules (`creditLeads`, `parseLeadDate`, `checkLeadRows`, `planSpend`, `ratio`) with `marketing.test.mjs` (8 tests: credit, "already a patient", two campaigns, phone formats, row checks, dates, spend upsert).
- `src/lib/owner/metrics/marketing.js`: marketing.kpis / campaigns / byGroup / campaignLeads / crmLeads. `datasets/marketing.js`: marketing.campaigns, spend, campaignLeads, crmLeads.
- `src/lib/owner/marketingWrites.js` + routes `/api/owner/marketing/campaigns` (GET/POST), `campaigns/[id]` (PATCH/DELETE), `spend` (GET/PUT), `leads/{validate,commit,batches,batches/[id]/revert,template}`. Read routes: `kpis`, `by-group`, `campaign-table`, `campaign-leads`, `crm-leads`.
- `ownerRoute(..., { write: true })` clears the `owner` cache after a write (used only by these routes).
- Page `/owner/marketing`, tabs Performance / Campaigns / Enter spend / Upload leads (`?tab=` "", campaigns, spend, upload).

**Definitions**
- Ad spend = Σ `AdSpend.amount` with `date` in the period (entered here). Ad payments = expense transactions (`expenseTxnMatch`) with head `Marketing`; a platform filter narrows to expense type `Meta ads` / `Google ads`.
- Lead = `CampaignLead` with `leadDate` in the period (books by `leadDate` + branch). Cohort: outcomes counted up to today.
- Credit: by `phoneNormalized` = `personal.phoneNormalized`; the earliest patient with that phone; the most recent lead dated on or before the patient's `createdAt` gets it. Leads after it = "Already a patient"; earlier leads for a credited phone = "Earlier lead".
- Became patient = credited; came = status not NEW / NOT_VISITED; converted = BOOKING_DONE / SURGERY_BOOKED / CLOSED; earned = revenue payments from the credited patient dated on/after the lead day. CPL = spend ÷ leads; cost per converted = spend ÷ converted; ₹ earned per ₹1 = earned ÷ spend.
- CRM enquiries = `Leads` by `tag` on `createdAt` (no branch field: not split by branch).

**Writes (the only ones in the panel)**
- Campaign: `nameKey` = lower-case name; unique per platform → friendly 409. Delete only with no spend and no leads (else 409 "End it instead"); the Delete button only shows then.
- Spend: one row per (IST day, campaign): the PUT reads the day's rows and updates / inserts / removes (a blank amount removes; extra older duplicates for the same day are removed). No future days.
- Lead upload: parsed in the browser with xlsx (already a dependency); rows sent in chunks of 2,000 (max 20,000 a file). Validate writes nothing. Commit: first chunk creates `UploadBatch` (kind CAMPAIGN_LEAD), later chunks add to it, the last sets status and `sourceSync` (phones that match a patient). Duplicates (same campaign + phone) are skipped by the check and by the unique index. Revert deletes the batch's leads only.
- Adaptation: the pack's `UploadBatch.sourceSync` is used as the match summary; no patient record is ever changed.
- Duplicate-spend check query (should return nothing):
  `db.adspends.aggregate([{$group:{_id:{d:{$dateToString:{date:"$date",format:"%Y-%m-%d",timezone:"Asia/Kolkata"}},c:"$campaignId"},n:{$sum:1}}},{$match:{n:{$gt:1}}}])`

**Data today (read-only counts):** adcampaigns 0, adspends 0, campaignleads 0, uploadbatches 8 (all PAYABLE), leads 13,300 (Google 7,998, Form 4,514, Meta 788 — the last Meta lead 17 May 2026). So spend / lead figures are empty until entered; the page says so and links to the entry tabs. Write paths were tested with the unit tests and screenshots on mock data only — nothing was written to the live database.

**Cross-checks (read-only, live, Nov 2026, all branches)**
- Ad payments ₹47,09,603.97 = `/admin/reports` Expenses report filtered to head Marketing (96 rows, all approved). Meta ads only ₹20,65,454.95.
- CRM enquiries 1,369 (Google 1,350, Form 19) = raw count of `leads` created in Nov (IST).
- Downloads: crmLeads 1,369 rows; the three campaign downloads 0 rows (no data yet).

**Checks:** eslint src+scripts 0 errors; check:entity passes (426 files); build ok; tests 105/107 (the same 2 old HR failures); JSX lint ok.

**Questions**
13. Ad payments in the books (₹47.1 L in Nov) include tools and agencies (Ai Sensy, CX Wizard, Marketing Tools). Keep "Ad payments" as the whole Marketing head, or only Meta ads + Google ads?
14. Meta leads stopped coming into the CRM `Leads` collection on 17 May 2026 (Google still daily). Expected?

## Part 08 — Collab Clinics + HR

**Built**
- Extraction (no output change): `src/lib/finance/reports/collab.js` now holds `computeBalances` (was in `/api/collab-settlement/balances`) and `computeCases` + its helpers (was in `/api/collab-settlement/cases`); both routes call it. `scripts/owner/diff-finance-routes.mjs` now also covers these two routes: **all 90 responses identical** (old vs new, ALL / RYAN / LADOLCE books; 21 of them collab).
- `metrics/collab.js`: collab.kpis / byClinic / cases / settlements. `metrics/hr.js`: hr.kpis / byGroup / candidates / onboarding / joiners. `datasets/collabHr.js`: collab.byClinic, collab.cases, collab.settlements, hr.candidates, hr.onboarding, hr.joiners.
- Routes `/api/owner/collab/{kpis,by-clinic,cases,settlements}` (60 s), `/api/owner/hr/{kpis,by-group,candidates,onboarding,joiners}` (120 s).
- Pages `/owner/collab` (city filter in the bar instead of branch; restart note; KPIs; sortable city table with totals + money-by-city bars; cases (Open now / Created in period) and settlements; a city opens a drawer with the same three for that city) and `/owner/hr` (KPIs, hiring funnel, by position / source / HR person, staff-now card → Team, tabs Candidates / Onboarding / Joiners).
- `OwnerTable`: `rowHref` may return null for a row with nothing to open (it used to push `null`). The marketing leads table now uses it.
- `datasets/patients.js`: 4 unused imports removed (left from part 05).

**Definitions**
- Collab patients / converted / money earned = the patients funnel and sales metrics with branch = the collab city (or all collab cities) — same numbers as the Patients and Sales pages.
- Open cases and balances are *now* (whatever the period); balance = open receivables from the clinic − open payables to it (the collab-settlement Balances logic); + they owe us, − we owe them. City-table case figures = cases created in the period (cancelled left out).
- HR: candidates counted on the day added (IST), with today's status; selection rate = selected ÷ candidates past "Applied"; joined = date of joining in the period; left = inactive staff whose record last changed in the period (approximation, said in the ⓘ); pending documents = onboardings in DOCS_PENDING now. Candidates have no branch: the branch filter applies to staff, onboarding and offers only. HR isn't split by books.
- Source values are normalised for grouping ("qr." = "qr"; blank = not recorded).
- Adaptation: the HR dashboard computations were not extracted: they count days in server time (UTC on Vercel) and the owner panel counts IST days. The counts were compared instead (below).

**Cross-checks (read-only, live, Nov 2026)**
- Collab: what clinics owe us ₹3,97,156 / we owe ₹12,69,383 (net −₹8,72,227) = `/api/collab-settlement/balances` totals; city rows add up to the same net. Open cases 97 = raw. Cases created in Nov 78 = raw (79 less 1 cancelled). Revenue ₹26,11,101 and 235 appointments = Sales / Patients with branch "Collab cities". Settlements: 33, ₹2,22,602 in, ₹5,30,000 out. La Dolce books: all zero, as for the admin routes.
- HR: candidates 911, selected 97 = raw and = `/hr/dashboard` for November (its UTC days give the same 911 this month). Interviewed 592 = `/hr-admin/dashboard` "Interviewed" (same definition). Joined 18 = raw. Downloads: 19 cities, 78 cases, 33 settlements, 911 candidates, 3 onboardings, 18 joiners.

**Data notes**
- No selected candidate is linked to an employee yet (`hiredEmployeeId` empty), so "Joined" in the funnel shows 0; the page says why. Onboarding has 3 records; offer letters 0.
- 20 staff became inactive in Nov by the approximation; there is no exit date to be exact.

**Checks:** eslint src+scripts 0 errors; check:entity passes (439 files); build ok; tests 105/107 (same 2 old HR failures); JSX lint ok; route diff 90/90 identical.

**Questions**
15. Exits use "inactive and last changed in the period". Add an exit date to staff records so this can be exact?
16. Should the Collab page block periods before 1 Nov 2026 for cases/settlements, or is the note enough?

## Part 09 — Overview dashboard + Downloads center

**Built**
- `src/lib/owner/overview.js` + `GET /api/owner/overview` (60 s, default Today): runs sales.kpis, sales.topDays (best day this month), sales.byGroup (daily trend), patients.funnel, surgery.kpis, finance.kpis, marketing.kpis, team.headcount, inventory.kpis, collab.kpis, hr.kpis, sales.agentLeaderboard (agents, counsellors) and the attention list in parallel; every block is `{ data }` or `{ error }`; per-block timings logged outside production.
- Needs attention (only counts > 0, each a link): waiting for a surgery date (surgery.kpis), dues > ₹50k with no payment in 30+ days (`staleDues`, from `duesRows`), overdue payables / receivables 90+ days / unresolved suspense (finance.attention), expired / expiring stock (inventory.kpis), onboardings waiting for documents > 7 days (hr.onboarding), no ad spend entered for yesterday while campaigns are active (marketing.kpis + active campaign count). Thresholds in `definitions.js` `ATTENTION_THRESHOLDS`.
- `/owner/dashboard`: greeting + IST date + books badge, one-sentence summary (template), money row, patients row + funnel bar, daily trend (Today/Yesterday: the month with the day highlighted), top 3 agents / counsellors → team 360, needs attention, department tiles. KPI links carry the same filters.
- Downloads: `/api/owner/export/datasets` (list), `/api/owner/export/count` (60 s; the dataset's own `count` or counting its rows up to the cap), `/api/owner/export/recent` (last 30 `OwnerExportLog`), `columns=` on `/api/owner/export` (validated against the dataset; logged). `/owner/downloads`: search, cards by department with "~N rows" (asked when the card scrolls into view), the chosen download's filters / columns / Excel-CSV, "All raw data" collapsible, recent downloads with "Again" (same dates and filters).
- `datasets/raw.js`: 19 raw datasets (`raw.transactions … raw.deletedLog`). Columns are read from each Mongoose schema (labels like "Personal: visit date"), so new model fields appear by themselves; fields named like password / token / secret / otp / hash are never exported (also inside nested JSON). Finance collections use `withBooks` with `ENTITY_DATE_FIELD`; patients, campaign leads and ad spend use `mergeBranchFilter` on their date; collab uses the clinic rule; the rest are shared. Records stream from a cursor.

**Adaptations**
- The "Ask the assistant" box is left for part 10 (the assistant page doesn't exist yet).
- Downloads center offers a dataset's enum / text filters; person-id filters (agentId, doctorId, employeeId, campaignId) are set from the department pages, whose Download buttons already pass them.
- Overview with "Main branches" / "Collab cities": the Finance block says "Pick a branch" (finance libs take one branch or all); the other blocks show.

**Checks**
- Overview = department pages (same metric calls; live, Nov 2026, all branches): money earned ₹2,61,02,495 = Sales; appointments 910 = Patients; surgeries 272 = Surgery; collab money earned ₹26,11,101 = Collab; HR candidates 911 = HR. Today (16 Dec): ₹8,23,980 from 179 payments, 36 appointments; attention: 3,717 waiting, 390 big dues, 644 overdue payables, 73 receivables 90+, 19 expired, 2 expiring, 302 suspense.
- Killed one metric (hr.kpis made to throw): only the HR block errored, the 13 others loaded. Cold overview ≈ 3.7 s (all blocks in parallel), then cached 60 s.
- Every dataset downloaded once for last month (Nov 2026, Combined, read-only); count = rows in the file for all:

| Dataset | Rows | Count ms | File ms | Size |
|---|---|---|---|---|
| sales.transactions | 4064 | 1787ms | 2146ms | 645KB |
| sales.daily | 30 | 118ms | 81ms | 14KB |
| sales.byAgent | 102 | 393ms | 381ms | 23KB |
| patients | 910 | 261ms | 295ms | 232KB |
| patients.dues | 2108 | 1367ms | 1464ms | 355KB |
| patients.prpSessions | 1601 | 507ms | 363ms | 156KB |
| team.employees | 493 | 515ms | 398ms | 137KB |
| team.performance | 118 | 624ms | 479ms | 37KB |
| team.payroll | 387 | 209ms | 213ms | 59KB |
| team.incentives | 25 | 96ms | 95ms | 12KB |
| surgery.list | 272 | 167ms | 248ms | 60KB |
| surgery.upcoming | 3717 | 2028ms | 1691ms | 580KB |
| inventory.stock | 555 | 90ms | 106ms | 94KB |
| inventory.medicineSales | 65 | 83ms | 103ms | 16KB |
| finance.pnl | 30 | 80ms | 90ms | 12KB |
| finance.cashBank | 13 | 222ms | 234ms | 10KB |
| finance.expenseTransactions | 1421 | 419ms | 284ms | 210KB |
| finance.receivables | 218 | 172ms | 360ms | 34KB |
| finance.payables | 823 | 915ms | 924ms | 118KB |
| finance.advances | 114 | 101ms | 141ms | 21KB |
| finance.borrowings | 59 | 52ms | 71ms | 14KB |
| finance.contras | 397 | 182ms | 152ms | 53KB |
| finance.suspense | 302 | 112ms | 134ms | 41KB |
| marketing.campaigns | 0 | 211ms | 80ms | 10KB |
| marketing.spend | 0 | 28ms | 37ms | 9KB |
| marketing.campaignLeads | 0 | 65ms | 66ms | 10KB |
| marketing.crmLeads | 1369 | 137ms | 220ms | 142KB |
| collab.byClinic | 19 | 290ms | 202ms | 13KB |
| collab.cases | 78 | 202ms | 250ms | 24KB |
| collab.settlements | 33 | 48ms | 48ms | 15KB |
| hr.candidates | 911 | 725ms | 672ms | 129KB |
| hr.onboarding | 3 | 50ms | 66ms | 10KB |
| hr.joiners | 18 | 39ms | 36ms | 11KB |
| raw.transactions | 5592 | 35ms | 4675ms | 2670KB |
| raw.patients | 2129 | 169ms | 4203ms | 1073KB |
| raw.employees | 776 | 41ms | 785ms | 679KB |
| raw.payables | 606 | 46ms | 866ms | 330KB |
| raw.receivables | 315 | 55ms | 283ms | 152KB |
| raw.advances | 286 | 29ms | 342ms | 176KB |
| raw.borrowings | 5 | 89ms | 44ms | 12KB |
| raw.contras | 397 | 31ms | 292ms | 142KB |
| raw.suspense | 14 | 32ms | 43ms | 15KB |
| raw.vendors | 86 | 33ms | 291ms | 101KB |
| raw.stocks | 555 | 34ms | 2436ms | 887KB |
| raw.collabCases | 79 | 33ms | 226ms | 80KB |
| raw.collabSettlements | 33 | 31ms | 54ms | 20KB |
| raw.candidates | 911 | 42ms | 682ms | 364KB |
| raw.onboardings | 0 | 30ms | 38ms | 11KB |
| raw.leads | 1369 | 34ms | 334ms | 232KB |
| raw.campaignLeads | 0 | 33ms | 35ms | 10KB |
| raw.adSpend | 0 | 32ms | 41ms | 10KB |
| raw.deletedLog | 217 | 37ms | 74ms | 65KB |

  No secret column in any raw dataset (checked). raw.transactions 5,592 = raw count of November transactions.
- eslint src+scripts 0 errors; check:entity passes (445 files); build ok; tests 105/107 (same 2 old HR failures); JSX lint ok.

**Questions**
17. The overview's "Top people" includes the placeholder staff records "Ryan" / "Other" (inactive) when patients are booked under them. Hide placeholder records from leaderboards?

## Part 10 — AI engine + assistant page

**Built**
- `src/lib/owner/ai/`: `engine.js` (OpenAI Responses API loop: max 8 rounds, tool calls run in parallel, every output item, reasoning included, appended before the `function_call_output`s; 60 s per call, 15 s per tool, 110 s total; out of rounds → one last answer with `tool_choice: "none"`; daily budget checked before calling), `tools.js` (57 tools: 51 AI metrics + resolve_dates, export_dataset, describe_data, query_data, export_query; dispatcher with timeouts, readable errors, trace, output capping), `systemPrompt.js` (~5,200 characters ≈ 1.5k tokens: IST dates + UTC bounds, books, branches, glossary from `DEFINITIONS` / `STATUS_LABELS` / `ROLE_GROUPS`, tool policy, style per channel), `queryData.js` (guard), `dataCatalog.js` (19 collections; fields read from each schema; business rules), `limits.js`, `ask.js` (conversation + log + files around the engine; shared with part 11), `logs.js`, `gate.js`.
- Models `OwnerAiConversation`, `OwnerAiLog`, `OwnerAiFile` (stores the parameters only; the Excel is built when opened).
- Routes: `POST /api/owner/assistant/ask` (maxDuration 120), `conversations` (GET list / `?id=` with each answer's trace + feedback, PATCH rename, DELETE soft delete; only the signed-in user's web chats), `files/[id]` (rebuilds the Excel in the books it was made in), `logs` (GET rows + tokens per day), `logs/[id]` (PATCH feedback). Assistant routes return 503 "Assistant is turned off" unless `OWNER_AI_ENABLED=true`; files and logs stay readable.
- `/owner/assistant`: chats list (drawer on phones), 8 suggested questions, Enter sends / Shift+Enter new line, "Checking <topic> data…" while waiting, safe markdown (React elements only: tables, bold, lists), file chips, "How I got this", 👍/👎, `?q=` sent once. `/owner/assistant/activity`: tokens per day (web / WhatsApp), questions table with channel / feedback / words / failed-only filters and Download (`ai.logs` dataset, not on the Downloads page and not offered to the AI). Overview: "Ask the assistant" box → `/owner/assistant?q=…`.
- `scripts/owner/ai-eval.mjs`: 25 questions (Hinglish, English, Hindi script, ambiguous period, query_data, no data, medical-data attempt); the expected number is computed by calling the metric directly; read-only (files not saved, nothing logged). Runs only with `OWNER_AI_EVAL=1`.

**OpenAI API shapes (checked against the current docs, 16 Dec 2026)**: flat function tools `{ type, name, description, parameters, strict }`; `function_call` items carry `call_id` and `arguments` as a JSON string; results go back as `{ type: "function_call_output", call_id, output: "<string>" }` after all of the response's output items (reasoning items must be passed back); `include: ["reasoning.encrypted_content"]` for `store: false`; `parallel_tool_calls` defaults to true. The `usage` field names weren't confirmed on the page: the engine reads `input_tokens` / `output_tokens` (with `prompt_tokens` / `completion_tokens` as a fallback).

**Safety**
- The model never computes figures: metric tools do; the prompt forbids totals from partial rows and invented numbers.
- `query_data`: 19 allowlisted collections (never users, logs, owner AI collections, sessions, upload batches); ≤ 15 stages from the allowed list; `$lookup.from` allowlisted; nested `$lookup` / `$facet` pipelines checked the same way; denied operators found at any depth; `$date` / `$oid` converted, other EJSON wrappers refused; books prepended for finance collections (`withBooks` + `ENTITY_DATE_FIELD`); final `$limit 200` (a smaller final limit kept); `maxTimeMS 15000`, no disk use; runs on the native driver.
- **Medical data and documents never reach OpenAI.** Redacted fields (`password`, `sessionVersion`, `tokenHash`, `documents`, `receipts`, `files`, `pdf`, `medical`, `whatsappApprovalMessages`) are refused in pipelines (as keys and as `$field` references) and removed from results at any depth. Every metric result is redacted the same way before the model sees it (`patients.details` returns `medical` / `documents` for the page; the model gets neither). For metric results `receipts` is kept, because there it is money (cash receipts), not files.
- Tool output: arrays cut to 50 rows with `totalRows` / `truncated` / a hint to export; if the text is over 12,000 characters, fewer rows (25 → 12 → 6) so the model always gets whole JSON with the totals after the rows.

**Adaptations**
- "AI Assistant" was already in the sidebar (part 01).
- `buildExport` also accepts a dataset object (for `export_query` files); `fileResponse()` (streamed download) moved from the export route into `export.js` and is used by both routes. Same bytes and headers.
- `OwnerAiFile.collection` is named `sourceCollection` (`collection` is reserved in Mongoose).
- Default `OWNER_AI_DAILY_TOKEN_LIMIT` = 2,000,000 tokens when unset.

**Env (documented only; nothing written to `.env`)**: `OWNER_AI_ENABLED=true` turns the assistant on; `OWNER_AI_MODEL` (falls back to `AI_REVIEW_MODEL`, then `gpt-5.5`); `OWNER_AI_FREEFORM=false` removes describe_data / query_data / export_query; `OWNER_AI_DAILY_TOKEN_LIMIT` (all channels, IST day). Uses the existing `OPENAI_API_KEY`.

**Checks**
- Tests: `queryData.test.mjs` 12 ($out inside $facet, $lookup from users, a denied stage inside a $lookup pipeline, $where deep in $match, disallowed collection, medical fields, $date / $oid, $limit appended / kept, books first, nested redaction, metric redaction keeps money `receipts`, 16 stages / non-array / bad JSON / two-operator stage); `tools.test.mjs` 5 (names valid + unique, freeform off, capping incl. wide rows and whole JSON, date phrases, dispatcher errors + trace); `engine.test.mjs` 4 (mocked fetch: two tool rounds then an answer, with reasoning passed back and call ids matched; budget reached → no OpenAI call; out of rounds; OpenAI error).
- Read-only against the live database (no OpenAI): `sales_kpis` 1–15 Dec ₹1,33,88,587.76 = the metric; a `query_data` revenue pipeline written from the catalogue's rule = the same (2,371 payments); `patients_details` and a `query_data` on a patient with a medical history contain no `medical` / `documents`; the leaderboard (90 agents) reached the model as 25 rows of whole JSON with `totalRows: 90` and the unattributed totals; an `export_query`-style Excel (20 branch rows) built. Catalogue field names checked against the schemas (one wrong, fixed: stock quantities are `totalQuantity`).
- Screens (mock data): empty chat with suggestions, an answer with table / file / trace / feedback (desktop + phone), activity page, overview "Ask" box.
- eslint src+scripts 0 errors; check:entity passes (463 files); build ok; tests 126/128 (same 2 old HR failures); JSX lint ok.
- **Evaluation not run yet** (see question 18). Command: `OWNER_AI_EVAL=1 node --env-file=.env --import ./scripts/entity/alias-loader.mjs scripts/owner/ai-eval.mjs out=docs/owner-panel/ai-eval.md`.

**Questions**
18. The evaluation needs the real OpenAI key and a database. There is no staging database, so it would read the live one (read-only) and send figures, patient and staff names from tool results to OpenAI (about 25 questions, roughly 0.5–1M tokens). OK to run it like that?
19. Daily token limit default: 2,000,000 tokens (all channels) when `OWNER_AI_DAILY_TOKEN_LIMIT` is unset. Different number?
20. The AI photo review summary (rating, verdict, issues) on a patient file is passed to the model with the rest of the file. Keep, or hide it from the assistant too?

## Fixes 01 — after the first review (17 Dec 2026)

All figures: live database, read-only, 1–17 Dec 2026 ("This month" on 17 Dec), all branches, Combined books.

**Fix 1: payroll rows merged.** `team.payroll` builds one row per employee with `mergePayroll()` (`src/lib/owner/payroll.js`, pure): payables raised and "salary not raised" merge into one row (`notRaised` + `baseSalary` set on it); totals, `totalRows` and the `team.payroll` Excel come from the merged rows; `notRaised` = employees with the flag. Dec 2026: 387 rows before, **378 after (378 unique ids)**; 9 employees had both (RAMSHA, Ashu, Rahul, Rahul Soni, RAJIV KUMAR SINGH, RAJIV SINGH, Ravina Adhikari, Sant Vijiy, Yashika). Ashu (`691e9d24164751f6ae6a30b9`) is one row: incentive raised ₹5,000, salary not raised, base ₹30,000. Guard: `OwnerTable` row keys and the Team payroll / leaders and Overview leaders lists now key on id + index, so merged rows can't collide. Test `team.payroll.test.mjs` (incentive only + not raised → 1 row; salary + incentive → 1 row; not raised only → 1 row each).

**Fix 2: cash collected leaves out Bajaj/Fibe.** `FINANCED_METHODS = ["bajaj_loan", "fibe_loan"]` in `definitions.js`: the stored `Transactions.method` codes (the only Bajaj/Fibe method values ever stored). Not derived from account routing: Mumbai routes Bajaj to "Bajjaj Loan ( Mumbai )" and "Mumbai Receipts", so the account isn't a reliable flag. Dec revenue by code: bajaj_loan ₹43,29,937 (Bajaj Loan ₹36,87,421 + Bajjaj Loan (Mumbai) ₹3,81,432 + Mumbai Receipts ₹2,61,084), fibe_loan ₹24,92,851. `cashCollected` = revenue not in `nonCashMethodsSync()` and not financed; new `throughFinance` on `sales.kpis`, every `sales.byGroup` / leaderboard row and `finance.kpis`. UI: "+ ₹X through Bajaj/Fibe" under Cash collected (Overview, Sales, Finance "Money in"); "finance" tag on the Bajaj/Fibe bars of the Sales payment-method split; `sales.daily` Excel has "Through Bajaj/Fibe".
- Check: revenue **₹1,42,12,567.76** = cash collected **₹73,89,779.76** + through Bajaj/Fibe **₹68,22,788.00** + other non-cash **₹0** (the 9 "including package" entries are ₹0). Before: cash collected = ₹1,42,12,567.76.

**Fix 3: one profit, from the books.** `finance.kpis` returns `income`, `expenses`, `profit`, `margin` from `getPnl` (previous period the same way) and `cash: { moneyIn, moneyOut, cashProfit }` (money in = cash collected, money out = the old "spent"); the old `profit` (earned − spent), `receipts`, `spent` and `books` are gone; callers updated (Finance Summary, Ryan vs La Dolce, Overview, AI eval). Finance → Summary: Income · Expenses · Profit · Margin (books); "Cash in hand view": Money in · Money out · Cash profit (smaller cards); then Cash & bank · Owed to us · We owe. Overview money row: Money earned · Cash collected · Expenses (books) · Profit (books) with "Income ₹A − Expenses ₹B" and "Cash profit ₹C" under it. The summary sentence says "profit (books)". "Money spent" is no longer a headline.
- Check: Finance profit **−₹16,53,629.34** = Close Book P&L for 1–17 Dec **−₹16,53,629.34** = Overview profit. Income ₹1,45,46,924.76, expenses ₹1,62,00,554.10, margin −11.4 %. Cash view: in ₹73,89,779.76, out ₹1,12,85,524.31, cash profit −₹38,95,744.55. Before: headline "Profit" ₹29,27,043.45 (cash basis).
- **Single days don't fully work in `getPnl`** (not fixed, so as not to change Close Book): it reads `to` as `new Date("YYYY-MM-DD")`, the start of that day in UTC (5:30 AM IST). Transactions are stored at 00:00 UTC, so they're counted, but payables and receivables (real `createdAt` times) raised on the last day of any period are left out, and on a single day all of them are. 16 Dec: ₹1,01,411 of payables (9) and ₹25,000 of receivables (1) raised that day aren't in its profit (₹6,10,305.10 shown). Close Book and the admin dashboard have the same gap. On a single day the Profit card says "Bills raised this day aren't in the books profit yet" (`SINGLE_DAY_NOTE`). See question 21.

**Fix 4: direct clinic patients.** `DIRECT_CLINIC_EMPLOYEE_IDS = ["691e9d24164751f6ae6a313b"]`: the only record of its kind, "Ryan" (Agent, inactive, Delhi, 1,775 patients referenced); nothing is merged into it; "Aryan" (`696cd5028afb5e6fc6573d0d`) is a real agent; "Other" (`691e9d24164751f6ae6a313d`) is a counsellor placeholder (2,857 patients as counsellor) and was left as it is (question 17). Matched by id only. `sales.agentLeaderboard` / `sales.byGroup(agent)` return a separate `direct` bucket (not ranked; agents + direct + unattributed = all money earned), `patients.funnel(groupBy agent)` has a "Direct clinic patients" row below the agents, then "No agent recorded"; staff lists, headcount and `team.performance` leave the record out; Overview leaders come from the ranked rows. `employeeIds("direct")` resolves to these ids, so the bucket opens its patients / payments. Sales split: the bucket is an amber bar under the agents, then grey Unattributed.
- Team status filter: new default **"Active + worked in period"** (active staff, plus inactive staff with patients added, appointments, money from their patients, counselling, surgeries or a payable raised in the period); "Inactive" badge on such rows. `team.list` / `team.employees` default to it too. Under the staff table (All and Agents tabs): Staff's patients · Direct clinic patients · Unattributed · = Money earned (Sales).
- Check (This month): Team **₹97,62,436.00** + Direct clinic **₹16,53,012.84** (128 paying patients) + Unattributed **₹27,97,118.93** = **₹1,42,12,567.77** = Sales money earned ₹1,42,12,567.76 (1 paisa rounding). Team list: 576 people by default (493 active + 83 inactive who worked). Before: Team (active) ₹79,25,023; "Ryan" ranked first agent at ₹16,53,012.84.

**Fix 5: dues and waiting since 1 Jan 2026.** `DUES_SINCE = "2026-01-01"` and `duesSinceMatch()` (visit date on or after 1 Jan 2026 IST; no visit date → created on or after) in `definitions.js`, applied in `duesMatch` (Patients KPI, Dues tab, `patients.pendingDues`, `patients.dues` Excel, Overview "big dues") and `waitingMatch` (Surgery KPI, `surgery.upcoming`, its Excel, which now reuses `waitingMatch` instead of a copy, Overview "waiting"). ⓘ texts say it. Raw downloads, Patient 360 and receivables unchanged.
- Pending from patients: **2,069 patients, ₹6,37,20,642.24** (before 2,108, ₹6,39,82,857.43). Waiting for surgery date: **3,638** (before 3,717).
- **Finding:** the cutoff removes little because the records aren't old: the CRM's patients start in Dec 2025, and the dues are spread over every month of 2026 (by visit month: Jan 204 patients / ₹59 L, Feb 158 / ₹45 L, … Nov 217 / ₹66 L, Dec 137 / ₹50 L). Waiting patients by visit month: Jan 563, Feb 345, Jun 408, Nov 324 … So ₹6.37 Cr is what booked 2026 patients have recorded as pending (question 22).

**Fix 6: joined.** `joinersMatch(from, to)` in `definitions.js` (date of joining in the IST period, merged excluded, inactive included, direct-clinic id excluded) used by `hr.kpis`, `hr.joiners`, `team.headcount.joinedThisMonth` and the Team card (ⓘ from `DEFINITIONS.joined`). Now **31 = 31**. The difference: Team counted active staff only (Shweta and Anjali, agents who joined 3 Dec and have left: −2) and had no end date (Manisha Kumari, joining 26 Dec, counted early: +1): 31 − 2 + 1 = 30.

**AI**: the glossary is built from `DEFINITIONS`, so it now has Cash collected / Through Bajaj/Fibe / Income, Expenses, Profit (books) / Money in, Money out, Cash profit / Direct clinic patients / the dues and waiting rule / Joined (prompt 6,604 characters ≈ 1.8k tokens). Metric descriptions updated (`finance.kpis`, leaderboard, byGroup, funnel, team list, headcount, pending dues, upcoming). The eval's profit question now expects the books profit only. **The eval was not re-run**: it has never been run (question 18 is open; the assistant isn't enabled).

**Checks**: eslint src+scripts 0 errors; check:entity passes (465 files); build ok; tests 129/131 (same 2 old HR failures; +3 payroll). `/owner/team` was not opened in a browser this time: `next dev` couldn't start a second instance while another one holds `.next/dev/lock` (yours, I assume; I didn't stop it). Data side checked: 378/378 unique payroll ids, and keys can't collide.

**Questions**
21. Close Book's `getPnl` treats `to` as the start of the last day, so payables / receivables raised on the last day are left out (all of them for a single day; also on the admin dashboard). Fix it there (use the end of the IST day)? It would change Close Book figures for every period; the owner panel would follow automatically.
22. Dues and waiting are almost all 2026 records (see Fix 5). Is ₹6.37 Cr pending right, or are many patients' `pendingAmount` values stale (for example closed cases never settled)? If there's a rule to tell those apart, I'll apply it.

## Part 11 — WhatsApp assistant channel (17 Dec 2026)

**What it does.** The owner messages the clinic's WhatsApp Business number (text or voice note) and gets the same answers as `/owner/assistant`; Excel files come as WhatsApp documents. Only numbers in `OWNER_WHATSAPP_NUMBERS` (compared on the last 10 digits) are served; anyone else gets no reply.

**Files.**
- `src/app/api/whatsapp/webhook/route.js`: now reads every message of every entry / change (`routeMessages`), not just `[0]`; status events are ignored. Approval buttons go to the unchanged `handleApprovalButton`. Owner messages are answered in `after()` so Meta gets its `200` at once; `maxDuration = 120`.
- `src/lib/owner/ai/whatsappAgent.js` (pure; everything outside comes in `deps`): routing, commands, chunking, `handleOwnerMessage`. `whatsappDeps.js` wires the real models, WhatsApp, OpenAI transcription and `ask()`.
- `src/models/OwnerAiInbound.js`: one row per message (`waMessageId` unique). Create first; a duplicate key (Meta retry) is skipped silently; status `processing → done | failed`.
- `src/lib/whatsapp.js`: `markReadTyping` (retries without `typing_indicator` if refused), `downloadMedia` (≤ 16 MB), `uploadMedia`, `sendDocument`, all on the existing `WA_API_VERSION`.
- `src/lib/owner/ai/files.js`: the Excel build moved out of the files route (`buildAiFile`), so the panel download and WhatsApp make the same file, in the books it was made in.
- `ask.js`: WhatsApp uses one rolling chat per number; its books come from that chat (`books ryan` sets them, default `ALL`); `resetChat`, `setBooks`, `booksOf`. `engine.js`: optional `totalMs` budget (WhatsApp 75 s, so a voice note before and file uploads after still fit in 120 s).

**Flow.** Dedupe → read receipt + typing → assistant off? "Assistant abhi band hai." → rate limit `owner-wa:<last10>` 20 per 10 min (over: the spec's Hinglish reply; Upstash missing → fails open) → `help`/`madad`/`menu`, `new`/`reset`/`naya`, `books ryan|ladolce|all` → otherwise a question. Voice note: only if `OWNER_AI_VOICE=true` (else "Voice notes abhi band hain…"): download, transcribe (`OWNER_AI_TRANSCRIBE_MODEL`, default `gpt-4o-mini-transcribe`, no language set), reply `🎙️ "<transcript>"`, then answer it. Other types: "Abhi main sirf text aur voice note samajhta hoon." The answer is sent in ≤ 3,800-character pieces cut at line ends, in order, then each file (upload → document); files over 50,000 rows get the "panel ke Downloads se nikaliye" note. Errors: logged in `OwnerAiLog` (the engine's own log, or a `whatsapp` error row) and `OwnerAiInbound.error`; the owner gets only "Maaf kijiye, abhi jawab nahi nikal paya…".

**No session.** Checked: no metric, dataset or export reads `ctx.session` (or anything from NextAuth); only `ownerRoute` does. Nothing needed fixing. WhatsApp's ctx is `{ entity: <the number's books>, actor: { name: "Owner (WhatsApp)", phone } }`.

**Notes for you**
- **Vercel plan:** the route asks for 120 s. That needs Pro (Hobby caps at 60 s). If the project is on Hobby, tell me: I'll set 60 and the engine budget to 40 s.
- **Meta's 24-hour rule:** the owner writes first, so free-form replies are allowed for 24 h after each owner message. Messages the owner didn't start (e.g. an automatic morning summary) need an approved message template; not built, a possible next step.
- **Data:** answers contain clinic business data and go to OpenAI (tool results) and WhatsApp; voice notes go to OpenAI for transcription. Medical data and documents are redacted by the engine (part 10).
- **Env to set** (I didn't touch `.env`): `OWNER_WHATSAPP_NUMBERS` (with country code, comma-separated), `OWNER_AI_ENABLED=true`, optional `OWNER_AI_VOICE=true`, optional `OWNER_AI_TRANSCRIBE_MODEL`. The existing `WA_PHONE_ID`, `WA_ACCESS_TOKEN`, `WA_APP_SECRET`, `OPENAI_API_KEY` are reused.
- The webhook subscription must include the `messages` field. It already does if approval buttons work; confirm in the Meta app dashboard.

**Tests** `whatsappAgent.test.mjs` (8, mocked, no network / DB): 2-message payload; duplicate id skipped; unknown number ignored + approval button still routed to the approval handler; commands (`books ladolce`, `naya`, `madad`, bad books word); chunking keeps order, never cuts a line, ≤ limit; voice off / unsupported type / voice on with transcript echo / rate limit / failure without details; files after the text + "too big" note; `sendDocument` = upload to `/media`, then a `document` message with that id.

**Checks:** eslint src+scripts 0 errors; check:entity passes (469 files); build ok; tests 137/139 (the same 2 old HR failures). Not tested against the real WhatsApp API (needs the env and your phone).

**Manual test**
1. From the owner phone, send "help": the guide with 6 examples and the commands.
2. Send "aaj ki sales": today's sales.
3. Send "last 7 days sales agent wise excel bhejo": a text summary, then an `.xlsx` document.
4. With `OWNER_AI_VOICE=true`, send a voice note "is mahine ka sabse zyada kamai wala din": `🎙️ "…"` then the answer.
5. Send from a non-owner number: no reply.
Also: "books ladolce" then a question (La Dolce figures); "naya" starts fresh; each question appears in Assistant → Activity with channel WhatsApp.

## v2 — Part 01 — Pro design system + department shell (17 Dec 2026)

**Design (owner only).** `src/app/owner/owner.css`, imported once by `src/app/owner/layout.jsx`; the root is `.owner-ui`. It defines the `--o-*` tokens (surfaces, borders, 3 text levels, accent = brand blue, good/bad/warn/info, 6 chart colours), light and `html[data-mode="dark"] .owner-ui`. Inside the scope it also re-points Tailwind's `gray-*`, `white`, `--frame/--canvas/--surface` and radius (8px cards, 6px inputs) to those tokens, so every v1 page and shared `components/ui` piece takes the new look with no markup change. Also inside the scope: white frame with hairline borders, a full-bleed canvas (no inset card), compact 36px table rows, tabular numbers, a focus ring, and no motion under `prefers-reduced-motion`. `globals.css` was not touched.

**Navigation.** `src/lib/owner/nav.js` is the one tree (id, label, href, icon, description, children, `part`, `hidden`; Calls hidden unless `NEXT_PUBLIC_OWNER_CALLS=true`; Collab `ryanOnly`). `findNav(pathname)` gives `{ dept, page }` for headers, placeholders and the part 02 page context. `src/components/owner/OwnerNav.jsx` (replaces `OwnerSidebar`, deleted) renders the shared `AppSidebar` from it.
- `AppSidebar` got two **opt-in** props, used only by the owner panel: `expandable` (a department opens and closes with a chevron, remembered in localStorage `sidebar-items-open`; the active one is always open) and `detailLabel` (the record's name as the last breadcrumb instead of "Details"). Sub-items now honour `exact` (so "Overview" isn't lit on every sub-page). No other panel passes these props or sets `exact` on children, so they render as before.
- Record pages name themselves in the breadcrumbs with `useOwnerCrumb(name)` (patient file, staff file).
- Header search results go to `/owner/clinic/patients/[id]` and `/owner/people/staff/[id]`.

**Routes.**
- Moved (git mv): v1 Sales & Revenue → `/owner/finance/revenue`; Patients (+ `[id]`) → `/owner/clinic/patients`; Team → `/owner/people/staff`; HR → `/owner/people`; the staff file → `src/components/owner/StaffProfile.jsx`, rendered with a lens at `/people/staff/[id]` (Overview), `/sales/agents/[id]` (Sales tab), `/clinic/counsellors/[id]` (Counselling tab), `/surgery/team/[id]` (Surgeries tab). The lens sets the first tab and the back link; same API.
- Dashboard, Marketing, Surgery, Finance, Collab, Inventory, Assistant and Downloads stay where they were (they are the department overviews until their part).
- 61 placeholder routes (one line each, `components/owner/v2/Placeholder.jsx`): title and purpose from `nav.js`, the usual filter bar, "Coming in part NN", **no numbers**. Calls has no route.
- Redirects in `next.config.mjs` (temporary, query kept): `/owner/patients/*` → `/owner/clinic/patients/*`, `/owner/team/*` → `/owner/people/staff/*`, `/owner/hr` → `/owner/people`, `/owner/sales` with `tab`/`groupBy`/`category`/`method` → `/owner/finance/revenue`. Checked with curl on the dev server: all 307 to the right place; plain `/owner/sales` is not redirected.
- Every in-panel link and the overview "needs attention" links point to the new routes.

**Filter bar.** "Reset" added (period back to the page default, all branches, compare on).

**Not built yet, on purpose** (no consumer in this part; each is built in the first part that uses it, so its API fits real data):
- `StatTile` (sparkline, target bar), `SectionCard`, `DeptOverview`, `DetailLayout`, `Pill`: part 05 (Home + Branch 360 are the first users).
- `DataGrid` extras over `OwnerTable` (column order, per-column filters, saved views, preview drawer, row selection, density toggle, totals row): part 06 (first big list). `OwnerTable` already does server paging, sort, column chooser, mobile cards and the pager footer.
- Branch multi-select: `filters.js` holds one branch value; changing it touches every metric's parsing, so I'd do it with part 05 if you want it.
- Alert badges in the nav, bell, Ask AI button: parts 02/03.

**Checks:** `eslint src scripts` 0 errors (7 old warnings; `npm run lint` also lints a stale `.claude/worktrees/agent-…` copy, which has 6 old errors: delete that worktree?); `check:entity` passes (470 files); build ok; tests 137/139 (the same 2 old HR failures); owner tests 63/63.

**Manual checklist** (I couldn't sign in as owner from here, so no screenshots):
1. `/owner/dashboard` light and dark: white sidebar/header with hairline borders, grey page, 8px cards, numbers aligned.
2. Sidebar: Home / Departments / Tools; open Sales with its chevron, reload: it stays open. Visit `/owner/finance/revenue`: Finance opens, "Revenue" lit, "Overview" not.
3. Collapse to the icon rail (tooltips), and on a phone the drawer.
4. `/owner/sales/teams`: "Coming in part 06", filter bar works, Reset works.
5. Open a patient from search: breadcrumb "Departments › Clinic & Counselling › Patients › <name>".
6. `/owner/sales/agents/<id>` opens on the Sales tab with "← Agents"; `/owner/people/staff/<id>` on Overview.
7. Old bookmarks: `/owner/team/<id>`, `/owner/patients`, `/owner/hr`, `/owner/sales?groupBy=agent`.
8. `/admin/dashboard` and `/reception/dashboard` look exactly as before (only the owner layout imports `owner.css`).

## v2 — Part 02 — Page assistant (17 Dec 2026)

**What it does.** On any owner page, "Ask AI" in the top bar (or `Ctrl/⌘ + J`) opens a 420px drawer (full screen on a phone). It knows the department and page, the filters in the address, the books, the open record (patient or staff file) and the KPI values on screen. Empty state: "Explain this page", the open record's chips, then the page's suggestions. Same message renderer as `/owner/assistant` (tables, file chips, "How I got this", 👍/👎). The context line ("Sales › Agents › Ashu (732) · 1 Dec – 17 Dec · Combined") can be switched to "the whole business" and back.

**Files.**
- `src/lib/owner/nav.js`: an `assistant` block (summary, preferred tools, definition keys, 3–6 Hinglish/English suggestions) on **every** page, and a `detail` block (record type, title, its own assistant block) on the 14 lists that have record pages. `RECORD_TYPES` (the allowlist, with the tool that reads one by id: patient → `patients.details`, employee/team leader → `team.details`; the others get theirs in parts 05–11). `findNav` now also returns `assistant`, `detail` and the extra path segments.
- `src/lib/owner/ai/pageContext.js`: `parsePageContext` (route must be an owner page in `nav.js`, or one segment under a page with records; record type in the allowlist, id `[\w.@:-]{1,64}`, label ≤ 80; filters through `parseOwnerFilters`; ≤ 12 visible values; unknown fields rejected), `contextBlock` (the "Where the owner is" prompt block + the explain-mode block), `logPageContext`.
- `systemPrompt.js` / `engine.js` / `ask.js`: `pageContext` and `mode` passed through. No second engine; same tools, budget, rounds and limits.
- `POST /api/owner/assistant/ask`: accepts `pageContext` and `mode` (`ask` | `explain`), rejects any other field. `maxDuration` unchanged (120).
- `OwnerAiLog.pageContext`: `{ route, pattern, recordType, recordId, mode }`. The values on screen are never logged.
- `components/owner/AssistantDock.jsx` (drawer), `AssistantMessage.jsx` (moved out of the Assistant page, shared), `OwnerNav.jsx`: `useRegisterRecord`, `useRegisterVisible` (every `KpiCard` registers its label + shown value + change), `usePageContext`, `useOpenAssistant`. `useOwnerCrumb` from part 01 is replaced by `useRegisterRecord` (one call gives the breadcrumb and the assistant's record).
- `AppSidebar`: one more opt-in prop, `actions` (header controls before the theme picker). Other panels don't pass it.
- `/owner/assistant?c=<id>` opens that chat ("Open in full Assistant" from the drawer).

**Threads.** One per page path (the record id is in the path), the last 10 kept in localStorage (`owner:dock-threads`); a deleted chat is dropped. They are normal web chats, so they also appear in the full Assistant's list.

**Off state.** With `OWNER_AI_ENABLED` not `true`, the drawer says the assistant is off and what the developer sets. No error.

**Explain mode.** Same tools, plus an instruction: what the page shows, each figure (from `DEFINITIONS`), filters and drill-downs, 3 things to check; ≤ ~250 words; Hinglish by default; tools only if a number is needed.

**Not done.** `alerts.list` as a tool (after part 03). The record tools for campaigns, leads, entries, payables, receivables, vendors, clinics, stock and candidates come with parts 06–11; until then the prompt tells the model no tool reads that record by id and to use the list tools or `query_data`. No per-page "Ask AI" header button yet (the top bar button and shortcut work everywhere); it comes with the v2 `PageHeader` in part 05.

**Tests.** `pageContext.test.mjs` (7): unknown routes rejected, list + record pages accepted, filters normalised (defaults, swapped dates, unknown branch → All), record allowlist / id / label, unknown fields, 12-value cap, log keeps no values, every nav assistant block names real metrics and definitions with 3–6 suggestions. `systemPrompt.test.mjs` (3): no block without context; block content (page, filters, `team_details (id: …)`, visible value, "yeh / is page" rule, explain block only in explain mode); the longest page (explain mode, 80-char record label, 12 maximal visible values) stays under 12,000 characters (v1 prompt: ~6,600).

**Eval.** `scripts/owner/ai-eval.mjs` has 10 page-context questions (26–35): agent file "iske kitne patients convert hue", payables "sabse purana overdue", patient dues, Revenue last 7 days "yeh total" (number check), Surgery Delhi this month (number), Finance last month profit (number), Marketing ROAS, Inventory expiry, Collab top clinic, and "Explain this page" on Sales (≤ 320 words). **Not run**: it calls OpenAI with the real key. To run only the new ones: `OWNER_AI_EVAL=1 node --env-file=.env --import ./scripts/entity/alias-loader.mjs scripts/owner/ai-eval.mjs only=26,27,28,29,30,31,32,33,34,35`.

**Checks:** `eslint src scripts` 0 errors (7 old warnings); `check:entity` passes (473 files); build ok; tests 147/149 (the same 2 old HR failures; +10 new).

**Manual test**
1. `/owner/dashboard`, press `Ctrl J`: drawer with "Home · 1 Dec – 17 Dec · Combined", Explain button and 5 suggestions.
2. "Explain this page": a short Hinglish tour of the tiles.
3. `/owner/finance/revenue`, period Last 7 days, ask "yeh total kitna hai?": the last 7 days' money earned (same as the tile).
4. Open a staff file from `/owner/people/staff`: breadcrumb and drawer show the name; chips "Summarise this person's month"…; ask "iske kitne patients convert hue?".
5. Close and reopen on the same page: the thread is still there; "Open in full Assistant" continues it on `/owner/assistant`.
6. "Ask about the whole business instead": the context line says so; questions no longer use the page filters.
7. With `OWNER_AI_ENABLED=false`: the drawer shows the off message.
8. Assistant → Activity: the new questions are logged (the page is stored in the log row, no screen values).

## v2 — Part 03: alerts engine, bell, alerts center (2026-12-17)

**What's built**
- `OwnerAlert` (one doc per rule + scope + books; `key` unique) and `OwnerSetting` (key/value: `alerts:run`, `alerts:lock`, `alerts:rules`).
- 30 rules in `src/lib/owner/alerts/rules/*` (clinic 4, surgery 3, sales 2, marketing 4, finance 10, collab 1, HR 3, inventory 3), listed in `alerts/registry.js`. Each returns findings grouped by scope (branch, agent, campaign, clinic, head, company), with ≤ 50 record items, count, amount and a link to the filtered list.
- `alerts/findings.js` `reconcile()`: new → open; still there → refreshed; snooze over → open; resolved by a person and still happening after 24 h → reopened ("Still happening"); gone → resolved automatically. Rules that fail leave their alerts untouched.
- `alerts/run.js` `runAlerts()`: one run at a time, each rule ≤ 20 s, `Promise.allSettled`, overrides (mute / severity / settings) applied, bulk write, run log.
- API `/api/owner/alerts/`: `summary` (starts a background run via `after()` when the last run is over 15 min old), `list`, `[id]` GET/PATCH (resolve, snooze 1/3/7 days, reopen, note), `run` (GET = Vercel Cron with `Authorization: Bearer $CRON_SECRET`; POST = owner "Refresh alerts"), `rules/[ruleId]` PATCH (for Settings, part 04).
- `vercel.json`: daily cron `30 1 * * *` (07:00 IST).
- UI: bell with critical + warning count and newest 8 (top bar); department badges in the sidebar (opt-in `item.badge` on AppSidebar); `AlertStrip` under the filter bar on every department page (3 rows + "N more", collapse remembered); `/owner/alerts` center (Open / Snoozed / Resolved tabs, department, severity, search, Excel, drawer with records, history, note, resolve / snooze / reopen); `RecordAlerts` on the patient and staff pages (alerts whose items list that record).
- `alerts.list` metric (AI tool) and dataset; tool added to Home and Alerts; the page assistant is told to call it for "what needs attention here?".

**Changed from the spec**
- The lock is a Mongo document (`alerts:lock`, frees itself after 2 min), not Redis `SET NX`.
- Alert routes don't use the Redis response cache (`cacheTtl: 0`): the collection is small and the bell must change right after a resolve.
- `sales.behindTarget` waits for targets (part 04).
- Rule files are entity-exempt: they read all books and tag each finding with its books (`booksOf` = `entityOfRow`); the API filters by the active books.

**Dry run on the database** (`scripts/owner/alerts-dry-run.mjs`, read-only, 2026-12-17 20:52 IST)

| Rule | Findings | ms | Sample |
|---|---|---|---|
| clinic.consultedNotConverted | 18 | 420 | 163 patients consulted 7+ days ago, not converted · Delhi |
| clinic.bookingNotCompleted | 17 | 1227 | 800 bookings not completed in 30+ days · Delhi |
| clinic.missedAppointments | 0 | 50 | |
| clinic.highDuesAging | 1 | 358 | 365 patients owe ₹2,57,85,521, no payment in 45+ days |
| surgery.bookedNoDate | 21 | 3777 | 2,022 paid patients waiting 14+ days for a surgery date · Delhi |
| surgery.tomorrowNoTeam | 0 | 32 | |
| surgery.doneNoDetails | 24 | 101 | 85 surgeries without grafts or technique · VAISHALI |
| sales.agentConversionDrop | 2 | 176 | one agent's conversion fell to 30% (was 80%) |
| sales.agentNoPatients | 2 | 173 | 77 agents added no patient in 7 days · Delhi |
| marketing.* (4 rules) | 0 | 32–48 | no ad spend / leads recorded yet |
| finance.bigDiscount | 2 | 158 | 19 big discounts in 2 days · Delhi |
| finance.deletedEntries | 1 | 57 | 27 finance entries deleted in 2 days |
| finance.backDated | 0 | 58 | |
| finance.payablesOverdue | 3 | 337 | 450 payables overdue · Employees |
| finance.receivablesOld | 1 | 64 | 73 receivables over 90 days old |
| finance.suspenseOpen | 1 | 134 | 299 suspense entries older than 7 days |
| finance.periodNotClosed | 1 | 190 | 10 accounts not closed for last month |
| finance.negativeBalance | 1 | 179 | 2 accounts below zero |
| finance.expenseSpike | 5 | 62 | Salary: ₹14,52,727 in 7 days (usual week ₹6,73,444) |
| finance.noEntriesToday | 0 | 38 | |
| collab.unsettledBalance | 1 | 54 | Bhopal: ₹75,000 we owe, not settled |
| hr.onboardingStuck | 0 | 31 | |
| hr.salaryNotRaised | 2 | 119 | 107 staff without a November 2026 salary payable · Delhi |
| hr.docsIncomplete | 4 | 131 | 305 staff with incomplete documents · Delhi |
| inventory.expired | 1 | 35 | 11 stock items expired with quantity left |
| inventory.expiringSoon | 0 | 32 | |
| inventory.lowStock | 1 | 103 | 231 stock items running low |

Every rule finished under 5 s, so no new indexes are proposed. Several counts are large because old data was never cleaned up (e.g. bookings and surgery dates from earlier years, staff document flags). The owner can raise the thresholds in Settings (part 04) or mute a rule.

**Checks**: eslint 0 errors (7 old warnings); check:entity pass (491 files); tests 154/156 (the same 2 old HR failures; the 7 new alert tests pass); build ok. On the dev server, `/api/owner/alerts/run` returned 401 with no header and with a wrong bearer; POST run and summary returned 401 with no session.

**To do on deploy**: set `CRON_SECRET` in Vercel (Vercel sends it to the cron). Until it is set the cron is refused, and alerts still refresh from page views (15-min staleness).

## v2 — Part 04: settings, targets, alert rule settings (2026-12-17)

**What's built**
- `OwnerTarget` (scope company / branch / tl / agent / counsellor, scopeId, metric, year, month, value, books; unique on all six). Metrics per scope in `SCOPE_METRICS`: agents and TLs have no surgeries target, counsellors have no appointments / new-patient targets.
- `src/lib/owner/targetsMath.js` (client + server): `monthWindow` (IST month; past = full month, current = month to date with today counted, future = no pace), `progressOf` (achievement %, pace %, projected month-end, status: behind = more than 20 points under pace, ahead = 10+ over, otherwise on track).
- `metrics/targets.js`: actuals come from the registry's own metrics: company = `sales.kpis` / `patients.funnel` / `surgery.kpis` / `patients.newAdded`; branch = `sales.byGroup` + `patients.funnel` by branch (surgeries / new patients one call per branch that has such a target); agent = `sales.agentLeaderboard` + funnel by agent (+ patients added from `workStats`); TL = sum of the TL's active agents (`tlName`); counsellor = leaderboard + funnel by counsellor. AI tools `targets.list` and `targets.progress`; glossary entry `pace`.
- API: `GET/PUT /api/owner/settings/targets` (PUT sends only the changed cells; empty = remove), `GET …/template` (the month's sheet, pre-filled), `POST …/import` (reads the sheet and returns rows + errors; nothing saved until Save), `GET /api/owner/targets` (progress, 60 s cache), `GET /api/owner/alerts/rules`.
- `/owner/settings`:
  - **Targets**: month and books pickers, sections Company / Branches / Team leaders / Agents / Counsellors, inline inputs (changed cells highlighted), sticky Save / Discard bar, leave-page and change-month warning, Copy from last month, Set by rule (one value for a section, optionally one branch or TL team), Excel download / upload with preview.
  - **Alert rules**: every rule with severity, limits, last check's count and an on / off switch; the edit dialog has typed limits with defaults, a severity override and Reset to default. Saving re-runs that rule in the background.
  - **WhatsApp**: a note that the allowed numbers are env-only.
- KPI tiles show a thin progress bar with a pace tick and "68% of ₹2.1 Cr target · pace 55%" when the period is This month and a company target (branch All) or a branch target exists. Wired on Home, Revenue, Surgery and Patients; Sales / Clinic grids and Branches follow in parts 05–07.
- Alert rule `sales.behindTarget` (from day 7): one alert per branch, TL, agent, counsellor or company that is behind on any target, per books.

**Changed from the spec**
- Rule overrides stay in the one `alerts:rules` document from part 03, not one key per rule; the last run log stays in `alerts:run`.
- A muted rule now resolves its open alerts on the next run, so muting clears the bell.
- The targets sheet's upload reuses `xlsx` on the server; part 07's upload component doesn't exist yet.
- Targets are per books exactly: a target set for Combined doesn't show while Ryan books are active (its actual would be a different figure).

**Cross-check** (`scripts/owner/targets-crosscheck.mjs`, read-only, Nov 2026, Combined): for the 5 main branches, revenue, cash, converted and surgeries equal `sales.kpis` / `patients.funnel` / `surgery.kpis` for the same branch and month; company revenue = `sales.kpis`; 5 agents' revenue = `sales.byGroup` for that agent. 112 targets' actuals in 2.3 s.

**Checks**: eslint 0 errors (7 old warnings); check:entity pass (499 files); tests 160/162 (the same 2 old HR failures; 6 new target tests pass, including pace day 17 / 31 = 54.8%); build ok; on the dev server all new routes returned 401 without a session. Not clicked through in a browser.

## v2 — Part 05: Home + Branches (2026-12-17)

**What's built**
- **Home** (`/owner/dashboard`, one data call `/api/owner/overview` + the shell's alerts summary): pulse line and one-sentence summary; six business tiles with sparklines and, for This month, target bars; a card per department with its key numbers and alert count; top 8 open alerts; money per day with the day highlighted and, when a company / branch money target exists, a dashed "needed per day" line; a branches strip (5 main branches + all collab cities).
- **`metrics/branches.js`**: `branches.list` and `branches.detail` (both AI tools) and a `branches.list` download. Figures come from `sales.byGroup`, `patients.funnel`, `surgery.byGroup`, `team.headcount`, targets, the `patients.pendingDues` match grouped by branch, and the Close Book P&L (`getPnl`, the function under `finance.kpis`), which does split by branch.
- **`/owner/branches`**: All / Main / Collab, every column sortable, a money-share bar, download. Money and appointments with no known branch are stated under the table.
- **`/owner/branches/[branch]`**: books and staff in the header; Overview, Sales, Clinic, Surgery, Finance, People tabs; links to the department pages with the branch filter; the branch's open alerts on the side. The assistant reads an open branch page with `branches.detail`.
- `KpiCard` takes `spark` and a ready target row.

**Changed from the spec**
- Clinic card shows Appointments / Came / Did not come for the period. "Follow-ups due" has no metric yet; it comes with Follow-ups in part 07.
- The strip lists Gurgaon too (it is a main branch). The collab row has no target %: targets are set per city.
- `finance.branchProfit` is not used: it is money in − money out, not the books profit.
- The salary figure on the HR card is last month's unpaid salary payables (this month's aren't raised yet).
- Surgery tab lists surgeries done and patients waiting for a date; the dated schedule comes in part 08.
- Removed with the v1 layout: the ask box (Ask AI is in the top bar), best day, Top people, and the old "needs attention" counts (`staleDues`, `ATTENTION_THRESHOLDS`), replaced by alerts.
- Sales and Clinic cards open department pages that are still placeholders until parts 06 and 07.

**Cross-check** (`scripts/owner/branches-crosscheck.mjs`, read-only, 1–17 Dec 2026; Combined, Ryan and La Dolce books each): Σ branches = the panel's total for money earned (₹1,50,96,882 Combined), appointments (538, incl. 2 with no known branch), surgeries, dues, books expenses and books profit. Delhi's daily trend adds up to its total.

**Timing** (`scripts/owner/home-timing.mjs`, uncached, 10 runs, from the dev machine, ~28 ms per database round trip)
- Home, Today (default): 0.6–1.8 s, median 1.0 s. **The 1.5 s p95 target is not met: 1 of 10 runs was over it.**
- Home, This month: 1.3–2.5 s, median 2.0 s: **over the target.** Each block alone takes under about 0.5 s; the rest is many queries sharing 10 connections.
- Branches list 1.4–1.7 s; one branch 1.2 s. Responses are cached for 60 s.

**Checks**: eslint 0 errors (7 old warnings); check:entity pass (503 files); tests 162/164 (the same 2 old HR failures; 2 new tests pass); build ok; the three routes return 401 without a session. Not viewed in a browser.

## v2 — Part 06: Sales department (2026-12-17)

**What's built** (`/owner/sales/...`, API `/api/owner/sales-dept/*`, figures in `metrics/salesOrg.js`)
- **Overview**: 7 tiles with the period before, converted per day with conversion %, sales alerts, top teams, top agents, and agents below target (or lowest conversion with 10+ appointments when no agent targets exist).
- **Teams**: managers → team leaders, as a list or a tree down to agents. A team page has Team, Performance, Patients and Targets tabs.
- **Agents**: grid with filters, a total row, saved views and download. An agent page is the staff file with sales tabs: Overview (+ targets), Patients, Funnel, Trend (12 months), Earnings, and rank in the company and team.
- **Patients brought**, **Performance** (leaderboards, targets board, 6-month table, spread of conversion), **Leads** (enquiries matched to patients by phone), **Incentives** (per month).
- Six `salesDept.*` downloads; six assistant tools (`salesOrg.*`). Saved views are kept per login (`OwnerSetting` `views:<email>`).

**Rules used**
- The branch filter is the **patient's** branch, so agents + direct clinic + nobody recorded + other staff always equals the panel's totals. (The staff pages filter by the staff member's own branch.)
- An agent is role group Agents, or Management with patients referenced to them. Agents who left count in their team when they have figures in the period. Team targets and `team.tlTeams` (Home's top team, People) now count them too, so every page agrees.
- Leads use Marketing's credit rule; "came" and "converted" count only patients added after the enquiry.
- Incentives earned and payables raised overlap, so they are never added together.

**Data gaps found**
- **No employee has a manager recorded** and `TlManagerMap` is empty, so all teams sit under "No manager recorded" (0 mismatches to report).
- **155 active agents have no team leader** (48 do). That group brought ₹53.0 L of agents' ₹104.6 L on 1–17 Dec. They are shown as "No team leader".
- ₹29.0 L of money in the period is from patients with nobody recorded (or walk-ins); ₹17.4 L is direct clinic.

**Not built from the spec**: grid density, column order, per-column filters, row selection and the preview drawer (a row opens the full page instead). Calls stay hidden. `salesDept` patients use the existing `/api/owner/patients/list`.

**Cross-check** (`scripts/owner/sales-crosscheck.mjs`, read-only, 1–17 Dec 2026; Combined, Ryan, La Dolce, and Combined with branch Delhi): all equal: money, appointments, came, converted and patients added against `sales.kpis`, `patients.funnel` and `patients.newAdded`; teams = agents = overview = trend; no agent twice; team patients lists = team appointments; team target actuals = team rows; leads = `marketing.crmLeads`.

**Timing** (one run each, uncached, from the dev machine): most pages 0.2–0.6 s, overview 0.3–1.0 s, leads 1.1 s, performance 1.9 s.

**Checks**: eslint 0 errors, 2 old `<img>` warnings; check:entity pass (516 files); tests 168/170 (the same 2 old HR failures; 6 new pass); build ok; every new route returns 401 without a session. Not viewed in a browser, and the assistant was not run.

**Correction to parts 01–05**: the project's eslint config skips `.jsx`, so their "0 errors" covered only `.js`/`.mjs`. All owner pages and components were linted now with `--ext .jsx`: one error (an apostrophe on the Settings page), fixed. The config itself is unchanged.

## v2 — Part 07: Clinic & Counselling (2026-12-17)

**What's built** (`/owner/clinic/...`, API `/api/owner/clinic/*`, figures in `metrics/clinic.js`)
- **Overview**: six tiles, appointments / came / converted per day, today's board by branch, top counsellors, follow-ups with the longest wait.
- **Appointments**: a board for one day (◀ ▶ and a date box) with a column per branch and one for collab cities; a click opens the patient's summary. The List view has the period and filters.
- **Consultations**: split by counsellor, technique and size of the final package, then the list.
- **Counsellors**: grid with targets; a counsellor page with Overview, Consultations, Conversion, Packages and Trend tabs.
- **Follow-ups** and **Dues** (by days since the last payment, by branch, by counsellor).
- **Patients**: saved views. The patient file is now in tabs, with call and WhatsApp links, aftercare (PRP sessions, head wash, bandage removal) and "Ask AI about this patient". The old "Dues" tab is replaced by the Dues page.
- Home's Clinic card now shows **Follow-ups due** (owed from part 05) in place of "Did not come".
- Four `clinic.*` downloads; eight assistant tools.

**Rules used**
- The alert rules `clinic.consultedNotConverted` and `clinic.bookingNotCompleted` call the same functions as Follow-ups, and their links now open that page with the rule's own days. The page's usual range is 3–60 days; the alert's is 7–60, so the page shows more until it is opened from the alert. The alert also leaves out branches under its minimum count (3).
- Patients not seen yet today are "Waiting" on the board. The CRM stores them as "not visited" until they are counselled.
- "Package sold vs suggested" compares the final package with the **quoted** package: no suggested package is recorded.
- `definitions.js` lists the "Other" staff records (names nobody entered). They count in every total, and on the Clinic pages they sit last and are never ranked. Other pages still show them as "Other".

**Data gaps found (1–17 Dec 2026)**
- **207 of 534 consultations have the counsellor "Other"**, and 6 have none: 40% of consultations belong to no named counsellor.
- No appointment times are recorded, and no visit dates after today exist, so the board has nothing for future days.
- 63 consultations have no technique suggested.

**Not built from the spec**: the board's card opens a dialog, not a side drawer. An alert for patients with no branch opens the page for all branches.

**Cross-check** (`scripts/owner/clinic-crosscheck.mjs`, read-only, 1–17 Dec 2026; Combined, Ryan, La Dolce, and Combined with branch Delhi): 96 checks, all equal. Follow-ups = both alert rules run with their own settings (640 and 1,367); today's board = Home's figures; Σ counsellors + none recorded = `patients.funnel` and `sales.kpis`; dues by age, branch and counsellor = `patients.pendingDues` (₹6.40 Cr, 2,072 patients); downloads = lists.

**Timing** (one run each, uncached, from the dev machine): most pages 0.1–0.9 s; Follow-ups 1.2 s; Dues 1.7–2.0 s (it reads the last payment of every patient who owes). Home's new figure takes 0.16 s by itself; Home (10 runs) takes 0.7–1.4 s for Today and 1.1–2.4 s for This month, where the slower runs are still over the 1.5 s target.

**Checks**: eslint (with `.jsx`) 0 errors, 2 old `<img>` warnings; check:entity pass (528 files); tests 170/172 (the same 2 old HR failures; 2 new pass); build ok; all nine routes return 401 without a session. Not viewed in a browser, and the assistant was not run.

## v2 — Part 08: Surgery department (2026-12-17)

**What's built** (`/owner/surgery/...`, API `/api/owner/surgery-dept/*`, figures in `metrics/surgeryDept.js`)
- **Overview**: six tiles, surgeries per day with grafts, today's and tomorrow's OT, who waits longest, top team members.
- **OT schedule**: Day, Week (default) and Month on CSS grid, by location and OT, plus a List with every team column. Colours for scheduled / today / done; a dashed amber outline when no doctor is recorded. A click opens the surgery.
- **Waiting for date**: ages since the last payment, and why someone may have no date (below).
- **Surgeries done**: by doctor, technique, location and grafts, with a "details missing" filter.
- **Surgical team**: surgeries by role; a person's page has Overview, Surgeries, Workload (12 weeks), Co-workers and Pay tabs.
- **Aftercare** and **Photo quality**.
- The branch page has the surgery schedule for the next 60 days (owed from part 05). Six downloads; seven assistant tools.

**Rules used**
- "Likely operated" = a head wash, bandage removal, OT team or grafts are recorded, or PRP / GFC sessions **when a transplant was suggested**. The spec counted any PRP session, but PRP / GFC patients have sessions and never a surgery; they are marked "PRP / GFC only" instead. The total still equals the panel's "Waiting for surgery date".
- The alert `surgery.bookedNoDate` reads the same function as the page; `surgery.doneNoDetails` uses the same condition as "details missing", and its link carries its dates.
- Surgery alerts are now grouped by the patient's branch. They used the typed location ("VAISHALI", "VAISAHLI", "MUMBAI "), which split one branch into several alerts, opened the page for all branches, and filed "MUMBAI " under Ryan's books. Open alerts under the old names close at the next run and new ones open.
- A surgery counts once per person and once in each role. "Other" staff records are never ranked.

**Aftercare: no planned dates exist.** `afterSurgery` holds PRP sessions, head wash and bandage removal; none of the session dates is in the future. So nothing is called due or overdue. The page lists surgeries 30–120 days ago with no session since (recorded on the patient or paid), and head wash / bandage removal recorded or not for surgeries 1–14 days ago.

**Data gaps found (17 Dec 2026)**
- **Only one real future surgery date exists** (22 Dec), so the schedule shows almost only past surgeries. One Delhi patient (`695e4a8c28a04ba776a7a48c`) has a surgery date in the **year 20206**.
- Waiting for a date, 3,647: 492 likely operated, 676 PRP / GFC only, 2,479 with nothing to explain it.
- Nov 2026: 216 of 272 surgeries lack grafts or technique (all 142 of Delhi's); 133 have no doctor.
- Head wash and bandage removal are recorded for 17 of 188 recent surgeries. 430 of 856 patients operated 30–120 days ago have no session since.
- Photo reviews: 5 finished, 8 failed, 7 in progress. The two latest failures (17 Dec) are OpenAI rejecting the API key.

**Not built from the spec**: verdict distribution (verdicts are free sentences; ratings are shown instead). Issues are grouped only when the wording is the same. A click opens a dialog, not a side drawer. Locations and techniques are shown as typed, so spellings are separate bars.

**Fixed on the way**: a row limit meant for the assistant also cut list pages, so some lists showed 50 rows when 100 were asked for (surgeries, stock, collab, HR, finance and marketing lists). `runMetric` now never returns fewer rows than the page size.

**Cross-check** (`scripts/owner/surgery-crosscheck.mjs`, read-only, Nov 2026; Combined, Ryan, La Dolce, and Combined with branch Delhi): 79 checks, all equal. Done = `surgery.kpis`; calendar week = list = surgeries done; waiting = its tiles = the alert; team = staff pages; downloads = lists. The part 07 cross-check still passes.

**Timing** (uncached, from the dev machine): most pages 0.1–2 s. **Waiting for date takes 2–6 s here**: the database answers in under a second, the rest is downloading about 1.7 MB over this machine's connection. Not measured on Vercel.

**Checks**: eslint (with `.jsx`) 0 errors, 2 old `<img>` warnings; check:entity pass (541 files); tests 172/174 (the same 2 old HR failures; 2 new pass); build ok; all ten routes return 401 without a session. The calendar, dialog and workload components were rendered with sample rows and their date steps checked; no page was viewed in a browser, and the assistant was not run.

## v2 — Part 09: Marketing department (2026-12-18)

**What's built** (`/owner/marketing/...`; new figures in `metrics/marketingDept.js`)
- **Overview**: six tiles (ad spend, ad payments in the books, leads, cost per lead, converted, ₹ earned per ₹1), spend vs leads chart, campaigns by ₹ per ₹1, Meta vs Google, and "Is the data complete?" (last spend day, last lead upload, active campaigns with no spend or leads in 7 days). One call: `/api/owner/marketing/overview`.
- **Campaigns** grid (with last spend date, status filter, "New campaign") → **campaign page**: header with edit / end / delete, tabs Performance (tiles, chart, lead funnel), Leads (outcome filter), Spend log (click a day to change it in the existing spend form), Uploads (this campaign's, with revert), Patients; alerts and "Ask AI" on the right.
- **Leads** grid → **lead page**: facts and extra columns from the upload, the journey (lead → patient added → visit → counselling → payments → surgery, from the patient with that phone), other campaigns of the phone, a note where calls will go.
- **Ad spend**: the existing daily entry grid, the month by day × campaign (click a cell to open that day above), totals by platform and branch, and entered spend vs ad payments per month and platform with an ⓘ on timing. The alert "Ad spend not entered" now opens the missing day here.
- **Uploads**: the existing upload form and history, unchanged.
- **Meta vs Google**: side by side, last 6 months per platform, by branch.
- **Website enquiries**: the Sales → Leads component and metric (`components/owner/sales/Enquiries.jsx`, `salesOrg.leads`), with a marketing view: by source with % converted.
- The data entry from part 07 moved unchanged to `components/owner/marketing/entry.jsx`; only small props were added (a chosen day, a campaign filter for uploads, the saved id).

**New metrics**: `marketing.campaignDetail`, `marketing.leadDetail`, `marketing.spendMatrix`, `marketing.reconciliation`, `marketing.platforms` (all `ai: true`); `marketing.campaigns` gains `lastSpend`, `marketing.campaignLeads` gains search and sort, `salesOrg.leads` gains `sources`. Datasets: `marketing.spendMatrix`, `marketing.reconciliation`; campaigns / spend / leads downloads take the new filters. The assistant can read a campaign or a lead by id from its page.

**Rules**
- Ad payments on the overview stay the whole Marketing head, as in part 07 (question 13 is still open). The reconciliation compares only Meta ads / Google ads and lists the rest (tools, agencies) separately.
- "Leads not uploaded" ignores reverted and failed uploads (it counted them before).
- A campaign row only appears in the books its branch belongs to, unless it has spend or leads there.

**Not built from the spec**: the spend log edits a day in the existing spend form (a dialog), not inline in the row.

**Data today**: 0 campaigns, 0 ad spend entries, 0 campaign leads. So the campaign, lead, spend and platform figures are empty until the team enters them; the pages say so. Ad payments (Nov 2026: Meta ₹20,65,454.95, Google ₹22,58,662, other ₹3,85,487.02) and enquiries (Nov: Google 1,350 with 19 converted, Form 19) show already.

**Cross-check** (`scripts/owner/marketing-crosscheck.mjs`, read-only, Nov 2026; Combined, Ryan, La Dolce, Combined Delhi): 62 checks, all equal: overview = `marketing.kpis`; Σ campaigns = overview; platforms = overview; each platform's payments = `marketing.kpis` with that platform; reconciliation = overview; matrix month = Σ AdSpend; enquiry sources = enquiries = `marketing.crmLeads`; downloads = pages. **With no campaign data, the campaign page = grid row and lead page checks had nothing to compare**; the new pure parts (spend matrix, reconciliation) have unit tests. Run the script again after the first week of real entries.

**Timing** (uncached, dev machine): overview 0.1–0.4 s, platforms up to 0.4 s, others under 0.1 s (empty collections).

**Checks**: eslint (with `.jsx`) 0 errors, 2 old `<img>` warnings; check:entity pass (549 files); tests 174/176 (the same 2 old HR failures; 2 new pass); build ok; the six new routes return 401 without a session. No page viewed in a browser; nothing written to the database.

## v2 — Part 10a: finance report extractions (no output change)

Four admin routes did their sums inside the route. That code now lives in `src/lib/finance/reports/`, so the owner panel can call the same code:

| Route | Library |
|---|---|
| `GET /api/close-book/ledger` | `ledger.js` → `computeLedger` |
| `GET /api/close-book/accounts` | `accountsRollup.js` → `computeAccountsRollup` |
| `GET /api/close-book/opening-balance` (read only; POST unchanged) | `openingBalances.js` → `getOpeningBalanceSeeds` |
| `GET /api/receipts-payments/reconciliation` | `reconciliation.js` → `computeReconciliation` (takes `entity` and the caller's `branchFilter` in place of the session) |

Each route keeps its checks (login, role, required inputs, readable account) and its cache key. The code was moved as it was; only imports changed.

**Check**: `scripts/owner/diff-finance-routes.mjs` (from v1 06a) now covers these four routes too: ledger (Cash Book for Nov, page 3, Delhi + Cash, Bajaj Loan in December), accounts (Nov, Delhi, 30-day series), opening balances (all, Delhi, Mumbai) and reconciliation (Nov, Mumbai in December). Each was run for Combined, Ryan and La Dolce, comparing HEAD with the working copy. **All 126 responses identical.** check:entity pass (553 files; `accountsRollup.js` is marked exempt because it passes `entity` to the balance libs, which do the filtering); tests 174/176 (the same 2 old HR failures); build ok.

## v2 — Part 10b: Finance department

Read-only. Every figure is from the finance libraries (`src/lib/finance/reports/*`, accountRollup, payable / receivable aggregation, cashFlowAggregation); nothing adds a formula.

**Files**
- Metrics: `src/lib/owner/metrics/financeDept.js` (overview, transactions, transactionDetail, closeBookOverview, pnlHead, balanceSheet, cashFlow, periodStatus, reconciliation, accountsList, accountLedger, accountSeries, audit, books) and `financeDocs.js` (receivableList / Detail, payableList / Detail, expenseTree, loansFinanceCompanies, advances, borrowings, suspense, vendors, vendorDetail). All take `ctx.entity`; all `ai: true`.
- Downloads: `src/lib/owner/datasets/financeDept.js`: `finance.transactions`, `finance.accountLedger` (the same 20 columns as the admin close-book Excel), `finance.balanceSheet`, `finance.cashFlow`, `finance.periodStatus`, `finance.vendors`, `finance.audit`. Payables, receivables, advances, borrowings and suspense use the v1 downloads.
- 25 routes under `/api/owner/finance/…` (cache 120 s for balances / close book, 30 s for lists).
- Pages: overview (one call), transactions + `[id]`, close book (Overview, P&L, Balance sheet, Cash flow, Period status, Reconciliation tabs), accounts + `[account]` ledger, receivables + `[id]`, payables (All / Rent & utilities / Employees / Vendors & other) + `[id]`, expenses drill-down, loans & advances (Bajaj / Fibe, advances, borrowings, each with a detail dialog), suspense, vendors + `[id]`, Ryan vs La Dolce, audit (Deleted / Edited / Back-dated / In closed periods). Revenue page unchanged. `components/owner/finance/financeUi.jsx`; `lib/owner/financeText.js` (ledger row wording, as the admin close book).
- nav.js: part markers removed; each finance page's assistant uses the new metrics; `transaction`, `account`, `receivable`, `payable`, `vendor` records now have a lookup tool.
- Shared libraries, each with an option that is off by default (old output unchanged, checked old vs new on the same inputs: 15 of 15 identical): `getExpenseByHead({ head })` splits one head by sub-type; `computeLedger(…, { byDay, lockReasons })` returns one balance per day (the balance chart: 0.25 s instead of 6.8 s) or skips the per-row lock lookup (the download); `paymentsMatch({ vendor })`.

**Coverage (admin finance pages → owner)**

| Admin page: figure / table | Owner |
|---|---|
| Close book · Account ledger: opening, in, out, closing, every row with running balance, category / method / branch filters, Excel | Accounts → ledger page (one account; admin can merge several into one ledger, the owner page can't) |
| Close book · Balance sheet: per account opening / in / out / closing, totals, entries with no account, inter-company line, Excel | Close book → Balance sheet |
| Close book · Closed periods, close / reopen, opening balances | Close book → Period status (read-only: last close, by whom, opening used, reopens, opening entered, not closed for last month) |
| Close book · Cash Book email report (an action) | Not covered (action) |
| Assets overview: cash & bank, receivables, advances, loan accounts, ageing, top documents, entries with no account | Close book → Overview; Receivables (ageing tiles); Accounts |
| Assets · Cash book: per account opening / movement / settled / closing | Accounts |
| Assets · Loan accounts: opening, drawn, repaid, balance per lender | Loans & advances → Bajaj / Fibe |
| Assets · Receivables: grouped by category / party, document detail | Receivables (filters: status, age, purpose, search) → receivable page |
| Assets · Advances: open advances, remaining, settlements | Loans & advances → Advances given (+ detail) |
| Liabilities overview: rent, employees, other, suspense, borrowings, ageing, top documents | Close book → Overview; Payables tabs |
| Liabilities · Payables (rent / employees / other) with document detail | Payables tabs → payable page |
| Liabilities · Borrowings | Loans & advances → Borrowings (+ entries) |
| Liabilities · Suspense | Suspense (open first, then resolved) |
| Financing: advances / borrowings / payables / receivables lists (and create) | The lists above (create: admin only) |
| Vouchers: create payables / receivables | Not covered (writes). They have no voucher numbers; the documents show on the payable / receivable pages |
| Receipts: grouped by category / sub-type / account, cash reconciliation | Transactions (money in), Revenue page, Close book → Reconciliation |
| Payments: grouped by head / sub-type / account, cash reconciliation | Expenses drill-down, Close book → Reconciliation |
| Deleted data: deleted transplant entries (legacy `Audit` copies, 771) | Audit → Deleted reads DeleteLog (2,497 records of every kind, 1,924 of them entries); the 771 legacy copies are not listed separately |
| Reports: financial Excel reports | Not covered here (admin Reports stay as they are) |

**Cross-check** (`scripts/owner/finance-crosscheck.mjs`, read-only, Nov 2026, Combined / Ryan / La Dolce): **152 checks, all equal**: P&L income / expense / profit = `/api/close-book/pnl`; cash flow = `/api/close-book/cash-flow`; balance sheet total and every account's closing = `/api/close-book/balance-sheet`; reconciliation (opening, closing, contra, suspense, borrowing, advance, Bajaj / Fibe) = `/api/receipts-payments/reconciliation`, receipts / payments = `/api/receipts|payments/grouped`; every account's balance now = `/api/close-book/accounts`; Cash Book ledger opening / closing = `/api/close-book/ledger`; all pages of the Cash Book ledger read: every row's running balance = opening + Σ signed amounts so far, the last = closing, opening + in − out = closing; the chart's last day = closing; payables pending per group and receivables pending = the admin Liabilities / Assets overviews; downloads have as many rows as the pages.

**Payables / receivables "pending"**: the admin overview figure is net: a bill paid more than its amount reduces the total. The owner list adds up the open bills only (Rent & utilities in Nov: open ₹11,65,920, net ₹10,47,667.10). The page shows both (the net figure in the tile's note), and the cross-check compares the net one.

**Unit tests** (`metrics/financeDept.test.mjs`, 3): daily ledger balance = opening + Σ in − Σ out, carried over days with no entry; period status (seeds apart, last close, reopen history, behind); expense tree adds up with the previous period.

**Not as the spec**: the overview chart is money in vs money out through the accounts per day / week (books income per day would need a P&L per day; no library does that). Transactions take one flag at a time. "Edited" in Audit lists edits to entries; edits to payables / receivables are on their own pages (history). The collab case of a receivable / entry shows its id; the collab pages come in part 11.

**Data today**: no account period has ever been closed (the 8 AccountPeriod rows are all opening balances), so Period status marks every account and "In closed periods" is empty. Nov 2026: 52 back-dated entries, 372 edits, 217 deletions. Entry `6ab8dd2c495bc330eae60986` is dated 27 Sep **2027** (entered 27 Sep 2026).

**Checks**: eslint (with `.jsx`) 0 errors, 2 old `<img>` warnings; check:entity pass (583 files); tests 177/179 (the same 2 old HR failures; 3 new pass); build ok; the 22 new routes checked return 401 without a session; 10a diff script still all identical. No page viewed in a browser; nothing written to the database.

**Timing** (uncached, dev machine, Nov): overview 1.6–1.8 s (over the 1.5 s target: it computes the summary for this and the previous period; cached 120 s), close book overview 0.7 s, reconciliation 0.8–1.0 s, ledger page 0.4–1.5 s (the admin per-row period-lock check), all others under 0.5 s.

## v2 — Part 11: Collab, HR & People, Inventory

Read-only. The v1 metrics and definitions stay (including the Nov 2026 collab restart note); the new metrics reuse them and the collab / payable / receivable libraries.

**Collab** (`/owner/collab`)
- Overview (one call, `collab.overview`): patients, converted, money earned, open cases, balance with clinics (green / red by direction), settled in period; money earned by city; balance per clinic. Collab alerts show in the strip.
- Clinics grid (`collab.byClinic`, now with the last settlement date) → clinic page `/collab/clinics/[city]` with tabs Overview (tiles, money earned trend, balance and all-time amounts, last settlement), Patients (visit in period at the city), Cases, Settlements, Balance statement.
- Balance statement (`collab.balanceStatement`): every collab receivable (+) and payable (−) with the clinic on the day it was raised and every payment / settlement against it, oldest first, with a running balance. Payment lines are the rows the receivable / payable stages count; money paid beyond a document's amount, and anything settled by an advance / borrowing (none today), get their own lines, so the closing always equals the clinic's balance.
- Cases page: grid + case drawer (`collab.caseDetail`: package, share, collections, receivable / payable and status, linked finance entries, settlements covering it, history). Settlements page: grid + drawer (cases covered with patients, the finance entries it made).
- New metrics: `collab.overview`, `collab.clinicDetail` (ai), `collab.balanceStatement` (ai), `collab.caseDetail` (ai). `collab.settlements` rows now carry the covered cases and generated entries.

**HR & People** (`/owner/people`)
- Overview (one call, `hr.overview`): active staff, joined this month, exits, open positions (candidates in process now: applied, interview scheduled, on hold), pending documents, last month's salary pending (+ not raised); hiring funnel; staff by role group and by branch. HR alerts show in the strip.
- Staff directory: role tabs as before, plus TL, tenure and documents columns in the All tab, and a Documents filter (`team.list` / `team.employees` take `documents`), so the "documents incomplete" alert link now filters. Payroll moved to its own page.
- Staff profile: new Documents (HR onboarding checklist, status, files, who checked) and Offer letter (versions, status, PDF, emailed) tabs.
- Hiring: read-only board (`hr.pipeline`: Applied, Interview scheduled, Selected, Rejected, On hold, Joined; count + newest 30 cards per column) and the candidate grid → candidate page (`hr.candidateDetail`: profile, interview scores, salary previous / expected / final, HR person and comments, onboarding documents, employee link). Only one interview round is recorded per candidate, so "rounds" shows that one.
- Onboarding: status chips, "Stuck 7+ days" (the alert's link now works: `hr.onboarding` takes `stuck`), document progress bar, link status (open / expired), offer letter status; rows open the employee or candidate.
- Joiners & exits: joiners grid, exits grid (`hr.exits`: inactive staff whose record last changed in the period, the same approximation as v1) and joined vs left per month for 12 months.
- Payroll: month picker; salary + incentive raised / paid / pending per person; "Salary not raised" tab. **Fixed the v1 limit**: `team.payroll` now pages on the server (`page`, `pageSize` ≤ 200, default 50; `only=notRaised`; `q`) and returns `total` and totals over everyone, so the grid shows "1–50 of N". The download is still every row.

**Inventory** (`/owner/inventory`)
- Overview (one call, `inventory.overview`): items, stock value at cost, low, out, expired, expiring in 30 days; expiry buckets with value; top 8 medicines sold. Expiry alerts show in the strip.
- Stock: grid with status tabs and location filter → item page (`inventory.stockDetail`: facts, value, expiry, vendors → vendor page, sold all-time and per month for 12 months, latest 100 sales, change history). No separate audits or transfers are kept: they show as quantity / location edits.
- Expiry: expired / 30 / 31–60 / 61–90 days with value at cost (`inventory.expiry`), items soonest first.
- Medicine sales: by medicine (→ item page), day (→ Transactions for that day, Medicine) or branch (→ Transactions, Medicine).

**Nav**: part markers removed; assistants use the new metrics; `collabClinic`, `candidate` and `stock` records now have a lookup tool.

**Checks** (`scripts/owner/people-collab-crosscheck.mjs`, read-only, Nov 2026, Combined / Ryan / La Dolce): **172 checks, all equal**:
- every collab city: clinic page balance = `collab.byClinic` balance, and the balance statement's closing = that balance;
- payroll paging, everyone and not-raised: pages 1..n hold every row once, in the unpaged order, no duplicates; `total` = rows; totals the same on every page and = the unpaged totals;
- hiring board: Applied, Interview scheduled, Rejected, On hold = `hr.byGroup(status)`; Selected + Joined = Selected; all columns = all candidates.
Unit tests (`metrics/collabDept.test.mjs`, 2): statement closing = Σ receivable pending − Σ payable pending with overpaid / other-settled lines, running balance adds up; expiry buckets.
eslint 0 errors (2 old `<img>` warnings); check:entity pass (597 files); the 12 new routes checked return 401 without a session; tests 179 of 181 pass (the same 2 old HR failures; 2 new pass); build ok. No page viewed in a browser; nothing written to the database.

**Timing** (uncached, dev machine): collab overview 1.2 s, clinic page 1.2 s, balance statement 1.2 s (the receivable / payable stages over every collab document), everything else under 0.25 s.

**Data notes**: no candidate is linked to an employee yet (`hiredEmployeeId`), so the Joined column is empty and "Selected" holds everyone selected; no offer letters are issued in the period. Stock item "MINBUR F 5" sold 920 units for ₹6,44,817 (about ₹700 a unit) with an MRP of ₹199.5: its MRP or the sale prices look wrong.

## v2 — Part 12: Cleanup, AI update, downloads

**Cleanup**
- The v1 pages `/owner/patients`, `/owner/team`, `/owner/hr` and the old revenue `/owner/sales` were already gone; their redirects (part 01) still work (checked below).
- Deleted `components/owner/v2/Placeholder.jsx` (nothing imports it). No "Coming in part NN" remains; Calls stays hidden behind `NEXT_PUBLIC_OWNER_CALLS` and has no route.
- Unused exports removed: `CONVERTED_STATUS_MATCH`, `ACTIVE_EMPLOYEE_MATCH` (matches.js), `TRACKING_FROM` (collab.js); `salesBase`, `CITY_OPTIONS`, `EXPIRY_BUCKETS`, `BOARD` are no longer exported (used only in their file). The `inventory.movement` metric is removed (no page or assistant question used it).
- **API routes removed** (nothing in the app, scripts or cron calls them; their metrics stay where pages or the assistant use them): `collab/kpis`, `finance/advances-loans`, `finance/attention`, `finance/books-compare`, `finance/branch-profit`, `finance/cash-bank`, `finance/expenses`, `finance/kpis`, `finance/trend`, `hr/by-group`, `inventory/movement`, `marketing/by-group`, `marketing/crm-leads`, `marketing/kpis`, `sales/agents`, `surgery/by-group`, `surgery/kpis`, `surgery/prp`. They now return 404.

**AI assistant**
- 120 tools (every `ai: true` metric plus the general tools); `tools.test.mjs` now fails above OpenAI's 128. System prompt 6,866 characters (the existing cap test on the longest page passes).
- Glossary: direct clinic, through Bajaj/Fibe, books profit vs cash profit, dues since 1 Jan 2026, pace / targets were there; added **Alerts**.
- Every nav page has an assistant block (the existing `pageContext.test.mjs` check).
- `ai-eval.mjs`: 10 new questions (the 6 in the brief + Jaipur clinic balance, last month's salary pending, stock expiring in 30 days, a candidate's interview score from the candidate page); 3 older page questions also accept the new tools. Every tool name in the eval exists, and every expected value computes. **The eval itself was not run**: it calls OpenAI (cost), so the ≥ 90% pass rate is unverified. Run: `node --env-file=.env --import ./scripts/entity/alias-loader.mjs scripts/owner/ai-eval.mjs`.

**Downloads**
- The Downloads page groups by nav department and order: Sales, Clinic & Counselling (clinic + patients), Surgery, Marketing, Finance, Collab, HR & People (HR + team), Inventory, Tools; raw data stays in its own section.
- Grid downloads already sent the grid's filters; they now also leave out the grid's hidden columns (and a saved view's): the export takes `hide=a,b` (keys the dataset doesn't have are ignored; unit test). The staff download now sends all the grid's filters (before, only Documents).

**Alert links fixed** (found in QA, below)
- Expired / expiring stock: the alert counts items with units left; its list also showed 0-unit items (11 vs 19). The stock list takes `inStock` ("With units left" chip) and the alerts link with it.
- Staff documents incomplete: the alert counts active staff who joined before the grace period (15 days); the list showed everyone (310 vs 547). The list takes `joinedBefore` (chip), the link adds `active=active&joinedBefore=…`, and the alert now uses the same IST-day boundary.
- Salary not raised: the link opens the payroll page's "not raised" tab.

## v2 QA

Run 2026-12-18 against the live database, **read-only** (nothing written). This month = 1–18 Dec 2026, last month = Nov 2026.

1. **Navigation**: from a production build, the v1 redirects work (`/owner/patients[/id]` → clinic patients, `/owner/team[/id]` → staff, `/owner/hr` → people, `/owner/sales?tab=…` → finance revenue), and every `/owner/**` page sends a signed-out visitor to sign-in. **Not done**: opening each page in light and dark and checking breadcrumbs needs a browser session.
2. **Numbers**, Combined / Ryan / La Dolce, both months:

   | Check | Result |
   |---|---|
   | Home tiles = department overview tiles (`scripts/owner/home-crosscheck.mjs`, new): finance, sales money, patients funnel, surgery, marketing, headcount, salary pending, inventory, collab; All and Delhi | 54 + 54 equal |
   | Finance (= close book, Σ branches, books) `finance-crosscheck` | Dec 150, Nov 152 equal |
   | Branches: Σ branches = company `branches-crosscheck` | equal (both) |
   | Sales: Σ agents + direct + unattributed = revenue `sales-crosscheck` | Dec equal; Nov 1 difference* |
   | Clinic `clinic-crosscheck` | Dec equal; Nov 2 differences* |
   | Surgery 79 / Marketing 62 | equal (both) |
   | Collab, payroll paging, hiring board `people-collab-crosscheck` | Dec 178, Nov 172 equal |
   | Targets, every scope `targets-crosscheck` (Nov and Dec × 3 books) | equal |

   \* All three are the scripts' "this month's bar = row" checks, which compare a detail page's latest monthly bar (always the current month) with the row for the chosen period. They only apply when the period is the current month, and for December they are equal. Not a panel error.
3. **Alerts**: all 31 rules run without errors (`alerts-dry-run`). Counts were compared with their linked lists for the HR and inventory rules after the fixes above: equal. Known gaps: (a) a finding for staff or patients with **no branch** links to the list with no branch filter, so the list shows every branch (the panel has no "no branch" filter; adding one touches about 34 branch filters); (b) Mumbai can show two findings (Ryan books before 1 Dec, La Dolce after); in Combined books, each one's link shows both. **Not done**: snooze / resolve / reopen and the bell following the books switcher. They write to the database, and the unit tests from part 03 cover them.
4. **Page assistant**: not run (OpenAI cost and a signed-in browser). Covered by unit tests for page context and the off state.
5. **Targets**: not set. The only database is the live one, and setting targets would write to it. `targets-crosscheck` confirms actuals = the panel's figures; the `behindTarget` rule runs (0 findings: no targets are set).
6. **Performance** (`scripts/owner/qa-timing.mjs`, new; 10 uncached runs, This month, all branches, dev machine → Atlas):

   | Endpoint | p50 ms | p95 ms |
   |---|---|---|
   | Home | 968 | 1,266 |
   | Sales overview | 224 | 298 |
   | Clinic overview | 443 | 538 |
   | Surgery overview | 887 | 1,024 |
   | Marketing overview | 86 | 95 |
   | Finance overview | 1,476 | 1,764 |
   | Collab overview | 172 | 365 |
   | HR overview | 191 | 282 |
   | Inventory overview | 109 | 132 |
   | Branches | 1,021 | 1,095 |
   | Patients list | 68 | 75 |
   | Finance transactions | 84 | 101 |
   | Staff list | 182 | 196 |
   | Sales agents | 168 | 234 |
   | Payables | 307 | 334 |
   | Collab balance statement | 83 | 93 |

   Nothing is over 2 s. Finance overview is over the 1.5 s target: it runs the close-book P&L and the cash and bank balances (shared finance libraries) uncached. The route caches it for 120 s, so repeat opens are fast.
7. **Mobile (390 px)**: not done (needs a browser).
8. **Permissions**: every `/api/owner/**` route uses `ownerRoute`/`metricRoute` (checked by scanning all route files). These go through `requireSession(["owner","super-admin"])`: 401 signed out (checked live on the routes changed here), 403 for any other role (code; not checked live, as that needs another role's login). `/owner/**` pages: `proxy.js` sends other roles to their home. Cron `/api/owner/alerts/run`: 401 without the secret and with a wrong one (live).
9. **Other panels**: the admin finance and collab routes whose code moved into `lib/finance/reports` return identical JSON to before v2 began (`diff-finance-routes.mjs 7ae6dae~1`: 126 of 126). Outside `/owner`, v2 changed only `AppSidebar.jsx` (optional props, off by default), new Owner* models, `next.config.mjs` redirects and the cron in `vercel.json`. **Not done**: looking at the admin, reception, sales and surgery dashboards in a browser.
10. **README checks**: eslint 0 errors (2 old `<img>` warnings); check:entity passes (580 files); tests 180 of 182 (the same 2 old HR failures); build ok.

---

## Fixes 02 — after the production audit (18 Dec 2026)

### Phase 0 — Remove dangerous and useless scripts

**`scripts/backups/` before deletion** (2 files, 159,233 bytes ≈ 160 KB):

| File | Size | Batch state |
|---|---|---|
| `tx-deleted-TXDEL-20261216102225-z00xh.json` | 79,893 B | `committed: false` (dry run): all 50 ids present in the DB |
| `tx-deleted-TXDEL-20261216102344-c0t5e.json` | 79,340 B | `committed: true` (real delete): **47/50 present, 3 missing** |

**Data found missing and restored (owner approved, 18 Dec 2026):** the real delete run of 16 Dec had left 3 Delhi expense
transactions out of the live DB, with no delete log. The backup was the only copy. Before deleting it they were re-inserted
with their original `_id`s (`restore-transactions.mjs --commit`, idempotent, skipped the 47 already present):

| _id | Date | Amount |
|---|---|---|
| `6b2124de0e7a86656903d6c1` | 15 Dec 2026 | ₹40,000 |
| `6b21223fa51fe220776a5b6b` | 15 Dec 2026 | ₹6,155 |
| `6b2229e3aa5b12d24315e6e9` | 16 Dec 2026 | ₹14,025 |

Total ₹60,180. Verify after restore: 50/50 documents of the batch in the DB. Then `scripts/backups/`,
`scripts/random-delete-transactions.mjs` and `scripts/restore-transactions.mjs` were deleted (untracked, so not in git history).

`.gitignore` now ignores `scripts/backups/`, `backups/`, `*.backup.json`.

**Script review** (every file in `scripts/`; no loose scripts at the repo root, only config files):

| File | Result | Reason |
|---|---|---|
| `scripts/random-delete-transactions.mjs` | deleted | dangerous drill tool, owner asked |
| `scripts/restore-transactions.mjs` | deleted | pair of the above; used once to restore the 3 entries |
| `scripts/backups/` | deleted | transaction dumps, owner asked (after restore) |
| `scripts/import-salary-nov2026.mjs` | deleted (`git rm`) | one-off Nov 2026 salary import, already run (logs in `scripts/reports/salary-import-*.json`), referenced nowhere |
| `scripts/patient-required-fields-check.mjs` | kept | assertion check of live `src/lib/patientRequiredFields.js`, still a useful regression check |
| `scripts/uploads-empid-check.mjs` | kept | assertion check of live `src/lib/uploads/resolveRefs` |
| `scripts/reports/patient-amount-drift.mjs` | kept | referenced in `docs/fix-pack-2026-12/REPORT.md` |
| `scripts/reports/salary-import-*.json` | kept | not scripts: the audit log of the payables the salary import created |
| `scripts/entity/**` | kept | protected folder (coverage checker, alias loader, migration + revert runbook) |
| `scripts/owner/**` | kept | protected folder (ai-eval, finance diff, cross-checks referenced in this report) |
| `scripts/hr-admin/smoke-check.mjs` | kept | `npm run check:hr-admin` |
| `scripts/storage/**` | kept | `docs/storage-migration/RUNBOOK.md` (revert + pending day-7/day-30 steps) |

### Phase 1 — One source for account close status

**What `lastClosed = 2026-04-01` was:** not a close. The live `accountperiods` collection holds only 8 docs, all
**opening-balance seeds** (`periodStart = periodEnd = 1 Apr 2026`, one per branch, e.g. Cash Book Delhi −₹37,
Cash Book Hyderabad ₹9,950). No account has ever been closed. The accounts list (`cashBank`) took `$max(periodEnd)` of
every `isClosed` period, seeds included → "1 Apr 2026"; the ledger header excluded seeds → "Never closed".

**Fix:** `src/lib/finance/reports/closeStatus.js`: `closeStatusFromPeriods(periods, branch)` (pure) +
`getAccountsCloseStatus(accounts, entity, branch)` / `getAccountCloseStatus(account, entity, branch)`. Real closes are
account-level (`branch: null`, as the close route writes them); seeds are per branch (with no branch, the earliest seed
of any branch). Returns `{ lastClosedPeriod, openingSetOn, label }`.

Used by: accounts list (`cashBank` → `closeLabel`, also the Downloads "Cash and bank" export), ledger header
(`finance.accountLedger`), Close book → Period status (`periodRows` now reads every branch's seeds, closes only from
`branch: null`), the `finance.periodNotClosed` alert (item sub-line = label), and the AI tools (they read those metric
outputs; descriptions say what `closeLabel` means).

Tests: `closeStatus.test.mjs` (never closed / opening set · never closed / closed up to / branch filter / reopened
period), `financeDept.test.mjs` label asserts.

**Check (live DB, read-only, 18 Dec):** Cash Book on the accounts list, the ledger page and Period status all read
**"Opening set on 1 Apr 2026 · never closed"**. Other accounts read the same or "Never closed" (no seed).

### Phase 2 — Top bar breadcrumb

**Cause:** every crumb and the right-side controls were equal flex items with `min-w-0`, so on a normal laptop each crumb
shrank to its first letter ("H… › H…"). Home also printed the section and the item ("Home › Home").

**Fix** (`AppSidebar` header, `EntitySwitcher`, owner `nav.js`):
- Breadcrumb `flex: 1 1 auto; min-width: 0`; the right group (books, search, bell, Ask AI, theme, user) is one
  `flex: 0 0 auto` box. Crumbs before the last never shrink; only the last one truncates, at 40ch, with a `title` tooltip.
- Middle crumbs fold into a "…" dropdown below `xl` (1280px); shown in full from `xl`.
- No duplicates: a section crumb named like its item is dropped (Home = "Home"); an "Overview" child at the item's own
  href is dropped (Sales overview = "Sales"); the owner "Departments" section has `crumb: false`
  ("Sales › Agents › Anjali Mathur").
- Below 1100px: search becomes an icon (same Ctrl K palette) and the books switcher a compact `<select>` (Ryan / LDC / All).
- Below `md`: only the last crumb, with a back arrow to the nearest parent that has a link.
- Below `sm`: header gaps 4px and the theme picker hidden (theme follows the saved/system setting) so the crumb keeps
  room on a phone.
- Transaction pages register "₹48,000 · 18 Dec" as the record crumb.

Other panels use the same `AppSidebar`: they get the same layout fix and the duplicate rules (their sections have no
`crumb: false`, so their section crumb stays unless it repeats the item).

**Width check — needs browser check** (no browser tool in this session; worked out from the widths of the controls):

| Width | Expected top bar |
|---|---|
| 1440 | Sidebar + full crumbs (e.g. "Sales › Agents › Anjali Mathur"), books segmented, search box, bell, Ask AI, theme, user. ~450px for crumbs. |
| 1280 | Same; middle crumbs in full (xl). |
| 1100 | Search box + segmented books still shown; middle crumbs folded to "…" (e.g. "Finance › … › ₹48,000 · 18 Dec"). |
| 900 | Sidebar is a drawer; search icon; books dropdown; "Sales › … › Anjali Mathur". |
| 390 | Menu, back arrow, last crumb only (≈80–100px, truncated with tooltip), books dropdown, search icon, bell, Ask AI icon, user. |

To verify on the live site: open Home, `/owner/sales`, `/owner/sales/agents/<id>`, `/owner/finance/transactions/<id>`
at each width; no crumb may render as a single letter.

### Phase 3 — Alerts: start from zero, then only new problems

**Item-level acks** (`src/models/OwnerAlertAck.js`, unique `{ ruleId, itemKey }`, reason baseline / resolved / snoozed).

**Every rule has stable item keys.** Rows go through `groupFindings(rule, rows, { scopeOf, keyOf, booksOf, build })`;
acked rows are dropped **before** `build`, so a finding's title, count and amount cover new items only (filtering
afterwards would leave "12 patients…" titles wrong). Every matching key (not only the first 50 shown) is recorded for
the runner and stored on the alert as `itemKeys`. Keys:

| Rule | Item key |
|---|---|
| clinic.consultedNotConverted / bookingNotCompleted / highDuesAging, surgery.bookedNoDate / doneNoDetails | `patient:<id>` |
| clinic.missedAppointments | `missed:<branch>:<day>` |
| surgery.tomorrowNoTeam | `patient:<id>:<day>` |
| finance.bigDiscount / backDated | `transaction:<id>` |
| finance.deletedEntries | `<type>:<entityId>:<deleteLogId>` (the event) |
| finance.payablesOverdue / receivablesOld / suspenseOpen | `payable:` / `receivable:` / `suspense:<id>` |
| finance.periodNotClosed | `account:<name>:<last month>` (a new month not closed alerts again) |
| finance.negativeBalance | `account:<name>` |
| finance.expenseSpike | `head:<head>:<ISO week>` e.g. `head:Marketing:2026-W51` |
| finance.noEntriesToday | `noEntries:<branch>:<day>` |
| marketing.spendMissing | `spend:<day>` |
| marketing.cplSpike / spendNoLeads | `campaign:<id>` |
| marketing.leadsNotUploaded | `leads:<last upload day or never>` |
| sales.agentConversionDrop / agentNoPatients, hr.docsIncomplete | `employee:<id>` |
| hr.salaryNotRaised | `employee:<id>:<year>-<month>` |
| hr.onboardingStuck | `onboarding:<id>` |
| sales.behindTarget | `<scope>:<id>:<metric>:<year>-<month>:<books>` |
| collab.unsettledBalance | `clinic:<city>` |
| inventory.* | `stock:<id>` |

`finance.periodNotClosed`, `negativeBalance` and the three stock rules now go through `groupFindings` too (one
company-wide finding, items keyed).

**Runner** (`run.js`): loads the acks per rule, runs each rule inside its ack scope (`AsyncLocalStorage`, so the 31 rule
functions didn't need a new parameter), drops direct findings whose keys are all acked, then deletes acks whose item no
longer matches (`staleAcks`) — fixed-then-broken-again alerts again. Upsert / auto-resolve / snooze unchanged. A
resolved alert that gets a finding again now reopens straight away ("New items since it was resolved"): its old items
are acked, so a finding can only hold new ones (the old 24 h hold is gone).

**Resolve** writes acks (`resolved`) for the alert's current `itemKeys`; **reopen** deletes them (`ackOps`).

**Start fresh:** `POST /api/owner/alerts/baseline` (owner / super-admin via `ownerRoute`) + button with confirm dialog
in the Alerts center; header shows "Alerts counting from <date, time>" (`alerts:baseline` in `OwnerSetting`).
`baselineAlerts()` runs every rule (muted too) with no acks, acks every key (`baseline`), runs the alerts, resolves
anything still open or snoozed ("Start fresh: marked as seen"). Script: `scripts/owner/alerts-baseline.mjs` (dry run
by default, `--apply` writes). Undo: delete `OwnerAlertAck` docs with `reason: "baseline"`.

**Less noise:**
- `sales.agentConversionDrop`: one alert per branch (was one per agent); each agent is an item with now / before rates.
- `sales.behindTarget`: one alert per branch target and one "people" alert per books (was one per person); each target
  behind is an item.
- Mumbai (known gap 8): one alert per scope, no `@LADOLCE` split. Each item is tagged with its books; the alert is
  RYAN / LADOLCE when its items agree, else SHARED (shows under both); `booksCount` gives the split (shown in the
  drawer); the drawer lists only the active books' items.
- Bell, its newest list, sidebar badges and department strips: critical + warning only. Alerts center: Open tab =
  critical + warning, new **Info** tab = open info alerts.
- `sales.agentNoPatients`: new setting `minAgents` = 10 (per branch). `hr.docsIncomplete`: new `joinedWithinDays` = 60.
  Both editable in Settings → Alert rules (the editor lists every setting).

**Tests** (`alerts.test.mjs`, 11 pass): acked items excluded before build; ack cleared when the item stops matching;
matching again raises the alert; direct findings drop when acked; resolve writes acks / reopen removes them; Mumbai one
scope with books-tagged items and SHARED entity; ISO week.

**Dry run on production (18 Dec 2026, read-only):** before — 27 critical, 46 warning, 23 info open (bell **73**);
96 open or snoozed alert docs. All 31 rules ran; **7,457 items** match now (biggest: surgery.bookedNoDate 3,348,
clinic.bookingNotCompleted 1,374, clinic.consultedNotConverted 640, finance.payablesOverdue 625). The baseline is
applied after the deploy (Phase 7): the code live now ignores acks and would raise the alerts again within 15 minutes.

Other suites: 188 / 190 pass. The 2 failures are HR tests outside the owner panel and untouched here
(`src/lib/hrPagination.test.mjs` "13. API errors…" expects a `fetchError` state in the candidates page;
`src/lib/hrValidation.test.mjs` expects HR reference "Farhin Gul" to be eligible).

`npm run lint`: 0 errors in the repo. The 6 errors reported are inside `.claude/worktrees/agent-a2e8a9ae1491a9452/`,
an old agent worktree copy that eslint also scans.

### Phase 4 — "No branch" filter (known gap 7)

- `NO_BRANCH = "__none__"` (label "No branch recorded") in `src/lib/owner/filters.js`, where `branchMatch` lives (re-exported
  by `matches.js`; it was never in `definitions.js`). `branchMatch("__none__", field)` → `{ [field]: { $in: [null, ""] } }`
  (`$in: null` also matches a missing field). `parseOwnerFilters` accepts it; `mergeBranchFilter` keeps it (no-branch
  rows count as Ryan's, as before). `salesOrg.inBranch` handles a missing branch.
- **Owner code that built its own branch filter**, now on `branchMatch`:

  | File | Function |
  |---|---|
  | `src/lib/owner/metrics/finance.js` | `payables` (open payables match) |
  | `src/lib/owner/metrics/financeDocs.js` | `receivableList`, `payableList`, `borrowings`, `suspense` |
  | `src/lib/owner/datasets/finance.js` | `openRows` (open receivables / payables downloads) |

  The other ~34 owner places already used `branchMatch`. The remaining `finBranch(branch)` calls hand one branch name
  to the finance report libraries (P&L, cash flow, account rollup, balance sheet, close-book overviews); those can't
  take a list or "none", so `finBranch` refuses MAIN / COLLAB / `__none__` with "Pick a branch" (as it did for MAIN /
  COLLAB). The finance lists above now also accept MAIN and COLLAB.
- Filter bar: "No branch recorded" at the bottom of the branch list, only where the department has such records
  (`GET /api/owner/options/no-branch`: one `exists()` per collection, cached 10 min), or when it is already chosen.
- Alerts: rules label rows without a branch "No branch"; their links now carry `branch=__none__` (`branchParam`).
- AI: the branch parameter description lists `__none__`.
- Tests: `filters.test.mjs` — `branchMatch` for All, MAIN, COLLAB, one branch, `__none__`; parse and label.

Live counts (read-only, 18 Dec) of records with no branch: patients 51, transactions 143, payables 120, receivables 0,
suspense 70, staff 39, ad campaigns 0.

### Phase 5 — Performance

Commits: `owner perf: timing + explain`, `owner perf: region`, `owner perf: indexes`, `owner perf: request memo + facet merges`, `owner perf: SWR cache + warmup`, `owner perf: critical/secondary split + prefetch`, `owner perf: connection pool 20`.

**5.1 Measure.** `OWNER_TIMING=1` logs each metric (`[owner-timing] metric <id> <ms>`) and each owner route (`[owner-timing] GET <path> HIT|STALE|MISS <ms>`). `scripts/owner/qa-timing.mjs` (p50/p95 and DB commands per endpoint, `only=` filter) and `scripts/owner/explain-slow.mjs` (read-only: runs the slow metrics, takes the slowest commands, `explain("executionStats")` on each).

Each metric alone (warm, this month, all branches, Combined; local machine → Atlas Mumbai, ~28 ms ping):

| Metric | ms | DB commands | Where the time goes |
|---|---|---|---|
| finance.overview | 1606 | 69 | payables aggregate run 6× (same open-payables summary from several cards), balance rollups over all transactions |
| branches.list | 1259 | 104 | one Close Book P&L per branch: 24 × 4 queries |
| finance.closeBookOverview | 816 | 69 | balance rollups since the start of the books |
| surgery.kpis | 621 | 16 | PRP/GFC session lookup (below) |
| team.tlTeams | 430 | 10 | employee lookups |
| team.headcount | 404 | 3 | reads every Employee (~1,300 docs, one getMore) |

Explain of the slowest commands:

| Command | Docs examined | Returned | Plan | Verdict |
|---|---|---|---|---|
| transactions find, PRP/GFC by `procedure $in` + date (surgery.kpis) | 3,929 | 141 | IXSCAN `date_-1_method_1` | **missing index** → added `{procedure:1, date:-1}`; after: 141 examined, 141 returned, 1 ms |
| payables aggregate `{isCancelled:false}` + 4 lookups (open payables summary) | 5,650 | 2,740 | IXSCAN `isCancelled_1_createdAt_-1` | needs every open payable; it was run 6× per request → request memo (5.4) |
| transactions balance rollup (cash & bank, close-book) | 45,360–46,836 | 12–18 | IXSCAN `furtherMode_1_date_1` / OR of two | a balance is a sum of the whole history: no index makes it read less. Cache (5.5) is the fix; a stored running balance would be a books-model change (not done) |
| patients `afterSurgery.prp $elemMatch` | 725 | 725 | IXSCAN `afterSurgery.prp.date_1` | fine |

**5.2 Region.** Atlas is **AWS ap-south-1 (Mumbai)** (3-node replica set). `vercel.json` has no `regions` and there is no Vercel CLI / project link here, so the functions most likely run in Vercel's default **iad1 (Washington)**: ~200 ms per database round trip, and Home does ~100 of them in waves. Every `/api/owner/*` route now has `export const preferredRegion = "bom1"` (139 routes). Other CRM routes are unchanged (a project-wide `"regions": ["bom1"]` in `vercel.json` would also move the staff pages; worth doing, but it touches every panel: the owner's call). **Upstash region: unknown** (its keys are not in the local `.env`): check Upstash → database → Region; if it is not Mumbai, the cache adds a round trip per request. **To check after deploy:** Vercel → Deployments → the deployment → Functions → region of `/api/owner/overview` should say bom1.

**5.3 Indexes.** One, from explain: `transactions {procedure:1, date:-1}` (declared in `src/models/Transactions.js`). `scripts/owner/create-indexes.mjs` (dry run by default, `--apply` creates, never drops). **Applied on the live DB**: built in 477 ms. No other slow command was an index problem (table above). Shared tier: builds are small; run the script off-hours if more are added.

**5.4 Request memo + merges.**
- `ctx.memo` (`src/lib/owner/memo.js`), created per request by `ownerRoute`: `runMetric` and the shared finance library calls (payables / receivables summaries, cash rollups, P&L, cash flow, assets / liabilities) run once per request however many cards ask. Failures aren't remembered. Finance overview 69 → 54 commands.
- `getPnlByBranch` (`src/lib/finance/reports/pnl.js`): the Close Book P&L's four sums grouped by branch in one pass, built from the **same match builders** as `getPnl` (one formula). Checked equal to per-branch `getPnl` on the live DB for 3 books × 3 periods (this month, November, FY to date) × 24 branches: 0 differences. Branches 104 → 12 commands. (`$facet` wasn't needed: grouping did it.)

**5.5 SWR cache** (`swrCached` in `src/lib/cache.js`; decision in `src/lib/swrState.js`, tested):
- fresh for the route's `cacheTtl` (60 s; finance 120 s) → served;
- then **stale** up to 15 min (finance 30 min) → served at once and recomputed after the response (`after()`), one instance at a time (Redis lock `…:lock`, 60 s);
- every CRM finance / patient write already bumps the `owner` version (86 call sites) → owner entries become stale, not gone;
- the panel's own writes (marketing, targets + import, alert actions, Start fresh, Refresh alerts) also bump `owner-panel` → recomputed on the next read, so the owner sees their change;
- keys are per books (Combined / Ryan / La Dolce), not per user: owner and super-admin share entries;
- `meta.generatedAt` (shown as "Updated … ago") and new `meta.stale`.
- Not testable locally (no Upstash keys here): the decision logic has a unit test; live check after deploy: second load of Home shows `"cached": true` in the response meta.

**5.6 Warm-up.** The daily cron (`/api/owner/alerts/run`, 01:30 UTC = 07:00 IST), after the alerts run, computes Home and Finance overview (both halves) for Combined, Ryan and La Dolce. Honest limit: with a 15-min hard window this only helps a visit within 15 min of 07:00; a business-hours warm cron (`*/10 4-16 * * *`) would keep them warm all day but needs Vercel Pro (Hobby allows daily crons only), so not added. Home also preloads the Finance overview once it has loaded.

**5.7 Split + lazy loading.** Home and Finance overview load in two calls, `part=critical` (the figures at the top) then `part=secondary` (charts, lists, departments). No `part` = the full answer (AI, older callers). recharts (`TrendChart` → `TrendChartView`) and the assistant dock load with `next/dynamic`. Sidebar: `next/link` already prefetches page code; no data prefetch on hover (pages restore their own saved filters, so a guessed URL would often miss).

**5.8 Pool.** `src/lib/db.js` maxPoolSize 10 → 20 (a Home half fires ~50 queries at once). Atlas allows ~500 connections on this tier; 24 in use when checked.

**5.9 Re-measure (local, cold cache, p50 / p95 ms, DB commands):**

| Endpoint | Before | After | Commands before → after |
|---|---|---|---|
| Home (whole) | 977 / 1627 | 1026 / 1831 | 103 → 103 |
| Home, top figures (critical half) | — | **486 / 671** | 56 |
| Finance overview (whole) | 1524 / 1715 | 927 / 1157 | 69 → 54 |
| Finance, top figures (critical half) | — | **296 / 371** | 21 |
| Branches | 818 / 1183 | **174 / 263** | 104 → 12 |
| Finance close-book | 830 / 1046 | 764 / 802 | 69 → 69 |
| Surgery overview | 893 / 918 | 917 / 1000 | 26 |
| Clinic overview | 721 / 3679 | 576 / 614 | 18 |
| Lists (patients / transactions / payables) | 80 / 92 / 268 | 84 / 90 / 277 | unchanged |

Local numbers are database time from a machine 28 ms from Atlas; the production gain is mostly 5.2 (region: ~200 → ~2 ms per round trip) and 5.5 (cache hits skip the database). **Production re-measure needs a logged-in owner** (the routes need a session; I have no browser). How: open Home, DevTools → Network → `overview?part=critical` → Timing, load twice (second is a cache hit); or Vercel → Logs with `OWNER_TIMING=1` set in the env for a day.

### Phase 6 — AI eval, live write tests, walkthrough

**AI eval** (`scripts/owner/ai-eval.mjs`, 45 questions, real OpenAI key, model `gpt-5.5`):
- **44 / 45 pass (97.8%)** after three fixes to the eval script itself (commits `owner: ai-eval …`): the inventory case passed `branch` to `inventory.list` (it takes `location` since v2 part 11) and crashed the run; the number reader didn't read `-₹7,03,043` as negative (the answer was right); two "tools" cases only allowed the pre-v2 tools, and the assistant correctly used `clinic_counsellors` / `marketing_platforms` (answers checked by hand: right figures, right sources). Before those script fixes: 41 / 45 (91%).
- The 1 fail, **#20 "Total payables pending?"**: the assistant said ₹1,56,79,809 (the Close Book ledger, from `finance.payables`), the eval expects ₹1,58,03,062 (the dashboard summary, `finance.kpis`). The gap, ₹1,23,252.90, is the **2 overpaid payables** already noted in Fixes 01 (line ~304): the ledger nets an overpayment, the per-bill summary can't go below zero. Both numbers are "right" by their definition; the fix is in the data: correct those 2 payables, and the two figures meet.
- Tokens: 46 answers, **2,668,006 tokens** (≈54k per question, almost all input: system prompt + tool schemas), plus ~6 answers of the first run lost to the crash (≈0.33M). Cost: see OpenAI → Usage for 18 Dec 2026 (gpt-5.5 rates); not estimated here.

**Targets (live DB, then removed):** agent ARMAN MALIK "converted" 10 and branch Delhi "revenue" ₹50,00,000 for Dec 2026 via `saveTargets`. Progress: Delhi actual ₹97,69,547 = `sales.kpis` Delhi (195.4%, ahead); agent actual 3 = `patients.funnel` by agent (behind). Both removed: 0 targets before, 0 after, none left by the test.

**Alert actions (live DB, after the baseline):** lifted the 73 baseline acks of `finance.receivablesOld`, ran alerts → the alert opened with 73 item keys. snooze → snoozed, 0 acks; reopen → open; resolve → resolved, **73 acks** written; reopen → open, **acks removed**; resolve again, run alerts again → **stays resolved** (same items don't come back). Then the exact 73 baseline acks were put back and alerts run: **0 open** (Combined, Ryan and La Dolce: badge 0; 0 open/snoozed docs; 7,457 baseline acks).

**Walkthrough: needs browser check** (no browser here). For the owner, on the live site:
1. Home: the top figures appear first, the department cards a moment later; "Updated … ago"; second load is instant.
2. Finance overview: KPI cards first, then chart / attention / branches; open Finance right after Home (preloaded).
3. Accounts list + Cash Book ledger + Close Book period status: "Opening set on 1 Apr 2026 · never closed".
4. Breadcrumbs at 1440 / 1280 / 1100 / 1024 / 768 / 390 px wide (table in Phase 2): no overlap, long names truncate with a tooltip, "…" menu below xl, back arrow on phones.
5. Alerts: bell 0; tabs Open / Info / Snoozed / Resolved; "Alerts counting from 18 Dec 2026"; Start fresh asks to confirm.
6. Filter bar "Branch": "No branch recorded" appears on Clinic, Finance (payables, suspense, transactions) and People; picking it lists the 51 patients / 120 payables / 70 suspense / 39 staff; Finance P&L says "Pick a branch".
7. Branches page loads quickly; profit per branch same as before.
8. Charts appear (lazy load) on Finance / Marketing / Clinic; the assistant opens from the sidebar.

### Phase 7 — Checks, secret, push, production

- `npm run lint`: 0 problems in the repo (the only errors are in the stale `.claude/worktrees/agent-a2e8a9ae1491a9452/` copy, not part of the app). `npm run check:entity`: 588 files, all covered. `npm run build`: passes. Tests: 191 pass, 2 fail, both pre-existing HR tests unrelated to the owner panel (`src/lib/hrPagination.test.mjs` fetchError, `src/lib/hrValidation.test.mjs` "Farhin Gul").
- Commits: only owner-panel and fix files. The owner's uncommitted work (deleted `hr-admin-prompt-pack/`, AI review route / page / `src/lib/aiReview.js`) and the untracked `owner-panel-v2/` were left as they were.
- **CRON_SECRET**: generated (32 random bytes, hex) and added to the local `.env` (not printed, not committed). No Vercel CLI here, so: **set CRON_SECRET in Vercel → Settings → Environment Variables** (Production), same value as in `.env`, then redeploy. Until then the daily cron (alerts run + cache warm-up) is refused with 401.
- Pushed to `origin/main` (`d7c85bd..a39b4ff`, then the eval / report commits). The deploy was live a few minutes later (`/api/owner/alerts/baseline`, new in this pack, answers 401 instead of 404).
- **Alerts baseline on production** (`scripts/owner/alerts-baseline.mjs --apply`, after the deploy): before 27 critical, 46 warning, 23 info (bell 73), 96 open/snoozed; 31 rules OK; 7,457 items acked; after: **0 / 0 / 0, bell 0**. `/api/owner/alerts/summary` (same code, same DB) returns total 0 and badge 0 for every books.
- **Region, found after deploy:** the responses carry `x-vercel-id: bom1::iad1::…` — the 401s come from `src/proxy.js` (the auth middleware), which runs in the project's default region **iad1**. So an owner request still goes India → Washington (proxy) → Mumbai (route) → India. To remove that hop, add `"regions": ["bom1"]` to `vercel.json` (moves every function, all panels, next to the Mumbai database; users are in India, so all panels gain). Not done: it changes every panel, owner's call.
- **Production re-measure: needs the owner** (routes need a logged-in session; no browser here). Steps in Phase 5.9.

## Fixes 02 — done

| Phase | Result |
|---|---|
| 0 | Dangerous / one-off scripts and backups removed; 3 missing transactions (₹60,180) restored first; backups ignored |
| 1 | One close-status helper: Cash Book shows "Opening set on 1 Apr 2026 · never closed" everywhere |
| 2 | Breadcrumb: no duplicates, truncation, "…" menu, back arrow on phones (needs browser check) |
| 3 | Alerts start from zero (baseline applied on prod: bell 73 → 0), item-level acks, less noise |
| 4 | Real "No branch recorded" filter through one `branchMatch` helper |
| 5 | Mumbai region for owner routes, 1 index, request memo, grouped branch P&L, SWR cache + warm-up, two-part loading, pool 20. Local: Branches 818 → 174 ms, Home top figures 977 → 486 ms, Finance top figures 1524 → 296 ms |
| 6 | AI eval 44/45 (97.8%); targets and alert actions tested live and cleaned up |
| 7 | Lint / entity / build / tests green (2 old HR tests excepted); pushed; baseline applied |

**Owner to do:** (1) set CRON_SECRET in Vercel and redeploy; (2) decide on `"regions": ["bom1"]` for the whole project; (3) check the Upstash database region (Mumbai is best); (4) fix the 2 overpaid payables (₹1,23,252.90); (5) the browser walkthrough above; (6) a production timing check (5.9).

## Floating agent (19 Dec 2026)

An animated AI agent ("Astro" by default) floats in the corner of every `/owner/**` page. Its face and motion follow the open warning count; a click opens the page assistant. Commits: `owner: mascot mood logic + artwork component`, `owner: floating AI agent on owner pages`, `owner: settings assistant tab (choose mascot)`.

**Mood** (`src/lib/owner/mascot/mood.js`): count = open critical + warning alerts of the active books = the bell badge (`summary.badge`); info alerts not counted. 0 happy · 1–3 attentive · 4–9 worried · 10+ alarmed (thresholds per person). Messages in Hinglish as specified; with warnings a second line "Sabse zaroori: <newest critical, else newest warning>" (60 chars). The agent reads the **same** `/api/owner/alerts/summary` response as the bell (it gets the shell's data as a prop): no second request.

**Artwork** (`src/components/owner/mascot/`):
- `mascots.js`: the 8 characters (orb, robo, astro, cubie, jelly, owl, cloud, pixel) and `renderBody` / `renderFace`. These are the reference's `body()` / `face()` lifted out of `mascot-reference.html` by script, not retyped. A check run at port time: **32 / 32 mascot × mood outputs byte-identical** to the reference.
- `Mascot.jsx`: `.mz` / `.sh` / `.fl` + `<svg viewBox="0 0 120 120">`, `role="img"`, `aria-label="Astro, happy mood"`. Gradient ids get a per-instance prefix from `useId()` (sanitised); a test renders every mascot twice and checks the ids never overlap and every `url(#…)` points at its own.
- Eye tracking: `--lx` / `--ly` (±2.6 / ±2.2 px) set on the root through a ref, one update per animation frame; never React state. Off when tracking is off, on touch-only devices, and under reduced motion.
- A hidden tab adds `.paused` (animations stop). `memo`: the SVG re-renders only when the id, mood or size changes, i.e. when the count crosses a threshold.
- `mascot.css` (imported by the owner layout): the reference keyframes and classes, scoped under `.owner-ui`. Keyframe names are prefixed `mz-` (keyframes are global and Tailwind already has `pulse`). Reduced motion: no animation, static character.

**Floating agent** (`FloatingAgent.jsx`):
- **Mounting:** loaded with `next/dynamic`, `ssr: false`. It is mounted in the owner shell (`OwnerNav.jsx`, rendered by `app/owner/layout.jsx` inside `.owner-ui`) rather than in the layout file itself, because it needs the shell's dock state and alerts data. The layout passes `aiEnabled` (OWNER_AI_ENABLED, read on the server).
- **Placement:** `fixed`, bottom-right (left when the setting says so), `max(20px, env(safe-area-inset-*))`. `--o-z-agent: 35` puts it above the page, the header (30) and the alert strip, and below the mobile nav overlay (40), the sidebar (50), the dock (55), menus (60–80), toasts (100) and `<dialog>`s.
- **Size:** 104 px; on screens < 768 px `min(size, 72)`. "Mobile pe bhi dikhao" off hides it there.
- **Room:** the page column gets `padding-bottom: var(--o-agent-pad)` = agent height + 24 px, so pagers and Save bars are never under it. It fades out while the assistant dock is open (`inert`) and comes back when the dock closes.
- **Badge:** mood colour, white bold number, 2 px ring in the surface colour, "99+" above 99.
- **Speech bubble:** max 240 px, the "Dekho →" link only clickable part.
  - Desktop: shown on hover / focus, and auto-shown for 6 s only when the count rises or the mood band goes up. The last count seen is kept in `sessionStorage` per user, so it never pops on ordinary page loads. Only that auto-show is announced (`aria-live="polite"`).
  - Phones: the long-press menu shows the message.
- **Nudge:** one 600 ms bounce when the count rises; no sound.
- **Click / Enter / Space:** opens the dock (it builds its own page context). With AI off: a small popover with the top 5 open alerts, "AI assistant band hai" and a link to Alerts.
- **Menu:** opened by right-click, long-press or Shift+F10 / the Menu key. Arrow keys move, Esc closes and returns focus. Items: Alerts dekho, Mascot badlo, Left / Right side le jao (saved to the settings), Aaj ke liye chhupao (localStorage per user, until the IST day changes).
- **Hidden:** a 28 px round dot with the character, in the same corner; a click restores it.
- **Drag:** vertically along its edge, 6 px threshold so a click is still a click; stored in localStorage per user and clamped back into the viewport on resize.
- **Dev:** `?agentCount=N` overrides the count only when `NODE_ENV !== "production"`.

**Settings → Assistant** (`/owner/settings?tab=assistant`, `AssistantSettings.jsx`):
- A live 220 px stage that tilts towards the pointer and tracks the eyes.
- A warnings slider 0–20 with chips 0 / 2 / 6 / 14; preview only.
- The 8 character cards (selected one outlined in the accent), size Chhota 64 / Medium 84 / Bada 104, side, eye tracking, speech bubble, mobile on/off.
- Mood thresholds, validated ascending (errors under the inputs; Save waits).
- Save, and Reset to default (Astro, 104, tracking on, bubble on, right, mobile on, 1 / 4 / 10).

**Storage:**
- `OwnerSetting` key `ui.mascot.<userId>`, via `GET/PUT /api/owner/settings/mascot` (owner + super-admin through `ownerRoute`). The id is checked against `MASCOTS`, size ∈ {64, 84, 104}, booleans strictly, side right/left, thresholds whole 1–999 ascending (`src/lib/owner/mascot/settings.js`, shared by client and server).
- Nothing saved = the owner's choice. `ctx.actor` now also carries the user id.
- The client keeps a copy in localStorage (try/catch) for an instant first paint, then the API's answer replaces it.

**Checks:**
- `npm run lint`: 0 problems in the repo (the stale `.claude/worktrees` copy aside). `npm run check:entity`: 593 files OK. `npm run build`: passes.
- Tests: **208 pass**, including the new `mood.test.mjs` (4), `mascotSettings.test.mjs` (4) and `mascots.test.mjs` (3: unique ids, 8 × 4 drawings).
- 2 fail, both pre-existing and unrelated: `src/lib/hrPagination.test.mjs` #13 and `src/lib/hrValidation.test.mjs`. These are source-text checks on HR pages written before those pages changed. Not touched here (HR code, outside this pack); they fail the same way before and after.
- **Manual / browser: needs browser check** (no browser in this session, so no screenshots). Please verify on the live site:
  1. Every `/owner/**` page shows Astro bottom-right at 104 px.
  2. Settings → Assistant slider: chips 0 / 2 / 6 / 14 show happy / attentive / worried / alarmed. On a dev server, `?agentCount=6` makes the corner agent worried with a "6" badge.
  3. Click opens the assistant and the agent fades; closing the dock brings it back.
  4. Right-click menu; "Aaj ke liye chhupao" shows the dot; drag up, reload, same height.
  5. Light and dark, 1440 px and 390 px.
  6. OS "reduce motion" on → the character is still and readable.
  7. Other panels (admin, reception, HR…) show no agent. It is only mounted in the owner shell.
  8. Performance: pointer moves cost one rAF style write per tracking mascot and no React renders. The agent is fixed-position and mounted after paint, so it adds no layout shift; the bottom padding is set once.
