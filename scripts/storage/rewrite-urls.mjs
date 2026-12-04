// Step 3 — rewrite Cloudinary URLs in MongoDB to their KVM2 copies. The ONLY DB writer.
//
//   node --env-file=.env scripts/storage/rewrite-urls.mjs                               # DRY RUN
//   node --env-file=.env scripts/storage/rewrite-urls.mjs --apply --backup-confirmed    # write
//   Undo: node --env-file=.env scripts/storage/revert-urls.mjs scripts/storage/out/rewrite-<ts>.json
//
// Re-scans the DB itself (same walk as inventory.mjs) so references added or
// moved since the inventory are handled. Only URLs in out/mapping.json (i.e.
// copied AND verified) are rewritten. Each update is filtered on the field's
// current old value → safe and idempotent. Raw driver: no Mongoose hooks, no
// updatedAt bump.
import { flag, connect, scanDb, readJson, writeJson, stamp, EJSON, CLOUD, requireEnv, parseCloudinaryUrl, assetId } from "./_common.mjs";

const APPLY = flag("--apply");
if (APPLY && !flag("--backup-confirmed")) {
  console.error(
    "Refusing to --apply without --backup-confirmed. Take a backup first:\n\n" +
      '  mongodump --uri="$MONGODB_URI" --out=backup-before-storage-migration-$(date +%F)\n\n' +
      "then re-run with --apply --backup-confirmed.",
  );
  process.exit(2);
}
requireEnv("CLOUDINARY_CLOUD_NAME");
const out = (s = "") => console.log(s);
const tryRead = (f, def) => {
  try {
    return readJson(f);
  } catch {
    if (APPLY) throw new Error(`out/${f} missing — run copy-files.mjs --apply first`);
    console.log(`(out/${f} not found — dry run treats every URL as not copied yet)`);
    return def;
  }
};
const mapping = tryRead("mapping.json", {});
// Dead links (404 on Cloudinary) that copy-files.mjs could not copy: expected to remain.
const goneIds = new Set(
  Object.entries(tryRead("copy-state.json", { assets: {} }).assets).filter(([, s]) => s.status === "missing").map(([id]) => id),
);
const isGone = (url) => {
  const p = parseCloudinaryUrl(url);
  return !!p && goneIds.has(assetId(p));
};
out(`# Rewrite Cloudinary URLs — ${APPLY ? "APPLY" : "DRY RUN (nothing is written)"} — ${new Date().toISOString()}`);
out(`mapping: ${Object.keys(mapping).length} URL strings\n`);

const { client, db } = await connect();
out(`db: ${db.databaseName}`);

// ── Plan from a fresh scan ─────────────────────────────────────────────────
const plan = [];
const unmapped = [];
await scanDb(db, (ref) => {
  const missing = ref.urls.filter((u) => !mapping[u]);
  if (missing.length) return unmapped.push({ ...ref, missing });
  let newValue = ref.value;
  // Longest first so a URL that prefixes another can't clobber it.
  for (const u of [...ref.urls].sort((a, b) => b.length - a.length)) newValue = newValue.split(u).join(mapping[u].newUrl);
  const m = ref.urls.length === 1 ? mapping[ref.urls[0]] : null;
  const pid = ref.publicIdPath && m && ref.publicId === m.oldPublicId ? { path: ref.publicIdPath, old: ref.publicId, new: m.key } : null;
  plan.push({ collection: ref.collection, id: ref.id, path: ref.path, oldValue: ref.value, newValue, publicId: pid });
});

const perCol = {};
for (const p of plan) {
  const c = (perCol[p.collection] ||= { fields: 0, docs: new Set(), publicIds: 0 });
  c.fields++;
  c.docs.add(EJSON.stringify(p.id));
  if (p.publicId) c.publicIds++;
}
out(`\n## Would change`);
for (const [name, c] of Object.entries(perCol)) out(`  ${name}: ${c.fields} fields in ${c.docs.size} docs (+ ${c.publicIds} publicIds)`);
out(`  total: ${plan.length} fields`);
out(`\n## Samples`);
for (const p of plan.slice(0, 10)) out(`  ${p.collection} ${EJSON.stringify(p.id)} ${p.path}\n    - ${p.oldValue.slice(0, 160)}\n    + ${p.newValue.slice(0, 160)}`);
const deadOnly = unmapped.filter((r) => r.missing.every(isGone));
const notCopied = unmapped.filter((r) => !r.missing.every(isGone));
out(`\n## Not rewritten — dead links (404 at Cloudinary, stay as they are): ${deadOnly.length}`);
out(`## Not rewritten — URL not copied/verified yet: ${notCopied.length}`);
for (const r of notCopied.slice(0, 20)) out(`  ${r.collection} ${EJSON.stringify(r.id)} ${r.path} — ${r.missing[0]}`);
if (APPLY && notCopied.length) {
  console.error(`\nRefusing to --apply: ${notCopied.length} referenced URLs are not copied yet. Finish copy-files.mjs first.`);
  process.exit(1);
}

if (!APPLY) {
  await client.close();
  process.exit(0);
}

// ── Apply ──────────────────────────────────────────────────────────────────
const file = `rewrite-${stamp()}.json`;
const log = { takenAt: new Date().toISOString(), db: db.databaseName, changes: [] };
let changed = 0;
let skipped = 0;
for (const [n, p] of plan.entries()) {
  const _id = EJSON.deserialize(p.id);
  const col = db.collection(p.collection);
  const r = await col.updateOne({ _id, [p.path]: p.oldValue }, { $set: { [p.path]: p.newValue } });
  const entry = { collection: p.collection, id: p.id, path: p.path, oldValue: p.oldValue, newValue: p.newValue, modified: r.modifiedCount };
  if (r.modifiedCount) changed++;
  else skipped++;
  if (p.publicId) {
    const r2 = await col.updateOne({ _id, [p.publicId.path]: p.publicId.old }, { $set: { [p.publicId.path]: p.publicId.new } });
    entry.publicId = { ...p.publicId, modified: r2.modifiedCount };
  }
  log.changes.push(entry);
  if (n % 500 === 0) writeJson(file, log);
}
const logPath = writeJson(file, log);
out(`\n## Applied: ${changed} fields changed, ${skipped} skipped (value changed since scan)`);
out(`before-images: ${logPath}`);

// ── Verify: nothing left (except reported failures) ───────────────────────
let remaining = 0;
let dead = 0;
const left = [];
await scanDb(db, (ref) => {
  if (ref.urls.every(isGone)) return dead++;
  remaining++;
  if (left.length < 50) left.push(ref);
});
await client.close();
out(`\n## Re-scan: ${remaining} unexpected fields still hold res.cloudinary.com/${CLOUD()} URLs (+ ${dead} known dead links)`);
for (const r of left) out(`  ${r.collection} ${EJSON.stringify(r.id)} ${r.path} — ${r.urls[0]}`);
if (remaining) process.exitCode = 1;

// ── Cached API responses contain old URLs ─────────────────────────────────
if (process.env.UPSTASH_REDIS_REST_URL) {
  const { cacheInvalidate } = await import("../../src/lib/cache.js");
  await cacheInvalidate("patients", "patients-filters", "finance", "owner", "admin-logs", "reports");
  out(`\nRedis: invalidated patients, patients-filters, finance, owner, admin-logs, reports`);
} else {
  out(`\nRedis: UPSTASH_REDIS_REST_URL not set here — flush the cache from an env that has it (or bump CACHE_VERSION in Vercel).`);
}
