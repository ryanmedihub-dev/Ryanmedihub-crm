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
