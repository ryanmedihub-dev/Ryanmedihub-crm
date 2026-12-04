// Step 1 — inventory of every Cloudinary URL in the database. READ-ONLY.
//
//   node --env-file=.env scripts/storage/inventory.mjs                    # DB scan
//   node --env-file=.env scripts/storage/inventory.mjs --list-cloudinary  # + Admin API listing (sizes, formats, orphans)
//   node --env-file=.env scripts/storage/inventory.mjs --compare out/inventory-<ts>.json   # revert check
//
// Writes scripts/storage/out/inventory.json (latest) + inventory-<ts>.json.
// Exit 1 if the KVM2 doesn't have room (freeBytes < totalBytes × 1.5).
import { v2 as cloudinary } from "cloudinary";
import {
  flag, opt, connect, scanDb, parseCloudinaryUrl, assetId, writeJson, readJson,
  stamp, requireEnv, CLOUD, EJSON,
} from "./_common.mjs";

requireEnv("CLOUDINARY_CLOUD_NAME");
const out = (s = "") => console.log(s);
const takenAt = new Date().toISOString();
out(`# Storage inventory — READ-ONLY — ${takenAt}\ncloud: ${CLOUD()}\n`);

const { client, db } = await connect();
out(`db: ${db.databaseName}\n\n## Collections with Cloudinary URLs`);

const refs = [];
const unpatchable = [];
const assets = {};
const unparseable = new Set();

const stats = await scanDb(
  db,
  (ref) => {
    refs.push(ref);
    for (const url of ref.urls) {
      const p = parseCloudinaryUrl(url);
      if (!p) {
        unparseable.add(url);
        continue;
      }
      const a = (assets[assetId(p)] ||= { ...p, urls: [], refs: 0 });
      if (!a.urls.includes(url)) a.urls.push(url);
      a.refs++;
    }
  },
  { onUnpatchable: (r) => unpatchable.push(r) },
);
await client.close();

for (const [name, s] of Object.entries(stats)) if (s.refs) out(`  ${name}: ${s.refs} fields in ${s.docs} docs scanned`);

// ── Optional Admin API listing ─────────────────────────────────────────────
let orphans = [];
let totalBytes = null;
if (flag("--list-cloudinary")) {
  requireEnv("CLOUDINARY_API_KEY", "CLOUDINARY_API_SECRET");
  cloudinary.config({
    cloud_name: CLOUD(),
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
  });
  const listed = {};
  for (const resource_type of ["image", "raw"]) {
    let next_cursor;
    do {
      const r = await cloudinary.api.resources({ type: "upload", prefix: "ryan-clinic/", resource_type, max_results: 500, next_cursor });
      for (const x of r.resources) {
        listed[`${resource_type}:${x.public_id}`] = { resourceType: resource_type, publicId: x.public_id, format: x.format || null, bytes: x.bytes };
      }
      next_cursor = r.next_cursor;
    } while (next_cursor);
  }
  totalBytes = 0;
  for (const [id, a] of Object.entries(assets)) {
    const l = listed[id];
    if (l) {
      a.format = l.format;
      a.bytes = l.bytes;
      totalBytes += l.bytes;
    }
  }
  orphans = Object.entries(listed).filter(([id]) => !assets[id]).map(([, l]) => l);
  out(`\n## Cloudinary listing (ryan-clinic/)\n  listed: ${Object.keys(listed).length}, orphans (not referenced in DB — report only): ${orphans.length}`);
  const notListed = Object.values(assets).filter((a) => a.bytes === undefined);
  if (notListed.length) out(`  referenced but not under ryan-clinic/ listing: ${notListed.length} (size unknown)`);
}

// ── Summary ────────────────────────────────────────────────────────────────
const list = Object.values(assets);
const byType = list.reduce((m, a) => ({ ...m, [a.resourceType]: (m[a.resourceType] || 0) + 1 }), {});
const outside = list.filter((a) => !a.publicId.startsWith("ryan-clinic/"));
out(`\n## Assets\n  unique: ${list.length}  ${JSON.stringify(byType)}`);
out(`  distinct URL strings: ${list.reduce((n, a) => n + a.urls.length, 0)}`);
out(`  total bytes: ${totalBytes === null ? "unknown (run with --list-cloudinary)" : `${totalBytes} (${(totalBytes / 1024 ** 3).toFixed(2)} GiB)`}`);
if (outside.length) out(`  outside ryan-clinic/ (will be copied under ryan-clinic/legacy/): ${outside.length}`);
out(`  unparseable URLs: ${unparseable.size}`);
for (const u of [...unparseable].slice(0, 20)) out(`    ${u}`);
out(`  unpatchable fields (keys with "." or "$"): ${unpatchable.length}`);
for (const r of unpatchable.slice(0, 20)) out(`    ${r.collection} ${EJSON.stringify(r.id)} ${r.path}`);

const inventory = { takenAt, cloud: CLOUD(), db: db.databaseName, totalBytes, stats, assets, refs, unparseable: [...unparseable], unpatchable, orphans };
const file = writeJson(`inventory-${stamp()}.json`, inventory);
writeJson("inventory.json", inventory);
out(`\nwritten: ${file} (and out/inventory.json)`);

// ── Revert check: same references as an earlier inventory? ────────────────
const cmp = opt("--compare");
if (cmp) {
  const sig = (r) => `${r.collection}|${EJSON.stringify(r.id)}|${r.path}|${r.value}`;
  const before = new Set(readJson(cmp).refs.map(sig));
  const now = new Set(refs.map(sig));
  const missing = [...before].filter((s) => !now.has(s));
  const extra = [...now].filter((s) => !before.has(s));
  out(`\n## Compare with ${cmp}\n  missing: ${missing.length}, extra: ${extra.length}  → ${missing.length + extra.length === 0 ? "IDENTICAL" : "DIFFERENT"}`);
  for (const s of [...missing, ...extra].slice(0, 20)) out(`    ${s.slice(0, 200)}`);
  if (missing.length + extra.length) process.exitCode = 1;
}

// ── Disk room on the KVM2 ──────────────────────────────────────────────────
if (process.env.STORAGE_UPLOAD_URL && totalBytes !== null) {
  const health = process.env.STORAGE_UPLOAD_URL.replace(/\/+$/, "").replace(/\/v1\/files$/, "/health");
  const h = await fetch(health).then((r) => r.json()).catch(() => null);
  if (!h?.ok) {
    out(`\nDISK CHECK: ${health} unreachable`);
    process.exitCode = 1;
  } else {
    const need = totalBytes * 1.5;
    const ok = h.freeBytes >= need;
    out(`\nDISK CHECK: free ${(h.freeBytes / 1024 ** 3).toFixed(2)} GiB, need ${(need / 1024 ** 3).toFixed(2)} GiB → ${ok ? "OK" : "NOT ENOUGH ROOM"}`);
    if (!ok) process.exitCode = 1;
  }
} else {
  out(`\nDISK CHECK: skipped (${totalBytes === null ? "no sizes — use --list-cloudinary" : "STORAGE_UPLOAD_URL not set"})`);
}
