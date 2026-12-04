# Storage migration — open points & decisions taken

Decisions made where the prompt pack didn't cover the case (safest option picked):

1. **48 dead links** (43 images, 5 PDFs) are referenced in `patients` but return 404 on Cloudinary today. They can't be copied. `copy-files.mjs` marks them `missing at source` (not a failure); `rewrite-urls.mjs` leaves them unchanged and reports them separately, so the "zero remaining" check excludes them by name. Someone may want to tell the affected patients' teams or clear those entries by hand.
2. **1,979 Cloudinary orphans** (in Cloudinary, not referenced in the DB) are reported only, never copied — as the pack says. They disappear when the account closes. If any of them matter, copy them before day 30.
3. **409 in migration mode** (a *different* file already at the target key) is a hard failure, never an overwrite.
4. **Rewrite re-scans the DB** instead of trusting `inventory.json` paths, so array positions that shifted since the inventory are still found; every update is still filtered on the current old value.
5. **Rehearsal on a restored DB copy is not done yet**: it needs the deployed storage service and a scratch database. Steps are in `RUNBOOK.md` → Rehearsal.
6. **Root `.env.example`** is untracked and holds real credentials, so the new `STORAGE_*` vars were documented in `README.md` instead of added there.
