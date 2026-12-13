# CRM Redesign — Progress

Living tracker for the full RyanCRM UI/UX redesign. **Read this first when resuming.**

## How the redesign works (layers)

Each layer reaches every route; later layers refine page by page.

1. **Tokens (done, global).** `src/app/globals.css` `@theme` overrides Tailwind's own scales: `gray-*` and `slate-*` become one cool neutral, `indigo-*` is the brand (shifted slightly toward blue), `rounded-*` is tighter, `shadow-*` is softer, plus the easing curves. Every page picks these up without markup changes.
2. **Global guards (done).**
   - All `bg-linear-to-*` / `bg-gradient-to-*` flatten to their first stop (opt out with `.keep-gradient`, used only by the landing page).
   - One focus ring, themed selection and scrollbars, tabular numerals in tables.
   - `prefers-reduced-motion` is respected; the infinite pulse/glow animations are off.
3. **Codemods (done, 367 edits / 135 files).** Removed hover-scale and hover-lift, stepped headings down one size (bold → semibold), removed backdrop-blur, raised `text-[10px]` to 11px, `tracking-widest` → `tracking-wide`, `duration-700` → 300. Script: re-creatable from the rules listed here (it skips `app/page.js`, `app/owner/**`, `components/owner/**`).
4. **Shell (done).** `src/components/Sidebars/AppSidebar.jsx` is the single sidebar:
   - collapsible rail on desktop (saved in localStorage), drawer on mobile (Esc / overlay / route change close it)
   - role-filtered sections, nested children, `aria-current`, logout
   - each role file in `components/Sidebars/*.js` is now just a config. The `sidebarOpen` / `setSidebarOpen` props are preserved.
5. **Primitives (done).** `src/components/ui/index.jsx` provides Button, Field / Input / Select / Textarea, Badge, PageHeader, Page, Panel, EmptyState, ErrorState, Skeleton, Spinner, `table` class map, and `buttonClass` / `inputClass`. Stat tiles: `src/components/dashboard/StatCard.jsx` (`MetricCard` wraps it).
5b. **Shared components (done).**
   - `Toast.js` (50 pages): toasts now stack per position instead of overlapping. White surface with a semantic icon, aria-live, pause on hover. Same API.
   - `InputField.js` (16 forms): shared input styling, combobox ARIA, Esc/Enter keys, segmented radio, X-icon chips. Same props.
5c. **More codemods (done).**
   - Focus rings unified to brand (371 edits / 81 files).
   - Modal scrims unified to `bg-gray-950/40 overlay-in`, plus a CSS dialog entrance (70 overlays / 58 files).
   - Gradient icon tiles → neutral (9).
   - Native checkbox / radio `accent-color` = brand.
6. **Page passes (in progress).** Per route: adopt PageHeader / Panel / primitives, fix hierarchy, states (loading / empty / error), a11y labels, and remove decoration. Never touch fetch logic, API calls, or role checks.

## Design decisions

- **Mode:** Operate. Light theme. Clinic front desk, finance and management staff on office monitors in daylight, all day.
- **Color (session 7):** Light-blue identity. Clean grey-blue neutrals (`gray-50` canvas, white surfaces, `gray-200` borders), one brand blue (`indigo-*` = accent): primary buttons, focus, selected and active states, links, charts. Semantic hues only for meaning: emerald = paid / positive, rose = error / overdue / negative, amber = pending / warning. No accent picker; light/dark/system kept.
- **Type:** Geist (next/font). Page title `text-xl font-semibold tracking-tight`. Panel title `text-sm font-semibold`. Body `text-sm`. Meta `text-xs text-gray-500`. Numbers `tabular-nums`.
- **Surfaces:** `bg-white border border-gray-200 rounded-xl`, no shadow at rest. Shadows only for floating layers (menus, modals, drawers).
- **Motion:** 150–200ms, ease-out `cubic-bezier(0.23,1,0.32,1)`; drawers `cubic-bezier(0.32,0.72,0,1)`. Press feedback `active:scale-[0.98]`. No hover lifts, no infinite animations.
- **Bans:** gradient fills, glass/blur, icon-in-gradient-tile headers, emoji as icons, colored side-stripes on cards, rainbow quick-action grids, fake/placeholder data.

## Out of scope / separate worlds

- `/` (`app/page.js`): public marketing landing page with its own gold visual world (Persuade mode). Untouched on purpose.
- `/owner/**`: Owner Panel v2 has its own `owner-theme.css` / `owner-ai.css` (IBM Plex) from a recent rebuild. It gets the token overrides only where it uses Tailwind gray / indigo. Bringing it fully into this system is a separate decision for the user.

## Known issues / follow-ups

- No visual QA yet: every app route is behind login and there is no browser automation in this environment. A human click-through is needed.
- Mongoose build warnings (`errors` reserved path, duplicate CollabCase index) predate this work.
- `/surgery/*` pages previously showed invented patients and figures when the API failed. Now they show empty / zero / error states. Verify the surgery APIs actually return data.
- ESLint config ignores `src/app/**/dashboard` paths (eslint could not lint them).

## Session 3 (2026-11-13) — done

- **PatientTable** (6 patient routes):
  - keyboard-sortable headers with `aria-sort` and Lucide chevrons (no Unicode ▲▼)
  - skeleton loading, EmptyState with "Clear filters", ErrorState
  - ghost row actions with descriptive aria-labels
  - filter drawer with dialog semantics, Esc to close, slide-in
  - neutral filter chips, labelled paginator
- **Transactions components:** aria-labels on icon actions, normal-case headers, denser rows, tabular amounts.
- **Codemod 5:** `font-bold/extrabold/black` → `font-semibold` (570); `<th>` normal case + medium weight (139).
- **Codemod 6:** standard surface (13), close-button names (26), neutral spinners (6), header icon tiles removed (4).
- **Not Visited (reception, collab, surgery) and Surgery Visited:** large-card grids rebuilt as dense tables on Page / PageHeader / Panel.
- **Mobile clearance is shell-level:** `.app-sidebar[data-floating] + *` gets top padding below lg, so no page needs its own offset. Topbar and PageHeader no longer indent.
- New global animation: `.drawer-in`.

## Session 4 (2026-11-17/18) — browser QA of every route

**Method.** Headless Chrome via the DevTools protocol, signed in as super-admin, local dev server against the production DB (read-only browsing: no clicks, submits or exports).
- Every route captured at desktop 1440, tablet 834 and mobile 390, each width a fresh page load.
- In-page checks: horizontal overflow, unclipped overflowing elements, leftover gradients, text under 11px, missing h1, icon buttons with no accessible name, broken images, console errors, failed requests.
- The crawler aborts after 3 invalid pages in a row (dead server or lost session) instead of recording junk.
- Detail routes were reached with real IDs from read-only list APIs.
- 199 routes crawled; 44 re-verified after fixes; production build green.

**Fixed (found in the rendered UI):**
- **Sideways scroll on 6 pages.** A table's sr-only header label escaped its scroller (now `relative overflow-x-auto`), and 93 `<main className="flex-1">` were missing `min-w-0`.
- **84 icon-only buttons had no accessible name.** Codemod adds aria-labels from the icon (View/Edit/Delete/Close/Clear search/Prev/Next…).
- **Patient-form steppers (8 forms).** The active step used a dynamic Tailwind class (`bg-${color}-600`, never generated), completed steps were red-950, no labels. Rebuilt with brand states, `aria-current="step"`, responsive.
- **Counsellor role had no shell.** Added `CounsellorSidebar`; removed `px-24`/`px-12` page padding and the in-page logout.
- **Blue/violet gradient banners on 11 add/edit pages** became plain headers (content kept: back button, patient ID, last-updated). Edit headers wrap on mobile; form padding is mobile-friendly.
- **Role callouts with dynamic colors + side stripe** (employee update pages) became neutral.
- **Off-brand primary buttons (75+):** violet, emerald, blue, teal, black, amber, orange and `#00845A` → indigo. Rose kept for destructive actions.
- **Colorful stat cards:** collab/reception/stock transactions, PRP ×3, HR KPI tiles ×5, super-admin interviews and performance, TransactionTable, StaffTable → shared `StatCard` or neutral tiles. Numbers never wrap mid-digit.
- **HR violet accent (74)** → indigo; rainbow position chart → single color.
- **Report cards** (admin + super-admin): no top stripes, neutral download buttons, labelled favorite toggle.
- **Patient table:** sentence-case status badges, no wrapping cells, right-aligned money, labelled per-page select.
- **Misc:** duplicate mobile menu button on transactions pages removed; all-caps form labels (34) → sentence case; Transactions page got a real h1; sidebar footer shows the signed-in role; nav scrollbar visible; admin P&L / cash tiles unified.

**Left as-is, with reason:**
- `/owner/**` renders in its own dark theme, which includes gradient-text titles. It is a separate world by earlier decision, and many owner APIs refuse super-admin (401/403), so those pages show error states for this account. Review the owner panel signed in as owner.
- `/super-admin/lead-funnel` returns 500: the backend cannot reach the external Callby service from local dev ("Failed to fetch filter options from Callby"). Not a UI defect.
- Consultation forms keep their 1px fading section rules (print-document detailing).
- `/owner/employees/leadership/[tlNameKey]` was not reachable (needs a team-lead key, not an ID).

**Small follow-ups:** decorative icon tiles remain in the HR "Applied Online" and admin "Payroll & Staff" headers; 10px chart axis labels (recharts default) could go to 11px.

## Session 5 (2026-11-18) — structural redesign pass, verified in the browser

**Why.** The user judged sessions 1–4 superficial. This pass fixed structure (layout, hierarchy, density, motion) rather than CSS alone. Skills used: Impeccable (Operate mode, craft floor), Emil Kowalski's `animate` (motion rules), the dataviz skill (validated chart palette). The Taste skill (`design-taste-frontend`) targets marketing sites, so only its general anti-template rules applied.

**Root causes fixed globally:**
- **Tailwind v4 bare `border` = currentColor.** Every bare `border` / `border-b` rendered near-black. `globals.css` has the v4 upgrade-guide compatibility rule (`@layer base`, border-color gray-200).
- **Negative money** showed as `₹-1,41,864`, and some amounts had 3 decimals. `formatCurrency` (`lib/financeUI.js`) now prints `-₹1,41,864`, max 2 decimals.
- **Dev server gotcha.** Turbopack's Tailwind scanner stopped seeing new classes in edited JS files. Touching or adding an `@source` line in `globals.css` forced a rescan (the line was removed after).

**System additions:**
- Motion layer in `globals.css`: `.page-in` (route entrance via `app/admin/template.jsx` + `.app-sidebar + *`), `.press`, `.stagger`, `.expand` (grid-rows accordion). Reduced motion keeps opacity fades and drops movement.
- Recharts axis, grid and tooltip themed globally.
- `scale-in` no longer starts from `scale(0)`.
- Sidebar: Ctrl/⌘K page search (`PageSearch` in `AppSidebar.jsx`, role-filtered, no animation by design), indigo-tint active state, uppercase group labels, bottom fade mask on the nav.
- `components/ui`: new `FormSection` + `FormActions` (settings-style form layout with a sticky action bar).
- `StatCard`: icon tiles removed. KPI rows are hairline-divided strips (`gap-px bg-gray-100` grid) instead of separate cards.
- `InputField`: new `hint` prop.
- Chart palette: inflow `#3d50e0` / outflow `#d97706` (validated: CVD ΔE 33, contrast ≥ 3:1). Multi-series uses the dataviz 8-slot palette in fixed order.

**Pages rebuilt (each screenshotted after the change):**
- **Admin dashboard:** balance-sheet strips, P&L + cash flow strips, "How it's calculated" expanders, chart grid with Needs-attention beside the trend, desktop-only sticky filters.
- **Employees** (StaffTable, 3 role pages), **Patients** (PatientTable, 6 routes), **Transactions** (admin toolbar, underline tabs, merged detail row; plus reception, collab, sales, stocks copies), **Reports** (admin, super-admin, reception, collab → row list, branch select, segmented dates, stale "Quick reference" removed).
- **Add Employee** (admin + HR) → FormSection layout.
- **Patient record:** v4 borders, neutral payment tiles.
- **Ledger tabs** → underline. Finance components: no caps, no tone tiles, no violet.
- **PRP ×3, Collab Settlement, Vendors avatars, consult forms ×4** (hero icon removed, "Counsult" typo fixed), **StepHeader ×8** patient forms, **Super-admin performance** chart colours.

**Session 5b, remaining pages (all screenshotted after the change):**
- **Surgery reports:** removed hard-coded fake "+12% / +8% / +15%" trend badges. KPI strip; single-hue distribution bars.
- **Sales agents:** plain right-aligned table. Conversion rates are no longer all red (thresholds were 70/50 against real rates of 13–35%). Quiet View toggle; scrolls sideways at phone width instead of overlapping (bug predated this work).
- **Sales performance:** KPIs moved from the bottom (solid colour blocks) to a top strip; filters as an inline row; top-15 agent charts instead of ~260 unreadable bars; L/Cr axis ticks; validated colours.
- **HR candidates, applied, visited, selected, rejected + super-admin interviews:** neutral chips and avatars, sentence-case headers, row actions always visible.
- **Create transaction (all roles):** underline tabs on one row, quieter section cards, 40px primary buttons.
- **App-wide:** 136 hand-written input classes normalised to the system input (36px, one border, one focus ring).
- **Mobile 390px:** 15 key pages crawled, no horizontal page scroll.

**Still open:** owner panel (separate world by decision); a full narrow-width pass on every remaining route (only the 15 key pages were checked at 390px); merging the duplicated role transaction and report pages.

## Session 5c (2026-11-18): colour theme + user theme picker

The user disliked the indigo theme and chose **graphite + emerald**, plus a user picker for accent and light/dark/system.
- **Tokens** (the `globals.css` header is generated):
  - gray/slate/zinc/neutral/stone = zinc. `indigo-*` = `var(--accent-*)`, literal values per accent (emerald default, blue, violet). `white` = `var(--surface)`.
  - **Primary actions are graphite:** unlayered overrides of `bg-indigo-600` / `hover:bg-indigo-700` / `active:bg-indigo-800`, so the accent stays for focus, active nav, tabs, links and charts.
  - **Dark mode** (`html[data-mode="dark"]`): every hue scale reads reversed (50↔950). `gray-950` stays darkest, for scrims, so never use `text-gray-950`. Surface oklch(18.5%).
- **Runtime:**
  - `lib/theme.js` (client: read/save/apply, `useChartColors`).
  - `lib/themeBoot.js` (server-safe pre-paint script in the root layout `<head>`). Hooks cannot live in a module the server layout imports.
  - `components/ThemeSync.jsx` (route + OS sync).
  - The picker is in the AppSidebar footer (Palette icon). The landing page "/" and `/owner/**` are never themed.
- **Charts:** inflow `--chart-in` (emerald #047857 / blue #2563eb / violet #7c3aed), outflow `--chart-out` #d97706. Each pair was validated in light and dark. Teal was rejected (chroma too low) and rose too (red as inflow reads negative).
- **Verified:** light, dark and blue accent on admin pages; a dark sweep of 9 role pages; picker popover in light and dark.

## Session 5d (2026-11-18): popups, dark mode + phone sweep, detail pages

- **Popups (13, opened with real clicks; open-only, nothing submitted) in dark and light:** filter drawers, KPI drill panel, accounts dropdown, Record Borrowing, New Collab Case, Add Session, Add Candidate, Add Incentive, New User, master-data category.
  - Fixed: drawer scrim built from `slate-900/40` turned light in dark mode (now `gray-950/40`).
  - Fixed: solid violet/purple fills and financing-module violet tints moved to the accent (purple status badges kept).
- **Dark mode at 390px across all 132 non-owner routes,** including 23 detail and edit routes with real IDs: no horizontal page scroll.
  - Fixed: gradient page wrappers on role transaction pages (navy in dark, faint blue in light).
  - Fixed: bill modal gradient header and buttons.
  - Fixed: role transaction tables (purple branch chips, blue payment-type chips, coloured row actions, empty pill when no payment type).
- **Detail and edit pages:**
  - Update Employee (admin + HR) rebuilt on FormSection.
  - Patient record for collab, reception, sales and surgery got the admin record pass.
- **Not changed, on purpose:** consultation forms and invoices are self-styled paper documents and render identically in either mode. `/owner/**` is still its own design.

## Session 5e (2026-11-18): Owner panel brought into the CRM theme

- `app/owner/owner-theme.css` ends with a "CRM theme integration" block that maps every owner token (bg, surfaces, ink, lines, pos/warn/crit/info, accent) to the CRM tokens. The owner panel therefore follows mode and accent with no page edits. All 33 tokens were verified resolving in the browser.
- **Removed:**
  - IBM Plex (now Geist) and the animated neural backdrop.
  - Decorative gradients (now solid) and gradient-text figures and titles.
  - Rainbow sidebar icon tiles, side stripes on cards and callouts, KPI top stripes.
  - All-caps th and KPI labels.
  - Topbar glass; the topbar title was also being clipped.
- `components/owner/ThemeContext.js`: the topbar light/dark toggle now writes the shared preference (lib/theme). `data-theme` on .owner-app mirrors html[data-mode]. `themedPath` / boot script now theme `/owner` too; only "/" (landing) is excluded.
- **Verified:** dashboard, finance and employees in light, dark and the blue accent; a dark sweep of all 59 static owner routes. "Something went wrong" panels there are external Callby API failures in local dev.

## Session 6 (2026-11-26): structural rebuild of the shell + representative pages

**Why.** The user judged the previous redesign generic: every page was title + KPI strip + table card on a near-white ground, the sidebar sat on the same surface as the content, there was no app header, and only 5 pages used the primitives. Skills read and applied: Impeccable (Operate mode, craft floor), Emil Kowalski's `animate`, Taste (`design-taste-frontend`: marketing-site workflow, so only its general rules applied). Direction chosen by the user: "Evolve graphite".

**Shell (one component, every role):** `AppSidebar.jsx` now renders the sidebar *and* a fixed app header.
- Three surface layers: `--frame` (sidebar + header) < `--canvas` (page ground, = gray-50) < `--surface` (cards). Neutrals warmed slightly (hue ~70, very low chroma) via `scratchpad neutrals.mjs` (gray/slate/zinc/neutral/stone, light + dark).
- The element after `<aside.app-sidebar>` is the content column: an inset, rounded canvas that **scrolls on its own** (globals.css "App shell"). Consequences handled globally: page `sticky top-0` bars stick under the header; `min-h-screen`/`h-screen` inside the canvas become canvas height; direct-child `overflow-*` wrappers are flattened (no double scrollbars); print resets it.
- Header: breadcrumb (derived from the nav config), page search (Ctrl K, unchanged palette), theme popover, account menu (name, email, role, log out). Popovers stay mounted and transition in/out (150ms, strong ease-out, origin top-right). No notification bell: there is no notifications backend.
- Sidebar: active item = raised surface on the frame; sentence-case group labels that collapse (grid-rows, persisted in localStorage); rail mode unchanged. The sidebar must stay the **last** element the component renders (the column is its next sibling).
- Canvas-wide normalisers: h1 = 20/28 semibold; tables = 13px body.

**Pages rebuilt (screenshotted):**
- Admin dashboard: balance sheet as a statement (net position leads, assets vs liabilities to scale, ledger rows); P&L and cash flow as side-by-side statement panels with delta chips and proportion bars (`DashboardCards.jsx`: StatementRow / StatementPanel / SplitBar).
- Employees (StaffTable, 3 roles): KPI strip, profile tabs inside the table card (underline), plain profile/status cells, hover-revealed row actions.
- Transactions (all roles): single-line rows with an expand column, meta folded into Details, neutral income amounts (expenses rose with a minus), hover-revealed actions; fixed a stray "0" in expanded details (`hasCollab` falsy-zero).
- Patient record (5 roles, `scratchpad record.mjs`): patient name as title with status/branch/phone meta, duplicate in-card "MEDICAL RECORD" header removed (the PDF has its own HTML template, untouched), quiet labels, "—" instead of N/A.
- Patient forms (8): labelled numbered stepper replaces unlabeled icon circles.
- Codemods: white sticky header bars → plain canvas headers, icon tiles beside h1 removed (8), subtitles normalised (43), `lg:px-12 py-4` → system padding, panel titles 15px → 14px.
- Shared patient status vocabulary: `lib/patientStatus.js` (PatientTable, reception + collab dashboards).
- Stocks module header (`stocks/ui.jsx`) and ledger metrics (`LedgerMetrics.jsx`) brought onto the standard header / hairline strip.

## Session 6b (2026-11-26): remaining pages

- **Create/edit transaction (all roles):** sections now live in one form surface divided by hairlines (`TransactionSectionCard` is a section, its parent column is the surface; Revenue, Contra, Direct expense, Suspense forms + LineItemsEditor). Back is an icon button beside the title. Summary panel neutral (no emerald total).
- **Form controls:** 43 hand-rolled inputs/selects/textareas normalised to the system control (`scratchpad inputs.mjs`, keeps `${}` expressions); field labels 13px/medium. Fixed broken `ring-indigo-500/30/15`-style classes (no focus ring rendered) in stocks, HR and the candidate modal.
- **Stock module:** branch card grid → branches table (click a row to filter, same behaviour); stat strip label-first; input token 36px with a working focus ring; `${input} w-NN` width conflicts fixed (toolbar no longer stacks); product rows without initial tiles/chips; stock transactions de-chipped.
- **Shell-less loading states fixed** on sales/collab/reception/stock transactions, sales performance and counsellor errors (early returns now render the role sidebar).
- **Role transactions (reception, collab, stock):** procedure/payment/method chips → text, 48px rows, KPI strip.
- **PRP ×3:** KPI strip, plain type text, no initial avatars, Export as secondary.
- **Close book:** standard underline tabs, neutral stat strip. **Receipts/Payments:** reconciliation strip neutral (negatives rose); `AccountingTable` normal-case headers, `formatCurrency` (no 3-decimal amounts), `bare` mode so DrillDownTable no longer nests a bordered table in a card.
- **HR:** KPI strips (applied, visited, selected, rejected, candidates), neutral avatars, plain experience/HR text, segmented status filter, duplicated header count removed; candidate modal fields on the system control. **HR + sales reports:** card grid → row list (copy unchanged).
- **Manage users:** neutral role chips (role is a category, not a status), role filter strip of real buttons, neutral avatars and row actions.
- **Alignment pass:** all pages on the 32px canvas edge; narrow forms left-aligned instead of centred.

## Session 7 (2026-11-29): light-blue identity, functional fixes, pagination, performance

**Brief.** The user's "final refinement" brief: a light-blue identity, real functional fixes, pagination, page speed, popups, grid layouts for the reports pages. Their decisions in this session:
- Blue only, keep dark mode. The accent picker is removed.
- Primary buttons are solid blue.
- Users are office desktops, all day.

PRODUCT.md was written (Impeccable init gate).

**Skills read and applied:**
- Impeccable: Operate mode and the craft floor.
- Emil Kowalski `animate`: easing and duration tables, reduced motion.
- dataviz: chart form and the palette validator.
- Taste (`design-taste-frontend`): marketing-site workflow, so only its "one system" rules apply (one button pair, one card style, one radius scale).

### Phase 2: tokens (global, done)
- `globals.css` header regenerated (script `scratchpad/tokens.mjs`):
  - Neutrals are clean grey-blue (hue about 250, low chroma), light and dark.
  - Accent is a professional blue (`--accent-600` = oklch(55% .18 255)), so every `indigo-*` utility follows it. The frame (sidebar + header) is a faint blue-grey.
- The graphite primary override is removed: `bg-indigo-600` is the blue primary again.
- The accent attribute blocks are removed (`html[data-accent]`). Dark mode is blue-slate with its own accent steps.
- Charts: inflow `#2563eb` light / `#3b82f6` dark, outflow `#d97706`. Validated with the dataviz script; `#60a5fa` failed the dark lightness band.
- `.skeleton` uses tokens. Dead CSS removed: nav-pulse / brand-glow keyframes, `.barChart`.
- `lib/theme.js`, `themeBoot.js`, ThemeSync and owner ThemeContext: no accent. Old saved prefs are harmless (no data-accent is written any more).

### Phase 3: shell (done)
- AppSidebar: blue brand mark, light-blue active item (`bg-indigo-50 text-indigo-700` + inset ring), blue-tint avatar and search highlight, cool shadows. The appearance popover is mode only (light, dark, system).

### New shared primitives (`components/ui`)
- `Modal`: native `<dialog>`. Top layer, so it's never clipped. Focus trap and Esc are native. Sizes sm/md/lg/xl. The body scrolls; header and footer are fixed. `busy` blocks closing mid-save. Entrance pop-in 200ms, backdrop fade, reduced motion = fade.
- `ConfirmDialog`: replaces `window.confirm` and hand-rolled delete popups.
- `Pagination`: server-driven, with range text, rows-per-page, "Page n of m", prev/next and loading.
- `stocks/ui` Modal now delegates to the shared Modal.
- `.expand-in` animation for panels that open in place.

### PRP (admin, reception, collab): rebuilt, with pagination
- **Problems:**
  - One day only, no pagination; status and type were filtered client-side.
  - A full-page spinner with no shell while loading.
  - A dynamic Tailwind class (`bg-${…}`) that never rendered.
  - Emoji as icons; `window.confirm` for delete; three hand-rolled modals.
  - Three ~1,100-line copies of the same page.
- **Now:** one `components/prp/PrpSessionsPage.jsx` (pages are 10-line wrappers).
  - Periods: Today, Yesterday, 7 days, This month, Custom.
  - Server-side status, type and search filters. Pagination with 25/50/100 rows per page.
  - The page number is keyed to the filter set, so a filter change goes back to page 1 with one request.
  - A stale-response guard; skeleton on first load, dimmed table while paging.
  - ErrorState with retry; empty states that teach.
  - Add session, Mark paid and Export are shared Modals with inline validation; delete uses ConfirmDialog.
- **API:** `lib/prpSessions.js` is shared by both routes.
  - IST day bounds (were server-local `setHours`).
  - Parallel queries; only the fields the page shows are selected.
  - `?page=` returns one filtered page plus the period summary. Without it, the full lists still come back for the Excel export.
- **Fixes found on the way:**
  - The revenue calc checked `t.isSettlement`, but the mapping dropped that field, so settlement entries counted as PRP revenue. The field is now carried through.
  - PRP POST/PATCH/DELETE created or removed revenue transactions without invalidating the finance cache, so dashboards and transactions could be stale. They now call `cacheInvalidate("finance","owner","patients")`.
  - New index `Patient { "afterSurgery.prp.date": 1 }`: the unpaid-session lookup was a full collection scan.
- **Old PRP:** checked. It is a single add form (no list), so pagination doesn't apply.

### Transactions (admin + super-admin, shared `TransactionsListPage`)
- **Problems:**
  - Every filter, sort or page change replaced the whole page with a full-screen loader (toolbar and filters vanished).
  - A filter change after page 1 fired two requests; no stale-response guard.
  - An error replaced the page.
  - The delete popup had no busy state (double submit).
  - Date inputs were hidden in the panel; nested card-in-card filter panel with an icon tile and a black Apply button.
  - Active-filter chips showed only while the panel was open.
- **Now:**
  - Skeleton only before the first response; afterwards the table dims (`aria-busy`). Inline ErrorState with retry. Keyed page plus a request guard.
  - Shared Pagination (10/25/50/100, default 25). ConfirmDialog delete with a busy state.
  - Toolbar: search, date presets plus inline From/To (applied at once, invalid range flagged), "Pending approval" (expense), "More filters" with a count, "Reset all".
  - The panel is a flat band of multi-selects with Apply/Reset. The chips row (`ActiveFilterChips`) is always visible; each chip has the label "Remove filter: …".
- **API:** search text is now regex-escaped. It was raw `$regex`, so typing `(` returned 500. The same bug was fixed in 10 more routes through `lib/escapeRegex.js`: patients, sales patients, stocks, vendors, payables, receivables, HR candidates, leads, interviews, collab cases.
- Verified that the finance cache (30s) is invalidated by every transaction write route.

### Reports (admin + super-admin): grid layout
- Shared `components/reports/ReportsLayout.jsx` (`ReportsScope`, `ReportLibrary`) and `ReportsSnapshot.jsx`.
- The scope (branch and period) drives both the snapshot and the exports.
- **Snapshot grid:**
  - KPI strip: revenue, appointments, ready for surgery (with % of appointments), surgeries. Deltas vs the previous equal period come from `/api/admin/dashboard`.
  - Daily revenue chart (8 cols): recharts, loaded with `next/dynamic`, one hue, no legend, tooltip. The API only has fixed windows, and the label says which window is shown.
  - Revenue by procedure (4 cols): proportion bars with amount and share.
- **Library:** a grid of category boxes (with a Pinned box first) of compact report rows (star plus icon download). Export filters sit behind a toggle.

### Entries report: grid layout
- **Overview grid:** a "Data quality" composition bar plus four priority cells (the counts double as filters, % of scanned) in 8 cols, and "Most common gaps" as a ranked list with bars in 4 cols.
- **List:**
  - Toolbar with search, branch and status inline; area, dates, sort, priority and type under "More filters"; a "changed, not applied" hint.
  - Skeleton on first load, dimmed while paging, ErrorState with retry.
  - Shared Pagination with page size, sentence-case statuses, a real expand button (`aria-expanded`), and Badge chips. No uppercase micro-labels; the h1 icon tile is gone.

### Create transaction: line items (medicine + service, every role)
- `LineItemsEditor` rebuilt:
  - Quantity stepper (−/+), ₹-prefixed rate.
  - Stock, MRP and selling price shown under the picked medicine.
  - Non-blocking warnings: "Only N in stock", "Already added on another line".
  - Line count, units and subtotal. The remove button is disabled on the last line (the `alert()` is gone). The layout stacks on mobile.
- Fixed: picking a medicine filled the rate but left the line total at ₹0 until another edit, so the summary panel read ₹0. Stored amounts were always right, because the server recomputes `qty × rate`.

### Verification status
- A syntax and undeclared-component check (`scratchpad/jsxcheck.mjs`, TypeScript parser) passes on every edited file. ESLint's config only covers `.js`, so `.jsx` files are never linted (pre-existing gap).
- The edited API routes compile on the dev server (401 when signed out, no 500s).
- **Browser QA pending:** the saved super-admin session expired. A login window was opened for the user; screenshots follow once they sign in.

### Still to do (this brief)
- Super-admin dashboard + interviews.
- Patient list / record / edit.
- Assets and liabilities pages, close-book, receipts, payments.
- Stocks dashboard, add stock, audits.
- Master data, reception dashboard, incentives.
- Remaining hand-rolled popups → `Modal` (about 60 overlays).
- Role transaction pages (reception, collab, sales, stock) still have their own filters and pagination.
- Visual QA in light and dark at 1440 and 390.

## Session 7b (2026-11-29): browser QA of batch 1, measured performance work, more pages

Signed-in QA restored: the user signed in through a visible Chrome window on the QA profile, which was then closed gracefully and relaunched headless.

### QA fixes (from screenshots)
- `inputClass` always added `w-full`, so every width override lost. It now skips `w-full` when the caller passes a base `w-*`. This also fixed the PRP treatment select and the transaction toolbar dates.
- Dates saved as a bare day (UTC midnight) showed a fake "05:30 am". `formatTime` (transactions) and the PRP date column now hide a time that is exactly UTC midnight.
- `formatCurrency`: amounts with paise print two decimals (`₹8,18,155.10`, not `.1`); whole rupees print bare. Edge cases checked.
- Reports: scope row (presets plus branch) moved under the title. The chart fills its panel. The library boxes use CSS columns (no ragged gaps).
- The dashboard no longer draws a one-bar chart for a single day: it states the day's total and offers 7- or 30-day buttons. Entries report: gaps list trimmed to 5 so both panels end together.
- Line items: one-row layout only at `2xl`. Below that, the picker gets a full row and qty/rate/amount/remove sit in a second row. The SearchableSelect trigger is the 36px system control.
- PRP modal: fieldset/legend replaced (the legend sat on the border). Mobile KPI grid had no empty cell.
- SearchableMultiSelect trigger 44px → 36px system control (blue focus, blue count badge).
- Verified: dark-mode primary button is dark text on light blue (about 6:1).

### Performance (measured from the signed-in browser; Redis bypassed locally)
| Endpoint | Before | After | Fix |
|---|---|---|---|
| `/api/payables/summary` | 6.1 s | 2.3 s | Advance lookup rewritten (see below) |
| `/api/close-book/overview?side=liabilities` | 10.7 s | 3.9 s | Same (it uses the grouped stages) |
| `/api/payables/grouped` stages | 6.0 s | 2.4 s | Same |
| `/api/stocks/get` (every transaction form's medicine picker) | 995 KB | 146 KB | List omits `editors` history |
| `/api/hr/candidates` (HR lists) | 8.2 MB, 3.0 s | 19 KB, 155 ms | Server pagination + counts; `.lean()`; indexes |

- **Payables root cause** (profiled, not guessed): the `advances` `$lookup` evaluated a `$map` over every advance's settlements for every payable (2,307 × 611). The transactions lookup was already indexed (470 ms).
  - Replaced by two indexed equality lookups (`settlements.payableId`, legacy `settlesPayableId`, deduped) in `lib/payableAggregation.js` (`advanceSettlementLookups`, `advancePaymentRowLookups`).
  - **Equivalence verified payable by payable against the previous code:** 0 differences across 2,307 payables and 4 grouped modes. Totals match to the paisa.
- **HR candidates API:** `?page=` mode filters, sorts, counts and pages on the server.
  - Supported: experience, source, position, assigned HR / unassigned, applied and interview ranges, salary range, min rating, all 6 sorts including rating (same average-of-set-scores rule).
  - Returns tab counts, filtered status split, and position/source lists. The old full-list mode is kept for callers without `page`.
  - New indexes `Interviewer { createdAt }`, `{ source, createdAt }`, `{ status, createdAt }` (the collection had none).
  - `/hr/candidates`, `/hr/applied` and `/hr/visited` converted (shared Pagination, skeleton, dim while paging, ErrorState). `/hr/selected` and `/hr/rejected` stay client-side: small status-filtered sets, and their average-rating KPI needs the full set.

### More pages
- **Super-admin interviews:**
  - One six-cell KPI strip; the two source cells filter. The duplicate QR/online cards with icon tiles are gone.
  - Underline tabs, Badge statuses, readable source column.
  - Candidate detail is a shared Modal with sectioned definitions. Shared Pagination replaces buttons that only reached pages 1–5.
  - Stale-response guard, skeleton, error state.
- **Assets and Liabilities overview** (`LedgerOverview`, shared): grid with total + composition, a ledger list with share bars ("Not in total" badge for borrowings, which the total excludes by existing design), an ageing panel with bars (90+ in rose), and top outstanding. A failed load now shows an error with retry; it used to fail silently.
- **Master data:**
  - The local Modal delegates to the shared native-dialog Modal.
  - Segmented status filter; sentence-case panel headers with a "Used" column label; empty sub-type panel teaches; category-type badges neutral/blue (were warning amber/green).
  - System inputs and labels.
- **Confirmations app-wide:**
  - `components/ui/confirm.jsx` `confirmAction()` is a promise-based ConfirmDialog.
  - All 31 `window.confirm` calls in 25 files are converted: a codemod changed 29 in async handlers, and 2 were changed by hand (stock/vendor edit "discard changes").
- **All 53 legacy `.overlay-in` modals:** the dialog is capped to the viewport height and scrolls inside (global CSS), so none can run off-screen.

### Session 7c (same day)
- **Reception dashboard:** 8 recent patients (was 5). The Shortcuts panel, which duplicated the sidebar, is removed.
- **Close book:** stat hints sit under the figure.
- **Patient record/edit (10 files, every role):**
  - The edit title is the patient name; readable status plus a short ID; dates in en-IN.
  - No glyph icons (✓ ✗ ⚠).
  - The record header has an "Edit patient" primary action; Download PDF is secondary.
  - Steppers use the blue current/done states and wrap instead of clipping step 6.
- **Graphite leftovers:** login/register brand mark, financing tabs, role transaction category tabs, transaction page numbers, bulk import, lead-funnel button → brand blue.
- **Verified:** crawl of 25 changed routes shows no error overlay, an h1 on each, and no sideways scroll.
  - The ConfirmDialog opens from the PRP delete.
  - PRP filtered totals equal the summary (unpaid 65/65, paid 16/16, GFC 28/28), and paging returns all 81 rows exactly once.

### Session 7d (same day)
- **Stock audit:** the server applies the search, vendor, product and patient filters and the sort, and returns one page.
  - Response 3 MB → 132 KB. The KPI figures and type counts come from the server over the full filtered set, as do the dropdown options.
  - Before, all 6,765 events were rendered at once; now it uses shared Pagination (25/50/100/200).
  - Excel export fetches the full filtered list on demand. Sale transactions are fetched with only the fields the audit uses.
  - Fake 05:30 times hidden (`when()` in stocks/ui); profit cells don't wrap; decorative filter icon tile removed.
- **Sales transactions:** used to download every transaction (`limit=10000`). It now pages on the server like the other roles, with a request guard and keyed page.
  - KPI totals now come from server stats, which exclude credit methods, settlements and pending items. They match the admin transactions page.
- **Receipts and Payments:** the meaningless "—" (settled) column is dropped. `DrillDownTable` now drops any column whose label is null. The duplicate section headings are gone.
- **Legacy modals (36 files):** 11 decorative header icon tiles removed; titles 15px; dialog radius xl.
  - `components/OverlayEscape.jsx` (root layout) lets Escape close the top-most legacy overlay through its own Close button. Tested on HR Add Candidate.
- **Dark (7 pages) and 390px (10 pages) sweeps:** coherent; no sideways scroll.

### Still open
- `/stocks/dashboard` lists 363 products client-paged (payload now small).
- Remaining hand-rolled popups → shared Modal (they now at least fit the viewport).
- Pages not yet given a design pass this session: patients record/edit, reception dashboard, incentives (4 roles), close-book ledger, receipts/payments, stocks add/transfer, role transaction pages.

### Session 7e (2026-11-30): role transaction lists unified
- Reception, collab, sales and stock `/transactions` are now thin wrappers over the shared `TransactionsListPage`. About 4,700 lines of four near-duplicate pages were removed (backups in that session's scratchpad `role-tx-backup/`).
- **New props:**
  - `basePath`: create and edit links per role.
  - `categories`: role pages show Transplant, Service, Medicine and Expense; admin keeps All, Contra and Suspense.
  - `allowReverse`: false on role pages, as before. Reverse renders only when a handler is passed.
  - `branchOptions`: null hides the filter for reception (the server scopes the branch); collab gets its 19 cities.
  - `description`.
- **Privacy kept:** the shared table, mobile card and CSV export now mask phones with `maskPhone(phone, role)`, exactly as the role pages did (full number for admin and super-admin only).
- Role pages therefore gain the admin list's fixes: server paging, no full-page reloads, inline dates, filter chips, ConfirmDialog delete, skeleton and error states.
- **Verified in the browser (2026-11-30):**
  - All four role pages render with Transplant/Service/Medicine/Expense tabs and no Reverse.
  - Reception loads yesterday's 25-row page, and Edit opens `/reception/transactions/edit/<id>`.
  - Masking can only be fully confirmed with a non-admin login.
  - `/stocks/transactions` first hit a stale Turbopack chunk ("default export is not a React Component"); a content edit forced a recompile.

### Session 7f (2026-11-30): legacy overlay keyboard behaviour
- `components/OverlayEscape.jsx` (root layout) gives every legacy `.overlay-in` popup what the native-dialog Modal has: Escape closes it (via its own Close button), focus moves into it on open (first form field), Tab/Shift+Tab cycle inside it, and focus returns to the trigger on close. Native dialogs are skipped.
  - One MutationObserver, batched to one check per animation frame.
- **Verified:** on HR Add Candidate, focus lands in Full name, Tab from the last control wraps to the first, Escape closes, and focus returns to the trigger.

### Session 7g (2026-11-30): incentives
- **`IncentiveEntryForm`** (4 incentives pages + the Incentive tab on collab/sales create transaction and IncentiveTabSwitcher):
  - System controls and labels; "New incentive" title (the duplicate gift-icon heading is gone).
  - A divider between the who-fields and the amount/date fields; alert-role error.
  - Standard primary button with a required-fields note.
- The four role pages lose their redundant Back link (the sidebar navigates); subtitle styling normalised.
- **Verified:** /hr/incentives screenshot.

### Session 7h (2026-11-30): popups were trapped in the content column, fixed
- **Bug** (introduced in 7780eb5): the route-entrance animations (`.page-in` on admin/template.jsx and `.app-sidebar + * > :not(.page-in)` for every role) used `animation-fill-mode: both`.
  - After finishing they kept `transform: matrix(1,0,0,1,0,0)`. Any non-none transform makes the element the containing block for `position: fixed`.
  - So every legacy `.overlay-in` popup rendered inside the content column: the scrim covered only the canvas, and tall dialogs were cut off at the bottom (seen on Financing, Record borrowing).
- **Fix:** entrance animations whose end state is the natural state (`page-in`, `stagger`, `animate-tab-in`, `expand-in`, `animate-scale-in`) now use `backwards` fill. There is a comment at `.page-in`.
- **Verified:** the overlay box is 0,0 1440×900, `.page-in` computes to `transform: none`, and a forced red scrim covers the whole viewport, sidebar included.
  - Note: headless captures don't render the 40% oklab scrim on that page, though the computed colour is correct.

### Session 7i (2026-11-30): legacy popups brought to the shared-dialog look
- **Header icon tiles:** an AST pass (`scratchpad tile-ast.mjs`) removed 5 more decorative tiles; it only matches a square tile whose next sibling holds the popup title. Contra and Suspense detail tiles are kept, as they are not headers.
- **14 finance popups:** frame matched to `<Modal>`: white body (the grey tint is gone), header `px-5 pt-4 pb-3.5` with a gray-100 rule, footer `bg-gray-50/70 px-5 py-3`, 13px subtitle, xl radius with a hairline border.
- **85 class replacements in 13 finance components:**
  - Inputs and selects are system controls (~36–38px, gray-200 border, blue focus ring); `py-2` rather than a fixed height, so textareas still grow.
  - Labels 13px medium. Buttons are 36px rounded-lg, with rose for danger.
- **Verified** on Financing, Record borrowing: control heights 36/38 (42 = party-type toggle chips).

### Session 7j (2026-11-30): non-finance popups and pages
- An AST token pass (`scratchpad control-tokens.mjs`) touched only `button`, `input`, `select` and `textarea` className strings, including template-literal parts and nested strings. It changes size and shape tokens (radius, padding, weight, shadow, focus ring, border grey) and never colours.
  - 157 class strings across the 27 non-finance files that hold legacy overlays (HR, collab, stock, patient forms, transactions, manage users).
  - Tested on a sample first; every file passes the syntax check.
- **Verified:** HR Add Candidate (centred, no header tile, standard controls), the patient edit form and collab settlement render with no errors. Add stock and Transfer stock reviewed; no changes needed.

## Next session — suggested order

1. Visual QA of the shell and tokens (log in as each role).
2. Remaining shared tables: `finance/DrillDownTable.jsx`, `StaffTable.jsx`, `stocks/ui.jsx` → adopt the `table` class map from `components/ui` (sticky header, right-aligned numbers).
3. List pages per role (patients, transactions, not-visited, reports) → `Page` + `PageHeader` + `Panel`.
4. Detail and edit pages (`[id]`, `edit/[id]`) and long forms (add-patient, book-consult) → `Field` grouping into sections.
5. Admin finance area (assets, liabilities, financing, close-book, receipts, payments).
6. Stocks, HR, super-admin inner pages.
7. Decide on `/owner/**` (keep its own theme or fold into tokens).

## Route checklist

`[x]` = redesigned in a page pass. Unchecked routes still get layers 1–5 (tokens, guards, codemods, shell) but not a hand pass yet.

### public (1)

- [ ] `/`

### admin (40)

- [x] `/admin/assets` — overview grid (session 7)
- [ ] `/admin/assets/advances`
- [ ] `/admin/assets/cash-book`
- [ ] `/admin/assets/loan-accounts`
- [ ] `/admin/assets/receivables`
- [ ] `/admin/close-book`
- [ ] `/admin/collab-settlement`
- [ ] `/admin/collab-settlement/patient`
- [x] `/admin/dashboard` — polished pass 1
- [ ] `/admin/deleted-data`
- [ ] `/admin/employees`
- [ ] `/admin/employees/[id]`
- [ ] `/admin/employees/add-employee`
- [ ] `/admin/employees/merge`
- [ ] `/admin/employees/update/[id]`
- [ ] `/admin/financing`
- [x] `/admin/liabilities` — overview grid + 2.7x faster API (session 7)
- [ ] `/admin/liabilities/borrowings`
- [ ] `/admin/liabilities/payables`
- [ ] `/admin/liabilities/payables/employees`
- [ ] `/admin/liabilities/payables/other`
- [ ] `/admin/liabilities/payables/rent`
- [ ] `/admin/liabilities/suspense`
- [ ] `/admin/patient-bulk-import`
- [x] `/admin/patients` — via PatientTable pass (session 3)
- [x] `/admin/patients/[id]` — header + edit action (session 7)
- [x] `/admin/patients/edit/[id]` — header + stepper (session 7)
- [x] `/admin/payments` — session 7d
- [x] `/admin/prp` — rebuilt, server pagination (session 7)
- [x] `/admin/receipts` — session 7d
- [x] `/admin/reports` — grid + snapshot (session 7)
- [x] `/admin/settings/master-data` — session 7
- [ ] `/admin/stocks`
- [x] `/admin/transactions` — via transactions components pass (session 3)
- [x] `/admin/transactions/create` — line items rebuilt (session 7)
- [ ] `/admin/transactions/edit/[id]`
- [ ] `/admin/uploads`
- [ ] `/admin/vendors`
- [ ] `/admin/vendors/create`
- [ ] `/admin/vouchers`

### book-consult (1)

- [ ] `/book-consult`

### collab (15)

- [ ] `/collab/add-patient`
- [ ] `/collab/book-consult`
- [ ] `/collab/collab-settlement`
- [x] `/collab/dashboard` — polished pass 1
- [x] `/collab/not-visited` — card grid → table, primitives (session 3)
- [ ] `/collab/old-prp-patients`
- [x] `/collab/patients` — via PatientTable pass (session 3)
- [ ] `/collab/patients/[id]`
- [ ] `/collab/patients/[id]/consultation-form`
- [ ] `/collab/patients/edit/[id]`
- [x] `/collab/prp` — rebuilt, server pagination (session 7)
- [ ] `/collab/reports`
- [ ] `/collab/transactions`
- [ ] `/collab/transactions/create`
- [ ] `/collab/transactions/edit/[id]`

### counsellor (2)

- [ ] `/counsellor/patients`
- [ ] `/counsellor/patients/edit/[id]`

### hr (11)

- [x] `/hr/applied` — server pagination (session 7)
- [x] `/hr/candidates` — server pagination (session 7)
- [x] `/hr/dashboard` — polished pass 1
- [ ] `/hr/employees`
- [ ] `/hr/employees/add-employee`
- [ ] `/hr/employees/update/[id]`
- [ ] `/hr/incentives`
- [ ] `/hr/rejected`
- [ ] `/hr/reports`
- [ ] `/hr/selected`
- [x] `/hr/visited` — server pagination (session 7)

### login (1)

- [x] `/login` — redesigned (primitives)

### owner (66)

- [ ] `/owner/ai`
- [ ] `/owner/ai/attendance`
- [ ] `/owner/ai/attention`
- [ ] `/owner/ai/clinical-quality`
- [ ] `/owner/ai/health`
- [ ] `/owner/ai/sanya`
- [ ] `/owner/ai/suggestions`
- [ ] `/owner/calls`
- [ ] `/owner/calls/employee-report`
- [ ] `/owner/calls/forecast`
- [ ] `/owner/calls/live`
- [ ] `/owner/calls/report`
- [ ] `/owner/calls/sim-health`
- [ ] `/owner/calls/untracked`
- [ ] `/owner/dashboard`
- [ ] `/owner/employees`
- [ ] `/owner/employees/agents`
- [ ] `/owner/employees/agents/[employeeId]`
- [ ] `/owner/employees/counsellors`
- [ ] `/owner/employees/counsellors/[employeeId]`
- [ ] `/owner/employees/hr`
- [ ] `/owner/employees/hr/[employeeId]`
- [ ] `/owner/employees/leadership`
- [ ] `/owner/employees/leadership/[tlNameKey]`
- [ ] `/owner/employees/links`
- [ ] `/owner/employees/other-staff`
- [ ] `/owner/employees/other-staff/[employeeId]`
- [ ] `/owner/employees/surgery-staff`
- [ ] `/owner/employees/surgery-staff/[employeeId]`
- [ ] `/owner/finance`
- [ ] `/owner/finance/assets`
- [ ] `/owner/finance/expenses`
- [ ] `/owner/finance/liabilities`
- [ ] `/owner/finance/rent`
- [ ] `/owner/finance/salary-incentive`
- [ ] `/owner/finance/transactions`
- [ ] `/owner/hr`
- [ ] `/owner/hr/by-position`
- [ ] `/owner/hr/interviews`
- [ ] `/owner/hr/rejected`
- [ ] `/owner/hr/selected`
- [ ] `/owner/leads`
- [ ] `/owner/leads/follow-ups`
- [ ] `/owner/leads/interested`
- [ ] `/owner/leads/not-interested`
- [ ] `/owner/leads/report`
- [ ] `/owner/leads/retry`
- [ ] `/owner/leads/unattempted`
- [ ] `/owner/marketing`
- [ ] `/owner/marketing/ad-spend`
- [ ] `/owner/marketing/campaign-leads`
- [ ] `/owner/marketing/campaigns`
- [ ] `/owner/marketing/comparison`
- [ ] `/owner/marketing/performance`
- [ ] `/owner/marketing/platforms`
- [ ] `/owner/patients`
- [ ] `/owner/patients/[id]`
- [ ] `/owner/patients/all`
- [ ] `/owner/patients/booking-done`
- [ ] `/owner/patients/converted`
- [ ] `/owner/patients/counsellor-conversion`
- [ ] `/owner/patients/direct`
- [ ] `/owner/patients/not-converted`
- [ ] `/owner/patients/surgery-done`
- [ ] `/owner/patients/surgery-planner`
- [ ] `/owner/statistics`

### reception (15)

- [ ] `/reception/add-patient`
- [ ] `/reception/book-consult`
- [x] `/reception/dashboard` — polished pass 1
- [ ] `/reception/incentives`
- [x] `/reception/not-visited` — card grid → table, primitives (session 3)
- [ ] `/reception/old-prp-patients`
- [x] `/reception/patients` — via PatientTable pass (session 3)
- [ ] `/reception/patients/[id]`
- [ ] `/reception/patients/[id]/consultation-form`
- [ ] `/reception/patients/edit/[id]`
- [x] `/reception/prp` — rebuilt, server pagination (session 7)
- [ ] `/reception/reports`
- [ ] `/reception/transactions`
- [ ] `/reception/transactions/create`
- [ ] `/reception/transactions/edit/[id]`

### register (1)

- [x] `/register` — redesigned (primitives)

### sales (12)

- [ ] `/sales/agents`
- [ ] `/sales/book-appointment`
- [x] `/sales/dashboard` — polished pass 1
- [ ] `/sales/incentives`
- [x] `/sales/patients` — via PatientTable pass (session 3)
- [ ] `/sales/patients/[id]`
- [ ] `/sales/performance`
- [ ] `/sales/reports`
- [ ] `/sales/revenue`
- [x] `/sales/transactions` — server paging, was limit=10000 (session 7d)
- [ ] `/sales/transactions/create`
- [ ] `/sales/transactions/edit/[id]`

### stocks (13)

- [ ] `/stocks/addStock`
- [x] `/stocks/audit` — server filters + paging, 3 MB → 132 KB (session 7d)
- [ ] `/stocks/create`
- [ ] `/stocks/dashboard`
- [ ] `/stocks/edit/[id]`
- [ ] `/stocks/transactions`
- [ ] `/stocks/transactions/create`
- [ ] `/stocks/transactions/edit/[id]`
- [ ] `/stocks/transfer`
- [ ] `/stocks/vendors`
- [ ] `/stocks/vendors/create`
- [ ] `/stocks/vendors/edit/[id]`
- [ ] `/stocks/view/[id]`

### super-admin (12)

- [x] `/super-admin/dashboard` — polished pass 1
- [ ] `/super-admin/employees`
- [x] `/super-admin/entries-report` — grid (session 7)
- [x] `/super-admin/interviews` — rebuilt (session 7)
- [ ] `/super-admin/lead-funnel`
- [ ] `/super-admin/leads`
- [ ] `/super-admin/manage-users`
- [x] `/super-admin/patients` — via PatientTable pass (session 3)
- [ ] `/super-admin/performance`
- [x] `/super-admin/reports` — grid + snapshot (session 7)
- [ ] `/super-admin/stocks`
- [x] `/super-admin/transactions` — via transactions components pass (session 3)

### surgery (9)

- [ ] `/surgery/add-patient`
- [x] `/surgery/dashboard` — polished pass 1 + fake data removed
- [ ] `/surgery/incentives`
- [x] `/surgery/not-visited` — card grid → table, primitives, fake data removed (session 3)
- [x] `/surgery/patients` — via PatientTable pass (session 3)
- [ ] `/surgery/patients/[id]`
- [ ] `/surgery/patients/edit/[id]`
- [ ] `/surgery/reports` — fake fallback removed only
- [x] `/surgery/visited` — card grid → table, primitives, fake data removed (session 3)

## Session 8: Global searchable dropdowns (req. 18)
- One engine: `components/ui/Combobox.jsx` (single) and `components/ui/MultiCombobox.jsx` (multi). Search inside the panel, highlighted matches, arrow keys / Home / End / Enter / Escape (doesn't close the surrounding modal) / Tab, clear button, loading, error and no-results states. Fixed panel portalled into the open `<dialog>` or `<body>`, so it is never clipped and flips up near the bottom.
- `components/ui/SmartSelect.jsx`: drop-in replacement for `<select>` (same props and `<option>` children; onChange gets a native-like `{target:{value,name,id}}`). 8+ options become searchable; shorter or uncontrolled lists stay native. Prompt rows ("Select …") become the placeholder, while "All …" rows stay choosable. `required` and `name` still work through a hidden input.
- Codemod: 203 `<select>` in 79 files became `<SmartSelect>`. `ui/Select` and `InputField` (`select`, `searchable-select`) route through it too.
- `SearchableSelect` (object options, server `onSearch`) re-built on Combobox, with its API unchanged. `SearchableMultiSelect` and `MultiSelect` re-built on MultiCombobox, with their APIs unchanged; they gain chips, remove-one, select all/matches, clear all, and keyboard support.
- globals.css: native selects that stay native get the same chevron as the combobox.
- Verified in the browser: reports branch filter (keyboard search and pick), the financing modal (panel above the modal, Escape, focus return, clear), server-search party picker (results, highlight, selection kept on reopen), transactions Branch multi-select (select all, chips, remove). Lint 0 errors, `next build` passes.
- Not verified: dark-mode screenshot (the QA browser session expired).

## Session 8b: Super-admin dashboard rebuilt
- `app/super-admin/dashboard/page.jsx` rewritten. Same APIs (`/api/super-admin/dashboard` POST, receivables and payables summaries); no API change.
- KPI strip: revenue, surgeries, new leads, lead-to-surgery %. Each shows the change vs the previous equal window, loaded by a second POST that doesn't block the page.
- Daily revenue with average per day, best day and days with revenue. Outstanding balances: to receive, to pay, and the net position.
- Patient pipeline, revenue by procedure (top 6 + "n more"), payment-method mix, PRP & GFC, recruitment, team and inventory, each with a link to its page.
- Periods: Today / 7 days / 30 days (default) / This month / Custom. The period choice is remembered per viewer.
- Build passes. Visual check pending a fresh sign-in.

### Session 8 (2026-11-30)
- **Reception sidebar:** grouped into Front desk / PRP / Money with sentence-case labels (Dashboard stays on top). Config-only; AppSidebar unchanged.
- **Reception dashboard:** title "Front desk" + today's date and branch; Consult form + Add patient actions. One pipeline panel (Appointments > Visited > Converted with stage-to-stage  percentages, a converted / visited-unpaid / not-visited proportion bar) with Revenue beside it. "Recently visited" rows show visit time (date only when the stored time is UTC midnight), counsellor and status. New "Still to arrive today" panel uses `upcomingAppointments`, which the API already returned but the page ignored. Error state with retry instead of silent zeros. No API change.
- **Not yet screenshotted:** the QA Chrome (CDP 9222) was not running.
- **Collab sidebar:** same grouping as reception (Front desk / PRP / Money; Settlement under Money).
- **All 7 /reports pages restored to their pre-redesign versions (7780eb5^)** at the user's request: admin, super-admin, hr, sales, surgery, reception, collab, plus admin ReportCard.jsx / Toast.jsx. Native <select> swapped to SmartSelect again (searchable-select rollout). Surgery reports: the fake "+12% / +8% / +15%" badges stay removed. `components/reports/*` kept (super-admin dashboard uses them). Do not redesign /reports again unless asked.
- **/reports filter sections redesigned** (user request, rest of each page stays original): shared `components/reports/FilterBar.jsx` (Segmented, SearchField, FilterField, MoreFiltersButton, ClearButton, AdvancedFilters, selectClass). Admin + super-admin: search row with More filters count and Clear all, Date and Branch quick-pick rows, custom range inline, category pills neutral/blue. Reception + collab: search + category + More filters + count, Period quick-pick, inline custom dates, 3-col advanced grid. HR: compact date row. Surgery: labelled row, brand Apply; its invented fallback figures on API failure removed. Sales unchanged (uses shared Topbar).
- **HR sidebar:** sentence-case labels, group "Candidates" (was Recruitment), Reports as a plain bottom link, roleLabel "HR staff".
- **HR dashboard** rebuilt on the reception pattern: title "Recruitment", period quick-pick + inline custom dates, Candidates primary action. Overview panel (candidates / visited QR / applied online with source shares, status composition bar with legend, selection rate beside). Daily intake chart (flat fills, no gradients), Positions as a ranked bar list, Recent candidates with added date, By recruiter table (right-aligned numbers, single-hue rate bar instead of red/amber/green). Error state with retry (failures used to leave stale or empty figures silently). No API change.
- **Sales sidebar:** grouped (Patients / Team / Money), sentence case; `/sales/performance` was unreachable from the nav and is now under Team.
- **Sales dashboard** rebuilt on the reception pattern: Book appointment action; pipeline Appointments > Visited (API `contacted`) > Converted with trends, proportion bar, Not visited / Not converted links; Revenue beside. Agents table sorted by leads (API sorts by conversion rate, which contradicted the old "Top 5 by leads" label). New Upcoming appointments panel from `upcomingAppointments` (returned by the API, never shown). Error state instead of silently zeroing. No API change.

## HR admin — Phase 01 (2026-12-13)
- New login role `hr-admin` added to every role list (User enum, apiGuard, roleRoutes, auth ROLE_PERMISSIONS, login redirect, create/update/register user APIs, UserFormModal, manage-users, AppSidebar names).
- `src/proxy.js`: `/hr-admin` prefix + matcher; prefix check is now segment-aware (`p` or `p + "/"`) so `hr` no longer matches `/hr-admin`. Same fix in `canAccessRoute` (lib/auth.js).
- `/api/hr/{candidates,candidates/[id],dashboard,reports}` and `/api/employees/get-patients` accept `hr-admin` (read).
- Shell: `HRAdminSidebar`, server-guarded `src/app/hr-admin/layout.jsx` (hr-admin + super-admin), placeholder pages; super-admin sidebar links to it.

## HR admin — Phase 02 (2026-12-13)
- `src/constants/hrDocuments.js` (checklist, `documentsComplete`, `documentProgress`, `defaultChecklistFor`; tests in `hrDocuments.test.mjs`, `node --test`) and `src/constants/hrCompany.js` (**placeholders — fill legal name/address/signatory before Phase 06**).
- Models: `Onboarding` (+ `recomputeOnboardingStatus`), `OfferLetter` (+ `offerRefNo`). Employee gains `profile`, `reportingTo`, `onboarding`, `documentsComplete`, `offerLetterIssuedAt` (additive, defaults only).
- `src/lib/hrMail.js` (HR_SMTP_* only, never throws), `hrMailTemplates.js` (selection, reminder, docs-received, offer-letter; table/inline, escaped), `onboardingToken.js` (sha256-hashed tokens), `rateLimit.js` (Upstash fixed window, fails open), `hrOnboarding.js` (checklist, HR/portal serializers — portal never gets URLs — employee doc-flag sync), `hrFolderFor` in `lib/storage`.

## HR admin — Phase 03 (2026-12-13)
- APIs: `GET/POST /api/hr-admin/candidates` (server paging, IST date filter, onboarding filter via `Onboarding.distinct`, per-row latest live onboarding + progress, status counts ignoring the status filter), `PATCH /api/hr-admin/candidates/[id]` (field whitelist in `lib/hrCandidates.js`; selecting never creates onboarding), `POST /api/hr-admin/onboarding` (409 + `onboardingId` if one exists; mail failure never rolls back), `POST /api/hr-admin/onboarding/[id]/resend-link`. Shared `sendOnboardingLink()` in `lib/hrOnboarding.js` (new token every send; selection vs reminder email).
- UI: `components/hrAdmin/CandidatesPage.jsx` (both routes), `CandidateFormModal.jsx` (add + view/edit, one modal instead of a drawer), `StartOnboardingModal.jsx` (opens on → Selected; mail failure keeps the dialog open with Resend / Open profile instead of a toast action, Toast has no actions).
- Row actions are inline buttons (Select / Start onboarding / Open onboarding, Reject, Edit), not a dropdown menu: a menu inside the scrolling table would be clipped.

## HR admin — Phase 04 (2026-12-13)
- Public portal `src/app/onboarding/[token]/` (mobile-first, no sidebar, `robots: noindex`, `referrer: no-referrer`; excluded from dark mode in `lib/theme.js` + `themeBoot.js`). One upload at a time per page (client queue) so saves never race; XHR progress; images compressed, 4 MB cap.
- Public APIs `api/onboarding/[token]` (GET), `/documents` (POST, DELETE), `/personal` (PUT); HR on-behalf `api/hr-admin/onboarding/[id]/documents` (POST, DELETE; super-admin may delete on verified). Shared rules in `lib/hrOnboarding.js`: `loadOnboardingByToken`, `portalRateLimit` (Upstash; fails open when unset), `addOnboardingFile` / `removeOnboardingFile` / `afterDocumentsChanged` (status, employee flag, one-time HR "documents received" mail), `cleanPersonal`, `portalError` (generic messages).
- Upload check = MIME + extension + magic bytes (`lib/fileSniff.js`, tested), so a renamed `.exe` is refused even on the Cloudinary driver.

## HR admin — Phase 05 (2026-12-13)
- APIs under `api/hr-admin/onboarding`: list (`GET`, tabs incl. `active`), `[id]` (`GET`, `PATCH` details/personal/add or drop checklist item; details lock once the employee exists), `documents/[docKey]/verify|reject` (reject can email a new link, logged as `DOC_REJECTED`), `cancel` (reason, kills the link, keeps files; blocked after employee), `create-employee` (strict details, case-insensitive Employee ID clash, duplicate phone/email 409 unless `confirmDuplicate`, transaction with sequential fallback, sets `Interviewer.hiredEmployeeId`).
- Helpers in `lib/hrOnboarding.js`: `cleanDetails`, `findEmployeeIdClash`, `findDuplicatePerson`, `personalToProfile`; `sendOnboardingLink` now returns `link` (Copy link) and takes `mailType`; `afterDocumentsChanged` only emails HR for candidate actions (`notifyHr`).
- UI: `OnboardingListPage`, `OnboardingProfilePage` (step tracker, details form, create-employee card + duplicate flow, interview summary, emails, activity), reusable `OnboardingDocumentsPanel` (verify / reject / upload for candidate / preview with zoom+rotate / add or drop item) for Phase 07. Shared labels + `avgScore` in `components/hrAdmin/onboardingStatus.js`.

## HR admin — Phase 06 (2026-12-13)
- `pdf-lib` moved to dependencies; `next.config.mjs` traces `public/brand/**` for `/api/hr-admin/**` (logo).
- `lib/offerLetterPdf.js`: A4 letterhead (logo or wordmark), terms table, numbered clauses, acceptance box, repeated header/footer + "Page x of y", `winAnsiSafe` (₹ → Rs., non-Latin → ?). Tests in `offerLetterPdf.test.mjs` (page 2 overflow, ₹ + Hindi).
- `lib/offerLetters.js`: eligibility (hr-admin needs complete docs; super-admin override with ≥10-char reason, 403 otherwise), defaults (last letter's terms + current employee), `cleanSnapshot` (identity always from the employee), `issueOfferLetter` (version, refNo, store PDF, supersede previous, email, `Employee.offerLetterIssuedAt`, onboarding → OFFER_ISSUED + logs), `mailLetter` (resend fetches the stored PDF).
- APIs: `employees/[id]/offer-letter` (GET/POST), `/preview`, `/[letterId]/resend`, `employees/[id]/request-documents` (existing staff; "existing" email variant), `offer-letters` (list + KPIs).
- UI: `OfferLetterPanel` (+ issue modal with live debounced PDF preview), `OfferLettersPage`, `RequestDocumentsModal`, shared `DocumentChecklist` (also used by the selection popup). Employee profile page is a stub with the panel until Phase 07.
- **`src/constants/hrCompany.js` still has placeholders** — fill before issuing real letters.

## HR admin — Phase 07 (2026-12-13)
- **Dashboard** `/hr-admin/dashboard` + `GET /api/hr-admin/dashboard?from&to` (cached 60s, namespace `hr-admin`; invalidated by candidate, onboarding, link, document, employee and offer writes). Period control (Today / 7 / 30 days / This month / Custom, remembered in localStorage). KPIs with change vs the previous equal period; "Needs your attention" (review, rejected, expiring links, failed emails, complete-no-letter, selected-not-started) with one-click actions; funnel (cohort = candidates added in the period); pipeline (8 latest); recent activity.
- **Employees** `/hr-admin/employees` + `GET /api/hr-admin/employees`: server pagination, search, branch, designation, active, documents (complete / incomplete / none), offer (issued / not_issued), sort, Excel export of current filters. Reads `?documents=…&offer=…` (and the older `?docs=`) for deep links. No finance or patient columns; `StaffTable` untouched.
- **Employee profile** `/hr-admin/employees/[id]` + `GET/PATCH /api/hr-admin/employees/[id]`: tabs via `?tab=` (overview, documents, offer, interview, activity). PATCH whitelist excludes salary and incentive. Unchanged employee ID, phone and email aren't re-validated, so legacy records stay editable.
- `components/hrAdmin/statusStyles.js` (renamed from onboardingStatus.js) is the one vocabulary: docs pending amber, submitted indigo, employee created grey-blue, offer issued / verified emerald, rejected rose, cancelled gray. Portal rejected state moved from amber to rose. `ProfileCards.jsx` holds the interview, emails and activity cards; `CandidateFormModal` gained `readOnly`.
- `resend-link` accepts `{ send: false }` for "Copy upload link" (mints a new link; the old one stops working).
- `npm run check:hr-admin` (`scripts/hr-admin/smoke-check.mjs`, writes blocked). First run, 2026-12-13: no onboardings yet; **16 duplicate legacy Employee IDs** (mostly the same person twice, e.g. 1281 Fazal Uddin ×2): candidates for `/admin/employees/merge`. All other checks 0.
- Impeccable audit (code-level; the detector can't render pages behind login): fixed the period control (tab roles → aria-pressed), `<p>` inside `<ol>`, and profile tabs (aria-controls, arrow keys). Dark mode is covered by the existing token overrides.
- **End-to-end walkthrough: NOT run.** It needs a logged-in browser, a phone, HR_SMTP_* and writes to the live DB. To do before go-live: steps 1–8 of `hr-admin-prompt-pack/07` section 6.
