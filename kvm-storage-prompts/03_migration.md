# Phase 3 — Move every existing Cloudinary file to the KVM2

Read `00_README.md`. Phase 1 must be deployed and Phase 2 live (new uploads already go to the KVM2) before running this.

Three separate scripts under `scripts/storage/`, each **dry-run by default**. Run with the repo's usual env loading. Outputs go to `scripts/storage/out/` (git-ignored).

## Step 0 — backup

The DB-rewrite script refuses `--apply` without `--backup-confirmed` and prints:
```
mongodump --uri="$MONGODB_URI" --out=backup-before-storage-migration-$(date +%F)
```

## Step 1 — `inventory.mjs` (read-only)

1. Scan **every collection** in the database (not just the known models — audit logs, deleted-data, upload batches, Sanya/AI logs may hold copies) and walk every document recursively. Collect every string containing `res.cloudinary.com/<CLOUDINARY_CLOUD_NAME>/`. Record `{ collection, _id, path (e.g. "documents.images.2", "receipts.0.url"), url }`. Also note sibling `publicId` fields next to a matched `url`.
2. De-duplicate to the set of unique assets. Parse each with `parseCloudinaryUrl` → `{ resourceType, publicId }`.
3. Optionally (`--list-cloudinary`) list all assets under the `ryan-clinic/` prefix via the Cloudinary Admin API (paginate with `next_cursor`, both `image` and `raw`) and report **orphans** (in Cloudinary, not referenced in the DB) — report only, never migrate or delete them.
4. Output `inventory.json` + a summary: assets count by type, total bytes (from Admin API `bytes` when listed), references per collection, URLs that don't parse.
5. Check the KVM2 has room: call `/health` and fail if `freeBytes < totalBytes × 1.5`.

## Step 2 — `copy-files.mjs` (copies, never touches the DB)

For each unique asset (concurrency 4, resumable — progress saved to `copy-state.json` after each file, re-run skips done ones):

1. **Download from Cloudinary.**
   - Images: the delivery URL **without transformations** (`https://res.cloudinary.com/<cloud>/image/upload/<publicId>.<format>`) — get `format` from the Admin API resource or from the stored URL.
   - Raw (PDFs): this account blocks PDF delivery (401). Try the plain delivery URL first (old extension-less public IDs work, like `/api/files/pdf` does); on 401/404 fall back to `cloudinary.utils.private_download_url(publicId, "", { resource_type: "raw" })` or the Admin API download. Record which method worked.
2. **Target key** = the Cloudinary `publicId` path, keeping the `ryan-clinic/...` folders, with the real extension added if missing (detect from magic bytes: PDF → `.pdf`, etc.). Don't add a random suffix — old URLs were already random enough via Cloudinary IDs, and keeping the path makes the mapping easy to audit. Ensure uniqueness (two assets mapping to the same key → append `_2`).
3. **Upload** to the storage service in migration mode (`key` field, bytes copied as-is — no re-compression).
4. **Verify**: `HEAD /v1/files/<key>` → size and sha256 must equal the downloaded bytes. Mismatch → mark failed, retry up to 3 times.
5. Write `mapping.json`: `{ oldUrl → { newUrl, key, bytes, sha256, method } }` for **every distinct old URL string** (the same asset can appear with different transformation/version segments — map each string).

Summary at the end: copied / already existed / failed (with reasons). Failures must be zero before Step 3; list them for manual handling otherwise.

## Step 3 — `rewrite-urls.mjs` (the only DB writer)

Dry run prints, per collection, how many documents and fields would change, plus 10 sample before/after pairs. `--apply --backup-confirmed`:

1. For each reference from the inventory whose URL is in `mapping.json` and verified: `updateOne({ _id, [path]: oldUrl }, { $set: { [path]: newUrl } })` — the filter on the old value makes it safe and idempotent. If a sibling `publicId` exists and equals the old Cloudinary public ID, set it to the new key. Use `collection.updateOne` (raw driver) so Mongoose hooks — like the Patient status pre-save hook — and `updatedAt` don't fire.
2. Before-image of every changed field → `rewrite-<timestamp>.json`. `revert-urls.mjs <file>` puts them back (again filtered on the new value).
3. Afterwards, re-run the inventory scan: **zero** `res.cloudinary.com/<cloud>` strings may remain (except ones listed as failed/unparseable, reported by name).
4. Bust Redis: bump `CACHE_VERSION` or flush the `patients`, `finance`, `owner` namespaces (cached responses contain old URLs).

## Step 4 — cleanup PR (after 7 days with no issues)

- Remove `res.cloudinary.com` from the CSP.
- `/api/files/pdf`: keep the route but return 410 for Cloudinary URLs only if the inventory confirms zero remain; otherwise leave it.
- Keep the Cloudinary driver code for rollback until the Cloudinary account is actually closed; delete it in a later PR.
- Don't delete anything from Cloudinary in any script. After 30 days Sachin closes/downgrades the Cloudinary account manually.

## `docs/storage-migration/RUNBOOK.md`

Ordered checklist with exact commands: backup → inventory → copy (repeat until 0 failures) → rewrite dry run → review → apply → verify (re-inventory = 0, open 10 random patients' documents and receipts in the browser: images and PDFs) → wait 7 days → cleanup PR → day 30 close Cloudinary. Include the revert command and the `STORAGE_DRIVER=cloudinary` rollback.

## Done when

- Dry runs of all three scripts complete against production read-only and their outputs are attached to the runbook.
- A full rehearsal on a restored copy of the DB (pointed at the real storage service, or a second staging folder on it) ends with re-inventory = 0 and `revert-urls.mjs` restoring the original state exactly (re-inventory equals the first inventory).
