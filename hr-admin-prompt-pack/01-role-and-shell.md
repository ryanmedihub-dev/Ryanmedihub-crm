# Phase 01 — `hr-admin` role, route protection and panel shell

You are working in the Ryan CRM repo (Next.js 16 App Router, **JavaScript only — no TypeScript**, Tailwind v4, Mongoose 9, NextAuth v4). Work directly on `main`.

## House rules (apply to every phase)
- Read `PRODUCT.md` and the "Design decisions" section of `REDESIGN_PROGRESS.md` before writing UI. Light-blue identity: `indigo-*` is the brand blue, grey-blue neutrals, emerald/amber/rose only for meaning. No gradients, glass/blur, emoji icons, hover lifts or fake data.
- Build UI from the shared primitives in `src/components/ui/index.jsx` (`Page`, `PageHeader`, `Panel`, `Button`, `Field`, `Input`, `Textarea`, `Badge`, `Modal`, `ConfirmDialog`, `Pagination`, `table`, `EmptyState`, `ErrorState`, `Skeleton`, `Spinner`, `FormSection`, `FormActions`), `src/components/ui/SmartSelect.jsx` / `Combobox.jsx`, `src/components/Toast.js` and `lucide-react` icons.
- **Do not change the existing `/hr` panel** (`src/app/hr/**`, `src/components/Sidebars/HRSidebar.js`) in look or behaviour.
- Every API route checks the session and role itself (proxy is not enough). Use `requireSession([...])` from `src/lib/apiGuard.js` and `withDB` from `src/lib/withDB.js`, like `src/app/api/employees/create/route.js`.
- At the end: `npm run lint` (0 errors) and `npm run build` must pass. Then append a short "HR admin — Phase NN" section to the end of `REDESIGN_PROGRESS.md` and commit on `main`.

## Goal of this phase
Add a new user role **`hr-admin`** with its own panel at **`/hr-admin`**. Only the shell and empty pages are built in this phase. The features come in later phases.

## 1. Register the role everywhere roles are enumerated
Add `"hr-admin"` to each of these:

| File | Change |
|---|---|
| `src/models/User.js` | `role` enum |
| `src/lib/apiGuard.js` | `ALL_ROLES` |
| `src/lib/roleRoutes.js` | `"hr-admin": "/hr-admin/dashboard"` |
| `src/app/login/page.js` | the post-login redirect map (~line 49) → `'hr-admin': '/hr-admin/dashboard'` |
| `src/lib/auth.js` | `ROLE_PERMISSIONS["hr-admin"] = { routes: ['/hr-admin'], permissions: ['hr','onboarding','employees','offer-letters'], canAccessAllBranches: true }`. Also add `/hr-admin` to the super-admin routes list. |
| `src/app/api/admin/users/create-user/route.js` | `validRoles` |
| `src/app/api/admin/users/update-user/route.js` | `validRoles` |
| `src/app/api/auth/register/route.js` | `ALLOWED_ROLES` |
| `src/components/UserFormModal.jsx` | `ROLES` |
| `src/app/super-admin/manage-users/page.jsx` | `ALL_ROLES` + the role colour map (same neutral style as `hr`) |
| `src/components/Sidebars/AppSidebar.jsx` | `ROLE_NAMES["hr-admin"] = "HR admin"` |

Then run `grep -rn '"hr"' src --include=*.js --include=*.jsx` and `grep -rn "'hr'" src ...` and check every other place that lists *login* roles (not employee designations such as `"Hr"` in `src/constants/employeeRoles.js`). Add `hr-admin` wherever a full role list is validated.

Entity (books) handling: `hr-admin` is **not** a multi-entity role. Leave `isMultiEntityRole` in `src/lib/entities.js` unchanged. A hr-admin user on branch `All` derives entity `RYAN`, which is fine because HR is not finance.

## 2. Route protection — `src/proxy.js`
- Add `"hr-admin": ["/hr-admin"]` to `ROLE_ALLOWED_PREFIXES` and add `"/hr-admin"` to the super-admin list.
- Add `"/hr-admin/:path*"` to `config.matcher`.
- **Fix the prefix check (security bug).** `pathname.startsWith("/hr")` currently also matches `/hr-admin`, so a plain `hr` user would get into the new panel. Make the check segment-aware:
  ```js
  const canAccess = allowed.some((p) => pathname === p || pathname.startsWith(p + "/"));
  ```
  Confirm that `/stocks` vs `/stock…` and the other existing prefixes still behave the same.

## 3. API role lists the new panel needs to read existing HR data
Add `"hr-admin"` (without removing anything) to:
- `src/app/api/hr/candidates/route.js` → `ALLOWED_HR_ROLES`
- `src/app/api/hr/candidates/[id]/route.js` → `ALLOWED_ROLES`
- `src/app/api/hr/dashboard/route.js` and `src/app/api/hr/reports/route.js` → `ALLOWED_ROLES`
- `src/app/api/employees/get-patients/route.js` → `ALLOWED_ROLES` (read-only use)

Do **not** add hr-admin to employee create/update/delete or to finance routes. The new panel gets its own routes under `/api/hr-admin/**` in later phases.

## 4. Panel shell
- `src/components/Sidebars/HRAdminSidebar.js`: a config file exactly like `HRSidebar.js`, rendering `AppSidebar` with `panel="HR Admin"`, `homeHref="/hr-admin/dashboard"`, `roleLabel="HR admin"` and these sections:
  - (top) Dashboard → `/hr-admin/dashboard` (`LayoutDashboard`, `exact: true`)
  - **Hiring**: Candidates → `/hr-admin/candidates` (`ClipboardList`), Selected → `/hr-admin/candidates/selected` (`UserCheck`)
  - **Onboarding**: Onboarding → `/hr-admin/onboarding` (`FileCheck2`)
  - **Team**: Employees → `/hr-admin/employees` (`UsersRound`), Offer letters → `/hr-admin/offer-letters` (`FileSignature`)
  - If an icon name doesn't exist in the installed `lucide-react`, use the closest one that does.
- `src/app/hr-admin/layout.jsx` (server component): `getServerSession(authOptions)`. If no session, `redirect("/login")`. If the role is not in `["hr-admin", "super-admin"]`, `redirect(roleHome(role))`. Render the same wrapper as `src/app/admin/layout.jsx`: `<div className="flex min-h-screen bg-gray-50"><HRAdminSidebar /><div className="flex-1 min-w-0">{children}</div></div>`.
- `src/app/hr-admin/page.jsx` redirects to `/hr-admin/dashboard`.
- Placeholder pages that each render `Page` + `PageHeader` (title and one-line description) + an `EmptyState` saying the section is being set up: `dashboard`, `candidates`, `candidates/selected`, `onboarding`, `onboarding/[id]`, `employees`, `employees/[id]`, `offer-letters`.
- `src/components/Sidebars/SuperAdminSidebar.js`: add an "HR admin" link → `/hr-admin/dashboard` in a sensible group.

## Acceptance checks
- A super-admin creates a user with role **hr-admin** from Manage users. That user logs in and lands on `/hr-admin/dashboard` with the new sidebar.
- The hr-admin user opening `/hr/dashboard` or `/admin/dashboard` is redirected back to `/hr-admin/dashboard`.
- A plain **hr** user opening `/hr-admin/dashboard` is redirected to `/hr/dashboard` (proves the prefix fix). The existing `/hr` panel looks and works exactly as before.
- Super-admin can open `/hr-admin/*`.
- `npm run lint` and `npm run build` pass. Commit: `feat(hr-admin): role, route protection and panel shell`.
