# Phase 2 — CRM writes new files to the KVM2

Read `00_README.md` and the Phase 1 service (`storage-service/src/server.js`) first.

## 1. Env

Add to `.env.example` (and document in `docs/storage-migration/README.md`):

```
STORAGE_DRIVER=kvm                 # kvm | cloudinary  (instant rollback switch)
STORAGE_UPLOAD_URL=https://files.ryanmedihub.com/v1/files
STORAGE_PUBLIC_BASE_URL=https://files.ryanmedihub.com
STORAGE_API_KEY=...                # same value as the server's .env — Vercel env only, never NEXT_PUBLIC_
```

Keep the `CLOUDINARY_*` vars — needed for rollback, the PDF proxy for old URLs, and the migration.

## 2. Storage adapter — `src/lib/storage/index.js` (server only)

```js
export async function putFile({ buffer, filename, mimeType, folder })   // → { url, key }
export async function deleteFile({ url, key })                            // → { deleted, notFound }
export function storageKeyFromUrl(url)                                    // KVM url → key, else null
```

- `kvm` driver: `fetch(STORAGE_UPLOAD_URL, { method: "POST", headers: { Authorization: "Bearer …" }, body: FormData })` with a 120 s `AbortSignal.timeout`. Retry once on network error / 502 / 503 / 504 (not on 4xx). Map service errors to the messages the route returns today ("File type not allowed…", "Upload timeout…", "Storage service temporarily unavailable. Please try again.").
- `cloudinary` driver: move today's Cloudinary upload/destroy code from `api/upload/route.js` into `src/lib/storage/cloudinary.js` **unchanged** (same options, same PDF `public_id` rule and its comment).
- `deleteFile` decides by URL, not by the current driver: a `res.cloudinary.com` URL is destroyed in Cloudinary, a `STORAGE_PUBLIC_BASE_URL` URL is deleted on the KVM2. This matters during the migration window, when both kinds exist.
- Keep both drivers' folder rule identical: `ryan-clinic/${patientId}/${section}` or `ryan-clinic/receipts/${section}`. Sanitise `section` and `patientId` to `[A-Za-z0-9_-]` before building the folder (today they go in raw).

## 3. `src/app/api/upload/route.js`

Keep auth, roles, allowlists, the 10 MB check and the response shape. Replace the Cloudinary block with `putFile(...)`. Response stays `{ success: true, filePath: url, publicId: key }` — the receipts arrays store `publicId`, and for KVM files it is now the storage key (callers only use it as an id and to delete, so nothing else changes).

DELETE: accept `{ publicId }` or `{ filePath }` as today. A key that starts with `ryan-clinic/` and has no Cloudinary URL → KVM delete; keep the existing `ryan-clinic/` guard for both drivers.

Remove `export const maxDuration = 300` only if Vercel's plan doesn't need it — otherwise leave it.

## 4. Helpers (`src/utils/fileUrl.js`, `cloudinaryHelper.js`, `entryAudit.js`)

- `isPdfUrl(url)`: true for `.pdf` (any host, query string ignored) **or** a Cloudinary `/raw/upload/` URL.
- `normalizeFileUrl(url)`: only Cloudinary raw URLs go through `/api/files/pdf`; KVM URLs are returned as-is (Nginx serves PDFs inline).
- `fileNameFromUrl(url)`: for KVM URLs strip the `_<random>` suffix for display (`aadhar_x9Kq….pdf` → `aadhar.pdf`). Keep the legacy Cloudinary behaviour.
- `cloudinaryHelper.js`: find its callers; make `extractPublicId` / `getResourceType` return sensible values for KVM URLs (key / `"raw"`/`"image"` by extension) or switch callers to `storageKeyFromUrl`. Don't leave Cloudinary-only assumptions on any code path that now receives KVM URLs.
- `entryAudit.js` `fileKind`: works for KVM URLs; add test cases to `entryAudit.test.mjs` (`https://files.ryanmedihub.com/ryan-clinic/p1/aadhar/a_x.pdf` → `pdf`, `.JPG` → `image`).
- Grep the whole `src/` for `cloudinary` / `res.cloudinary` / `/raw/upload/` / `/image/upload/` string checks (thumbnails, previews, download buttons, image viewers, Excel exports that print file links) and make each one host-agnostic.

## 5. `next.config.mjs` CSP

Add `STORAGE_PUBLIC_BASE_URL`'s origin to `img-src`, `frame-src` and `connect-src` (fetch-based downloads). Keep `res.cloudinary.com` until the migration finishes (Phase 3 removes it). Read the origin from the env at build time with a fallback to `https://files.ryanmedihub.com`; update the CSP comments.

## 6. Landing page copy

`src/app/page.js` feature card says "Cloudinary-powered storage…" → "Secure storage for patient photos, consent forms, surgery forms, and consult forms — all linked to patient records."

## Done when

- `npm run build` passes; `node --test src/lib/entryAudit.test.mjs` and any new tests pass.
- Unit tests for `src/lib/storage` with `fetch` mocked: success, 415 mapping, retry on 503 then success, no retry on 400, delete routing by URL host.
- Manual (against the deployed service, `STORAGE_DRIVER=kvm` in a Vercel preview): upload an image and a PDF from a patient edit page and from `ReceiptUpload`; the URL is on `files.…`; the image preview and the PDF iframe preview both render; delete removes the file on the server; an old Cloudinary image and an old Cloudinary PDF on the same patient still open.
- Setting `STORAGE_DRIVER=cloudinary` and redeploying restores today's behaviour exactly.
