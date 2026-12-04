// Undo rewrite-urls.mjs from its before-image file.
//
//   node --env-file=.env scripts/storage/revert-urls.mjs scripts/storage/out/rewrite-<ts>.json            # DRY RUN
//   node --env-file=.env scripts/storage/revert-urls.mjs scripts/storage/out/rewrite-<ts>.json --apply
//
// Each field is restored only if it still holds the new value written by the
// rewrite (anything edited since is left alone and reported).
import { args, flag, connect, readJson, EJSON } from "./_common.mjs";

const file = args.find((a) => !a.startsWith("--"));
if (!file) {
  console.error("usage: revert-urls.mjs <rewrite-<ts>.json> [--apply]");
  process.exit(2);
}
const APPLY = flag("--apply");
const log = readJson(file);
const changes = log.changes.filter((c) => c.modified);
console.log(`# Revert ${file} — ${APPLY ? "APPLY" : "DRY RUN"} — ${changes.length} fields`);

const { client, db } = await connect();
if (db.databaseName !== log.db) {
  console.error(`DB mismatch: file is for ${log.db}, env points at ${db.databaseName}`);
  process.exit(2);
}
let restored = 0;
const conflicts = [];
for (const c of changes) {
  const _id = EJSON.deserialize(c.id);
  const col = db.collection(c.collection);
  if (!APPLY) {
    const n = await col.countDocuments({ _id, [c.path]: c.newValue });
    if (n) restored++;
    else conflicts.push(c);
    continue;
  }
  const r = await col.updateOne({ _id, [c.path]: c.newValue }, { $set: { [c.path]: c.oldValue } });
  if (r.modifiedCount) restored++;
  else conflicts.push(c);
  if (c.publicId?.modified) {
    await col.updateOne({ _id, [c.publicId.path]: c.publicId.new }, { $set: { [c.publicId.path]: c.publicId.old } });
  }
}
await client.close();
console.log(`${APPLY ? "restored" : "would restore"}: ${restored}, changed since rewrite (left alone): ${conflicts.length}`);
for (const c of conflicts.slice(0, 20)) console.log(`  ${c.collection} ${EJSON.stringify(c.id)} ${c.path}`);
console.log(`\nCheck: node --env-file=.env scripts/storage/inventory.mjs --compare <the first inventory-<ts>.json>`);
