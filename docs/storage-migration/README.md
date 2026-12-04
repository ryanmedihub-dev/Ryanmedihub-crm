# File storage: Cloudinary → KVM2

New uploads go to the storage service on the Hostinger KVM2 (`storage-service/`, deploy steps in `storage-service/DEPLOY.md`). Old files stay on Cloudinary until the Phase 3 migration copies them and rewrites the URLs.

## Env (Vercel)

```
STORAGE_DRIVER=kvm                 # kvm | cloudinary  (instant rollback switch)
STORAGE_UPLOAD_URL=https://files.ryanmedihub.com/v1/files
STORAGE_PUBLIC_BASE_URL=https://files.ryanmedihub.com
STORAGE_API_KEY=...                # same value as the server's .env — Vercel env only, never NEXT_PUBLIC_
```

Keep `CLOUDINARY_CLOUD_NAME` / `CLOUDINARY_API_KEY` / `CLOUDINARY_API_SECRET`: rollback, the `/api/files/pdf` proxy for old PDFs and the migration all need them.

`STORAGE_PUBLIC_BASE_URL` is also read at **build** time for the CSP (`next.config.mjs`), so changing it needs a redeploy.

If `STORAGE_DRIVER` is unset, uploads go to Cloudinary (today's behaviour).

## How it fits together

- `src/app/api/upload/route.js` — auth, role, type and 10 MB checks; then `putFile` / `deleteFile`. Response is unchanged: `{ success, filePath, publicId }`. For KVM files `publicId` is the storage key (`ryan-clinic/<patientId>/<section>/<name>_<random>.<ext>`).
- `src/lib/storage/index.js` — `putFile`, `deleteFile`, `storageKeyFromUrl`, `folderFor`. The KVM driver retries once on network error / 502 / 503 / 504, with a 120 s timeout. `section` / `patientId` are sanitised to `[A-Za-z0-9_-]` for both drivers.
- `src/lib/storage/cloudinary.js` — the old Cloudinary upload/destroy code, unchanged.
- **Deletes are routed by the file, not by `STORAGE_DRIVER`**: a `files.…` URL or an extension-bearing `ryan-clinic/…` key → KVM2; a `res.cloudinary.com` URL or an extension-less public id → Cloudinary. A `.pdf` key the KVM2 doesn't have is retried as a legacy Cloudinary raw id. Only `ryan-clinic/…` can ever be deleted.
- `src/utils/fileUrl.js` — `normalizeFileUrl` sends only Cloudinary raw URLs through `/api/files/pdf`; KVM PDFs open directly (Nginx serves them inline). `fileNameFromUrl` hides the random suffix.

## Rollback

Set `STORAGE_DRIVER=cloudinary` in Vercel and redeploy. New uploads go back to Cloudinary; files already on the KVM2 keep working (their URLs are absolute) and can still be deleted while the KVM env vars stay set.

## Tests

```
node --test src/lib/storage/storage.test.mjs
node src/lib/entryAudit.test.mjs
cd storage-service && npm test
```

Manual check on a Vercel preview with `STORAGE_DRIVER=kvm`: upload an image and a PDF from a patient edit page and from a receipt upload → URL is on `files.…`, image preview and PDF iframe both render, delete removes the file from the server; an old Cloudinary image and PDF on the same patient still open.
