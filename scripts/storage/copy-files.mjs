// Step 2 — copy every inventoried Cloudinary asset to the KVM2. Never touches the DB.
//
//   node --env-file=.env scripts/storage/copy-files.mjs              # DRY RUN: planned keys only
//   node --env-file=.env scripts/storage/copy-files.mjs --apply      # copy + verify (resumable)
//   … --apply --limit 20      # first 20 pending assets (rehearsal)
//   … --apply --retry-failed  # also retry assets marked failed
//   … --orphans               # Cloudinary files NOT referenced in the DB → ryan-clinic/_orphans/…
//                               (own state file; never writes mapping.json, so rewrite-urls ignores them)
//
// Reads out/inventory.json. Progress in out/copy-state.json (saved after every
// file; re-runs skip done ones). Writes out/mapping.json for rewrite-urls.mjs.
import { v2 as cloudinary } from "cloudinary";
import crypto from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import {
  flag, opt, readJson, writeJson, requireEnv, CLOUD, storage, sniffExt, targetKey, withSuffix,
} from "./_common.mjs";

const APPLY = flag("--apply");
const ORPHANS = flag("--orphans");
const STATE = ORPHANS ? "copy-state-orphans.json" : "copy-state.json";
const LIMIT = Number(opt("--limit", "0")) || Infinity;
const CONCURRENCY = 4;
const ATTEMPTS = 3;
const out = (s = "") => console.log(s);

// nginx limits /v1/ to 10 req/s per IP (files.conf, burst 20) and answers 503 above it.
// Space every storage request ≥ 125 ms apart (8 req/s) across all workers.
const RATE = 8;
let nextSlot = 0;
async function paced() {
  const now = Date.now();
  const wait = nextSlot - now;
  nextSlot = Math.max(now, nextSlot) + 1000 / RATE;
  if (wait > 0) await sleep(wait);
}

requireEnv("CLOUDINARY_CLOUD_NAME", "CLOUDINARY_API_KEY", "CLOUDINARY_API_SECRET");
cloudinary.config({
  cloud_name: CLOUD(),
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

const inventory = readJson("inventory.json");
if (inventory.cloud !== CLOUD()) throw new Error(`inventory is for cloud ${inventory.cloud}, env is ${CLOUD()}`);
const S = APPLY ? storage() : null;

let state;
try {
  state = readJson(STATE);
} catch {
  state = { assets: {}, keys: {} };
}
const save = () => writeJson(STATE, state);
const keyFor = (a, ext) =>
  targetKey(ORPHANS ? a.publicId.replace(/^ryan-clinic\//, "ryan-clinic/_orphans/") : a.publicId, ext);

const sha256 = (buf) => crypto.createHash("sha256").update(buf).digest("hex");
const extOf = (s) => {
  const last = String(s).split("?")[0].split("/").pop();
  return last.includes(".") ? last.slice(last.lastIndexOf(".") + 1).toLowerCase() : "";
};
const formatOf = (a) => a.format || a.urls.map(extOf).find((e) => /^(jpe?g|png|gif|webp)$/.test(e)) || "";

// Already gone from Cloudinary (dead link in the DB): nothing to copy.
const missing = (msg) => Object.assign(new Error(msg), { permanent: true, missing: true });

async function download(a) {
  const base = `https://res.cloudinary.com/${CLOUD()}/${a.resourceType}/upload/${a.publicId}`;
  const get = (url) => fetch(url, { signal: AbortSignal.timeout(120_000) });
  if (a.resourceType === "image") {
    const f = formatOf(a);
    const r = await get(f ? `${base}.${f}` : base);
    if (r.status === 404) throw missing("download 404");
    if (!r.ok) throw new Error(`download ${r.status}`);
    return { buf: Buffer.from(await r.arrayBuffer()), method: "delivery" };
  }
  // Raw (PDFs): plain delivery works for old extension-less ids; this account
  // answers 401 for anything it recognises as a PDF → signed API download.
  const r = await get(base);
  if (r.ok) return { buf: Buffer.from(await r.arrayBuffer()), method: "delivery" };
  if (r.status !== 401 && r.status !== 404) throw new Error(`download ${r.status}`);
  const signed = cloudinary.utils.private_download_url(a.publicId, "", { resource_type: "raw" });
  const r2 = await get(signed);
  if (r2.status === 404) throw missing(`download ${r.status}, private_download 404`);
  if (!r2.ok) throw new Error(`download ${r.status}, private_download ${r2.status}`);
  return { buf: Buffer.from(await r2.arrayBuffer()), method: "private_download" };
}

// Same key across re-runs; two assets never share a key.
function reserveKey(id, base) {
  const prev = state.assets[id]?.key;
  if (prev) return prev;
  let key = base;
  for (let n = 2; state.keys[key] && state.keys[key] !== id; n++) key = withSuffix(base, n);
  state.keys[key] = id;
  return key;
}

async function copyOne(id, a) {
  const { buf, method } = await download(a);
  const ext = sniffExt(buf);
  if (!ext) throw Object.assign(new Error("unsupported file type (magic bytes)"), { permanent: true });
  const key = reserveKey(id, keyFor(a, ext));
  const hash = sha256(buf);

  const fd = new FormData();
  fd.append("key", key);
  fd.append("file", new Blob([buf]), key.split("/").pop());
  await paced();
  const up = await fetch(S.upload, { method: "POST", headers: S.auth, body: fd, signal: AbortSignal.timeout(120_000) });
  const body = await up.json().catch(() => ({}));
  if (up.status === 409) throw Object.assign(new Error(`409 a different file already exists at ${key}`), { permanent: true });
  if (up.status !== 201 && up.status !== 200) throw new Error(`upload ${up.status} ${body.error || ""}`.trim());

  await paced();
  const head = await fetch(`${S.upload}/${key}`, { method: "HEAD", headers: S.auth, signal: AbortSignal.timeout(60_000) });
  const size = Number(head.headers.get("content-length"));
  const remoteSha = head.headers.get("x-sha256");
  if (!head.ok || size !== buf.length || remoteSha !== hash) {
    throw new Error(`verify failed: HEAD ${head.status}, size ${size}/${buf.length}, sha ${remoteSha === hash ? "ok" : "mismatch"}`);
  }
  return { status: "done", key, url: `${S.publicBase}/${key}`, bytes: buf.length, sha256: hash, method, existed: !!body.existed };
}

// ── Plan ───────────────────────────────────────────────────────────────────
const all = ORPHANS
  ? inventory.orphans.map((o) => [`${o.resourceType}:${o.publicId}`, { ...o, urls: [] }])
  : Object.entries(inventory.assets);
const pending = all
  .filter(([id]) => !["done", "missing"].includes(state.assets[id]?.status))
  .filter(([id]) => flag("--retry-failed") || state.assets[id]?.status !== "failed")
  .slice(0, LIMIT);

out(`# Copy Cloudinary → KVM2 — ${APPLY ? "APPLY" : "DRY RUN (nothing downloaded or uploaded)"} — ${new Date().toISOString()}`);
out(`assets: ${all.length}, done: ${all.filter(([id]) => state.assets[id]?.status === "done").length}, failed: ${all.filter(([id]) => state.assets[id]?.status === "failed").length}, this run: ${pending.length}\n`);

if (!APPLY) {
  // Extension guess without downloading: raw = pdf, image = its format.
  const planned = new Map();
  let collisions = 0;
  for (const [id, a] of pending) {
    const guess = a.resourceType === "raw" ? "pdf" : ({ jpeg: "jpg" }[formatOf(a)] || formatOf(a) || "jpg");
    let key = state.assets[id]?.key || keyFor(a, guess);
    if (planned.has(key)) {
      collisions++;
      key = withSuffix(key, 2);
    }
    planned.set(key, a);
  }
  const sample = [...planned].slice(0, 15);
  for (const [key, a] of sample) out(`  ${a.resourceType.padEnd(5)} ${a.publicId}\n        → ${key}`);
  if (planned.size > sample.length) out(`  … ${planned.size - sample.length} more`);
  const legacy = [...planned.keys()].filter((k) => k.startsWith("ryan-clinic/legacy/")).length;
  out(`\nplanned keys: ${planned.size}, collisions → _2: ${collisions}, under ryan-clinic/legacy/: ${legacy}`);
  out(`raw assets (PDF download path decided at copy time): ${pending.filter(([, a]) => a.resourceType === "raw").length}`);
  process.exit(0);
}

// ── Copy (pool of 4) ───────────────────────────────────────────────────────
let i = 0;
let done = 0;
async function worker() {
  while (i < pending.length) {
    const [id, a] = pending[i++];
    let lastErr;
    for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
      try {
        state.assets[id] = await copyOne(id, a);
        lastErr = null;
        break;
      } catch (e) {
        lastErr = e;
        if (e.permanent) break;
        if (attempt < ATTEMPTS) await sleep(3000 * attempt);
      }
    }
    if (lastErr) state.assets[id] = { ...state.assets[id], status: lastErr.missing ? "missing" : "failed", error: lastErr.message, publicId: a.publicId };
    save();
    done++;
    if (done % 25 === 0 || done === pending.length) out(`  ${done}/${pending.length}`);
  }
}
await Promise.all(Array.from({ length: CONCURRENCY }, worker));

// ── mapping.json: every distinct old URL string of every verified asset ──
const mapping = {};
for (const [id, a] of all) {
  const s = state.assets[id];
  if (s?.status !== "done") continue;
  for (const url of a.urls) mapping[url] = { newUrl: s.url, key: s.key, bytes: s.bytes, sha256: s.sha256, method: s.method, oldPublicId: a.publicId };
}
if (!ORPHANS) writeJson("mapping.json", mapping);

const vals = all.map(([id]) => state.assets[id]).filter(Boolean);
const failed = all.filter(([id]) => state.assets[id]?.status === "failed");
out(`\n## Summary`);
out(`  copied: ${vals.filter((v) => v.status === "done" && !v.existed).length}`);
out(`  already existed: ${vals.filter((v) => v.status === "done" && v.existed).length}`);
out(`  methods: ${JSON.stringify(vals.filter((v) => v.status === "done").reduce((m, v) => ({ ...m, [v.method]: (m[v.method] || 0) + 1 }), {}))}`);
out(`  not yet attempted: ${all.filter(([id]) => !state.assets[id]).length}`);
const gone = all.filter(([id]) => state.assets[id]?.status === "missing");
out(`  missing at source (404 on Cloudinary — dead links, left as they are): ${gone.length}`);
for (const [id] of gone.slice(0, 60)) out(`    ${id}`);
out(`  FAILED: ${failed.length}`);
for (const [id] of failed) out(`    ${id} — ${state.assets[id].error}`);
out(`\nmapping.json: ${Object.keys(mapping).length} URL strings`);
if (failed.length) {
  out(`\nFailures must be 0 before rewrite-urls.mjs --apply. Re-run with --apply --retry-failed, or handle manually.`);
  process.exitCode = 1;
}
