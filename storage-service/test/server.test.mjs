import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { createApp } from "../src/server.js";
import { resolveKey, isValidKey } from "../src/keys.js";

const KEY = "k".repeat(48);
let root, server, url;

before(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), "storage-test-"));
  const app = createApp({ root, apiKey: KEY, publicBaseUrl: "https://files.example.com" });
  await new Promise((r) => (server = app.listen(0, "127.0.0.1", r)));
  url = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  server.close();
  await fs.rm(root, { recursive: true, force: true });
});

const auth = { Authorization: `Bearer ${KEY}` };
function form(buf, name, type, fields = {}) {
  const fd = new FormData();
  fd.append("file", new Blob([buf], { type }), name);
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  return fd;
}
const post = (fd, headers = auth) => fetch(`${url}/v1/files`, { method: "POST", headers, body: fd });
const del = (key) =>
  fetch(`${url}/v1/files`, { method: "DELETE", headers: { ...auth, "content-type": "application/json" }, body: JSON.stringify({ key }) });
const jpeg = (w, h) => sharp({ create: { width: w, height: h, channels: 3, background: "#c33" } }).jpeg().toBuffer();

test("wrong or missing key → 401", async () => {
  const buf = await jpeg(10, 10);
  assert.equal((await post(form(buf, "a.jpg", "image/jpeg", { folder: "ryan-clinic/p1/x" }), { Authorization: "Bearer nope" })).status, 401);
  assert.equal((await post(form(buf, "a.jpg", "image/jpeg", { folder: "ryan-clinic/p1/x" }), {})).status, 401);
  assert.equal((await fetch(`${url}/v1/files/ryan-clinic/p1/x/a.jpg`, { method: "HEAD" })).status, 401);
});

test("path traversal rejected", async () => {
  const root2 = "/srv/files";
  for (const k of ["../etc/passwd", "ryan-clinic/../../etc/passwd", "/etc/passwd", "ryan-clinic\\..\\x", "ryan-clinic/a\0.jpg"]) {
    assert.ok(!isValidKey(k), k);
  }
  assert.equal(resolveKey(root2, "/etc/passwd"), null);
  assert.equal(resolveKey(root2, "ryan-clinic/../../etc/passwd"), null);
  assert.equal(resolveKey(root2, "a\\b"), null);

  const buf = await jpeg(10, 10);
  for (const folder of ["ryan-clinic/../x", "../ryan-clinic/x", "/ryan-clinic/x", "ryan-clinic\\x", "other/x"]) {
    assert.equal((await post(form(buf, "a.jpg", "image/jpeg", { folder }))).status, 400, folder);
  }
  for (const key of ["ryan-clinic/../../etc/passwd", "/etc/passwd", "ryan-clinic\\..\\x.jpg"]) {
    assert.equal((await del(key)).status, 400, key);
    assert.equal((await post(form(buf, "a.jpg", "image/jpeg", { key }))).status, 400, key);
  }
  for (const p of ["ryan-clinic/%2e%2e/%2e%2e/etc/passwd", "ryan-clinic/..%2f..%2fetc%2fpasswd", "%2fetc%2fpasswd"]) {
    const r = await fetch(`${url}/v1/files/${p}`, { method: "HEAD", headers: auth });
    assert.ok([400, 404].includes(r.status), `${p} → ${r.status}`);
    assert.notEqual(r.status, 200);
  }
});

test(".png name with JPEG bytes → 415", async () => {
  const r = await post(form(await jpeg(10, 10), "a.png", "image/png", { folder: "ryan-clinic/p1/x" }));
  assert.equal(r.status, 415);
});

test("2500px JPEG comes out ≤2000px, still JPEG, random suffix", async () => {
  const r = await post(form(await jpeg(2500, 1200), "Scan 01.JPG", "image/jpeg", { folder: "ryan-clinic/p1/aadhar" }));
  assert.equal(r.status, 201);
  const body = await r.json();
  assert.match(body.key, /^ryan-clinic\/p1\/aadhar\/Scan_01_[A-Za-z0-9_-]{22}\.jpg$/);
  assert.equal(body.url, `https://files.example.com/${body.key}`);
  assert.equal(body.contentType, "image/jpeg");
  const meta = await sharp(await fs.readFile(path.join(root, body.key))).metadata();
  assert.equal(meta.format, "jpeg");
  assert.ok(meta.width <= 2000 && meta.height <= 2000, `${meta.width}x${meta.height}`);

  const h = await fetch(`${url}/v1/files/${body.key}`, { method: "HEAD", headers: auth });
  assert.equal(h.status, 200);
  assert.match(h.headers.get("x-sha256"), /^[0-9a-f]{64}$/);
});

test("migration mode is idempotent and copies bytes as-is", async () => {
  const buf = await jpeg(2500, 100);
  const key = "ryan-clinic/p2/consent/abc123.jpg";
  const r1 = await post(form(buf, "x", "application/octet-stream", { key }));
  assert.equal(r1.status, 201);
  assert.deepEqual(await fs.readFile(path.join(root, key)), buf);
  const r2 = await post(form(buf, "x", "application/octet-stream", { key }));
  assert.equal(r2.status, 200);
  assert.equal((await r2.json()).existed, true);
  const r3 = await post(form(await jpeg(5, 5), "x", "application/octet-stream", { key }));
  assert.equal(r3.status, 409);
  assert.equal((await post(form(buf, "x", "image/jpeg", { key: "ryan-clinic/p2/consent/abc.pdf" }))).status, 415);
});

test("delete: existing → deleted, missing → notFound, directory refused", async () => {
  const r = await post(form(Buffer.from("%PDF-1.4\n%test\n"), "doc.pdf", "application/pdf", { folder: "ryan-clinic/receipts/expense" }));
  assert.equal(r.status, 201);
  const { key } = await r.json();
  assert.deepEqual(await (await del(key)).json(), { deleted: true });
  assert.deepEqual(await (await del(key)).json(), { deleted: false, notFound: true });
  assert.equal((await del("ryan-clinic/receipts")).status, 400);
});

test("health is public; unknown routes 404", async () => {
  const h = await (await fetch(`${url}/health`)).json();
  assert.equal(h.ok, true);
  assert.equal(typeof h.freeBytes, "number");
  assert.equal((await fetch(`${url}/nope`)).status, 404);
});
