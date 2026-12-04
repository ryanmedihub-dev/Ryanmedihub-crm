# Move file storage from Cloudinary to the Hostinger KVM2 server

Prompt pack for Claude Code. Run the 3 phases in order, one per session.

## Decisions already made (do not re-ask)

1. **The CRM stays on Vercel.** Vercel functions have no persistent disk, so the KVM2 runs a small **storage service** (Node + Nginx). The CRM's existing `/api/upload` route forwards files to it server-to-server with a secret key. Browsers never talk to the storage service's upload endpoint directly.
2. **Files are public URLs**, served by Nginx straight from disk, like Cloudinary images are today: `https://files.ryanmedihub.com/ryan-clinic/<patientId>/<section>/<name>_<random>.<ext>`. Because anyone with a URL can open it, every stored file name ends in an **unguessable random suffix** (at least 16 random bytes, base64url). No directory listing, `X-Robots-Tag: noindex`.
   (`files.ryanmedihub.com` is the working name — use whatever subdomain is set in `STORAGE_PUBLIC_BASE_URL`.)
3. **All existing Cloudinary files move to the KVM2** and every URL in MongoDB is rewritten. Cloudinary stays switched on (read-only) for 30 days after the cut-over as a fallback, then it can be closed.
4. **Same rules as today:** same roles may upload/delete, same allowlist (JPEG, PNG, WebP, GIF, PDF), same 10 MB limit, same folder layout (`ryan-clinic/<patientId>/<section>/` and `ryan-clinic/receipts/<section>/`), images capped at 2000px and quality-optimised server-side without changing format (the extension must match the bytes — see the comment in `src/app/api/upload/route.js`).
5. **PDFs no longer need the proxy.** Nginx serves `.pdf` as `application/pdf` inline, so `/api/files/pdf` is only kept for old Cloudinary URLs until the migration is done.

## What exists today (read these first)

- `src/app/api/upload/route.js` — the only upload + delete path (POST multipart: `file`, `section`, `patientId`; DELETE: `{ publicId }` or `{ filePath }`). Returns `{ success, filePath, publicId }`.
- `src/app/api/files/pdf/route.js` — streams Cloudinary raw PDFs (Cloudinary blocks PDF delivery on this account).
- `src/utils/fileUrl.js` (`isPdfUrl`, `normalizeFileUrl`, `parseCloudinaryUrl`, `fileNameFromUrl`), `src/utils/cloudinaryHelper.js`, `src/utils/compressImage.js`, `src/lib/entryAudit.js` (`fileKind`) + its test.
- Callers: `components/ReceiptUpload.jsx` and the add/edit patient pages for admin, reception, collab and surgery (8 files `grep -rl "/api/upload" src`).
- Where URLs are stored: `Patient.documents.{images,consentForm,suregeryForm,consultForm}` (string arrays) and `receipts[]` (`url`, `publicId`, `fileName`, `fileType`) on Transactions, Payable, Receivable, Advance, Borrowing, AccountTransfer, SuspenseEntry. Audit/log collections may hold copies too — the migration scans everything.
- `next.config.mjs` CSP allows `res.cloudinary.com` in `img-src` and `frame-src`.

## Phases

| File | What |
|---|---|
| `01_storage_service.md` | Build the storage service (in `storage-service/` in this repo) + `DEPLOY.md` for the KVM2 (Nginx, pm2, HTTPS, firewall, backups) |
| `02_crm_switch.md` | CRM uses the storage service for new uploads/deletes; helpers, CSP, tests. Switchable back to Cloudinary with one env var |
| `03_migration.md` | Copy every Cloudinary file to the KVM2, verify, rewrite the URLs in MongoDB, with dry run + revert |

## Rules for Claude Code

- JavaScript only, ESM (the repo is `"type": "module"`). Keep the `/api/upload` request/response contract exactly, so none of the 8 callers change.
- Never log the storage secret or full file contents.
- No UI redesign.
- `npm run build` must pass after Phase 2. Commit per phase.
- If something contradicts this pack, write it to `docs/storage-migration/QUESTIONS.md` and pick the safest option.
