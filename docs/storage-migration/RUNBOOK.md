# Storage migration runbook (Cloudinary → KVM2)

Run from the repo root on a machine with a `.env` that has `MONGODB_URI`, `CLOUDINARY_*`, and the four `STORAGE_*` values (see `README.md`). Scripts write to `scripts/storage/out/` (git-ignored — it holds patient file URLs; don't share it).

Last dry run: `dry-run-2026-12-04.txt` — **20,545 files, 4.93 GiB**, 48 dead links already 404 on Cloudinary, 1,979 Cloudinary orphans (reported, never touched).

## Prerequisites

- [ ] Storage service deployed and smoke-tested (`storage-service/DEPLOY.md`), backups running.
- [ ] Phase 2 live: Vercel has `STORAGE_DRIVER=kvm` + `STORAGE_*`; a new upload lands on `files.ryanmedihub.com`.
- [ ] KVM2 has **≥ 7.5 GiB free** (4.93 GiB × 1.5).

## 0. Backup

```bash
mongodump --uri="$MONGODB_URI" --out=backup-before-storage-migration-$(date +%F)
```

Keep it until day 30.

## 1. Inventory (read-only)

```bash
node --env-file=.env scripts/storage/inventory.mjs --list-cloudinary
```

- Must end with `DISK CHECK: … OK`.
- `unparseable URLs: 0`, `unpatchable fields: 0` (else handle those by hand first).
- **Keep this file's name** (`out/inventory-<ts>.json`) — it is the baseline for the revert check.

## 2. Copy (repeat until 0 failures)

```bash
node --env-file=.env scripts/storage/copy-files.mjs                         # dry run: planned keys
node --env-file=.env scripts/storage/copy-files.mjs --apply --limit 20      # small first batch
#   → open 2–3 of the new URLs from out/mapping.json in the browser (image + PDF)
node --env-file=.env scripts/storage/copy-files.mjs --apply                 # everything (resumable; Ctrl-C safe)
node --env-file=.env scripts/storage/copy-files.mjs --apply --retry-failed  # until FAILED: 0
```

- Each file is downloaded, uploaded in migration mode (bytes as-is), then verified with `HEAD` (size + sha256). Up to 3 attempts.
- `missing at source` = 404 on Cloudinary already (expected: ~48). Not a failure; those references stay as they are.
- `FAILED` must be **0** before step 3. Anything stuck: note it in `QUESTIONS.md` and handle by hand.
- New uploads made while this runs already go to the KVM2, so the inventory doesn't grow. If you run step 3 days later, re-run steps 1–2 first (only the new files are copied).

## 3. Rewrite URLs

```bash
node --env-file=.env scripts/storage/rewrite-urls.mjs          # dry run — review it
```

Check: per-collection counts ≈ the inventory (patients ~20.5k fields, transactions 17, payables 1); the 10 samples swap `res.cloudinary.com/…` for `files.ryanmedihub.com/ryan-clinic/…` with the same path; `URL not copied/verified yet: 0`.

```bash
node --env-file=.env scripts/storage/rewrite-urls.mjs --apply --backup-confirmed
```

- Writes `out/rewrite-<ts>.json` (before-image of every changed field) — **keep it**.
- Ends with `Re-scan: 0 unexpected fields … (+ N known dead links)`. Anything non-zero is listed by name.
- Flushes the Redis namespaces `patients`, `patients-filters`, `finance`, `owner`, `admin-logs`, `reports` if `UPSTASH_REDIS_REST_*` is in the `.env`. If not: set `CACHE_VERSION=v2` (any new value) in Vercel and redeploy.

## 4. Verify

```bash
node --env-file=.env scripts/storage/inventory.mjs     # should show only the known dead links
```

In the browser (as admin), open **10 random patients**: photos load, consent/surgery/consult PDFs preview inline, download works. Open 3 transactions/payables with receipts. Image and PDF both from `files.ryanmedihub.com`. Delete + re-upload one document on a test patient.

## If something is wrong

**Revert the URLs** (files stay on the KVM2, harmless):

```bash
node --env-file=.env scripts/storage/revert-urls.mjs scripts/storage/out/rewrite-<ts>.json            # dry run
node --env-file=.env scripts/storage/revert-urls.mjs scripts/storage/out/rewrite-<ts>.json --apply
node --env-file=.env scripts/storage/inventory.mjs --compare scripts/storage/out/inventory-<baseline>.json   # → IDENTICAL
```

Then flush Redis again (step 3's last bullet).

**Send new uploads back to Cloudinary:** Vercel → `STORAGE_DRIVER=cloudinary` → redeploy. Cloudinary is still live (read + write) until day 30.

Last resort: `mongorestore` from step 0 (loses anything written since — avoid).

## Rehearsal (do this once before production)

1. `mongorestore` the step-0 dump into a scratch database; point `MONGODB_URI` in a separate env file (e.g. `.env.rehearsal`) at it.
2. Same storage service. Copying is idempotent and keys are the same, so the real run later finds the files and reports `already existed`. Or use a second `STORAGE_ROOT` on another port.
3. Run steps 1–4 with `--env-file=.env.rehearsal`. Expect `Re-scan: 0 unexpected`.
4. Revert, then `inventory.mjs --compare <first inventory>` → **IDENTICAL**.
5. Drop the scratch database. Delete `scripts/storage/out/copy-state.json` and `mapping.json` only if the rehearsal used a different storage root/URL.

## 5. Day 7 — cleanup PR (if no issues)

- `next.config.mjs`: remove `https://res.cloudinary.com` from `img-src` and `frame-src` — **only if** step 4's inventory shows nothing but known dead links (those will then show as broken images, as they already are).
- `/api/files/pdf`: leave it while any Cloudinary raw URL remains in the DB; otherwise return 410.
- Keep `src/lib/storage/cloudinary.js` and the `CLOUDINARY_*` env until the account is closed.

## 6. Day 30 — close Cloudinary

No script deletes anything from Cloudinary. Sachin downgrades/closes the account by hand. Then a final PR removes the Cloudinary driver, `/api/files/pdf`, `next-cloudinary`/`cloudinary` deps and the `CLOUDINARY_*` env.
