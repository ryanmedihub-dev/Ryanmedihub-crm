# HR Admin Panel — Claude Code Prompt Pack (Ryan CRM)

This pack adds a new **`hr-admin`** panel to the Ryan CRM (`Ryanmedihub-crm-main`) with a complete hiring → onboarding → employee → offer letter workflow. The existing `/hr` panel stays exactly as it is.

Hand the prompts to Claude Code **one at a time, in order**. Each prompt is self-contained, lists the exact files to touch and ends with checks plus a commit. Work stays on **`main`**, with no feature branches.

| # | File | What it delivers |
|---|------|------------------|
| 01 | `01-role-and-shell.md` | `hr-admin` role everywhere roles are listed, proxy prefix fix, `/hr-admin` layout and sidebar, empty pages |
| 02 | `02-models-and-libs.md` | `Onboarding` and `OfferLetter` models, Employee additions, document checklist constants, HR mailer (hr@ryanmedihub.com), token, rate-limit and storage helpers |
| 03 | `03-candidates-and-selection.md` | HR-admin candidates page, the **Selected → onboarding popup** (document tick marks plus "Create profile & request documents"), and the selection email |
| 04 | `04-public-document-portal.md` | Public `/onboarding/[token]` page where the candidate uploads documents and personal details, so files land on the profile automatically |
| 05 | `05-onboarding-review-and-employee-create.md` | Onboarding list and profile review, document verify/reject, mandatory email, phone and employee ID, **Create employee** (then shows everywhere in the CRM) |
| 06 | `06-offer-letter.md` | Offer-letter PDF on the Ryan Medihub letterhead, the **Issue offer letter** button (enabled only when documents are complete; super-admin can override), the offer letters list |
| 07 | `07-dashboard-employees-polish.md` | HR-admin dashboard, employees list and profile, final UI/UX pass and QA |

## Workflow being built

```
Interview form (existing QR / online form, or "Add candidate" in hr-admin)
        │
        ▼
Candidate marked "Selected"  ──►  Popup: document checklist (tick marks) + email/phone/designation/branch
        │                          [Create profile & request documents]
        ▼
Onboarding profile created in CRM (basic details from the interview form)
Selection email from hr@ryanmedihub.com  →  secure upload link (14 days)
        │
        ▼
Candidate opens /onboarding/<token> → uploads documents + personal details
Each upload is saved straight onto the onboarding profile (and the employee, once created)
        │
        ▼
HR reviews the profile → verifies or rejects documents → fills mandatory Email, Phone, Employee ID
        [Create employee]  →  real Employee record (every picker, list, report and owner page now sees it)
        │
        ▼
[Issue offer letter]  enabled only when every required document is uploaded
                      (super-admin can issue without documents, with a reason)
        → PDF on the Ryan Medihub letterhead, emailed from hr@ryanmedihub.com and stored on the profile
```

## Decisions already made (don't re-ask)

- Two letters. The **selection email** (congratulations plus document link, no salary) goes out at selection. The **formal offer letter PDF** (designation, salary, joining date, terms) is issued later from the employee profile.
- Letterhead: always **Ryan Medihub**, Mumbai/La Dolce employees included.
- Documents requested: Aadhaar, PAN, passport photo, bank proof (cancelled cheque or passbook), 10th marksheet, 12th marksheet, graduation, experience/relieving letter, last 3 salary slips. HR can untick items per candidate. Experience items are unticked by default for freshers.
- "Documents complete" means every **required** item is in `UPLOADED` or `VERIFIED` state and none is `REJECTED`.
- Only `hr-admin` and `super-admin` can use the panel and its APIs. Only `super-admin` can issue an offer letter without complete documents, and must give a reason, which is logged.
- The existing `/hr` panel's pages and behaviour are not changed. Its API role lists only gain `hr-admin`, so the new panel can read candidates.

## Server setup you must do (env vars on Vercel)

| Variable | Example | Notes |
|---|---|---|
| `HR_SMTP_HOST` | `smtp.hostinger.com` / `smtp.gmail.com` / `smtp.zoho.in` | The SMTP server of the provider that hosts the hr@ryanmedihub.com mailbox |
| `HR_SMTP_PORT` | `465` | 465 = SSL, 587 = STARTTLS |
| `HR_SMTP_USER` | `hr@ryanmedihub.com` | Must be the hr@ mailbox itself, or the sender gets rejected or lands in spam |
| `HR_SMTP_PASS` | app password | For Google Workspace, use an App Password |
| `HR_MAIL_FROM` | `Ryan Medihub HR <hr@ryanmedihub.com>` | Optional, this is the default |
| `HR_NOTIFY_TO` | `hr@ryanmedihub.com` | Optional. Receives the "documents received" alert |
| `APP_BASE_URL` | `https://crm.ryanmedihub.com` | Used to build the upload link and email logo URL. No trailing slash |

Also check that SPF and DKIM for `ryanmedihub.com` include your mail provider, otherwise Gmail will spam-folder these emails.

Before Phase 06, fill in the real company details (legal name, address, signatory) in `src/constants/hrCompany.js`, which Phase 02 creates with placeholders.

**Logo:** `public/logo.png` in the repo is the **La Dolce** logo, and `public/logo-2.png` is a dark-background "Ryan Clinic" logo, so neither suits a white letterhead. Add a Ryan Medihub logo PNG on a white or transparent background at `public/brand/ryan-medihub-logo.png` and set `HR_COMPANY.logoPath = "/brand/ryan-medihub-logo.png"`. Until you do, emails, the portal and the PDF use a clean typeset "Ryan Medihub" wordmark.

## How to run each phase

1. Open Claude Code in the repo root on `main` and paste the whole phase file.
2. Let it finish. It must run `npm run lint` and `npm run build` and fix anything it broke.
3. Click through the acceptance checks listed at the bottom of the phase yourself.
4. Commit is done at the end of each phase (`feat(hr-admin): …`), then go to the next file.

## Known risk to be aware of

Uploaded documents (Aadhaar, PAN, bank proof) are stored on the KVM2 storage service like patient files, so they are **public URLs with unguessable random names**. The pack never shows these URLs outside the hr-admin panel and never returns them from the public portal, but anyone who has a URL can open it. If you want them truly private later, the storage service needs signed or authenticated URLs. That is a separate change, not part of this pack.
