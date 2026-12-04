// node --test src/lib/storage/storage.test.mjs
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { putFile, deleteFile, storageKeyFromUrl, folderFor, MSG_TYPE, MSG_UNAVAILABLE } from "./index.js";

process.env.STORAGE_DRIVER = "kvm";
process.env.STORAGE_UPLOAD_URL = "https://files.example.com/v1/files";
process.env.STORAGE_PUBLIC_BASE_URL = "https://files.example.com";
process.env.STORAGE_API_KEY = "test-key";

let calls;
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
function mockFetch(...responses) {
  calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init });
    const r = responses.shift();
    if (r instanceof Error) throw r;
    return r;
  };
}
beforeEach(() => mockFetch());

const file = { buffer: Buffer.from("x"), filename: "a.jpg", mimeType: "image/jpeg", folder: "ryan-clinic/p1/aadhar" };

test("upload success sends the key and returns url + key", async () => {
  mockFetch(json(201, { key: "ryan-clinic/p1/aadhar/a_k.jpg", url: "https://files.example.com/ryan-clinic/p1/aadhar/a_k.jpg" }));
  const r = await putFile(file);
  assert.deepEqual(r, { key: "ryan-clinic/p1/aadhar/a_k.jpg", url: "https://files.example.com/ryan-clinic/p1/aadhar/a_k.jpg" });
  assert.equal(calls[0].init.headers.Authorization, "Bearer test-key");
  assert.equal(calls[0].init.body.get("folder"), "ryan-clinic/p1/aadhar");
});

test("415 maps to the allowlist message", async () => {
  mockFetch(json(415, { error: "File type not allowed" }));
  await assert.rejects(putFile(file), (e) => e.status === 415 && e.message === MSG_TYPE);
});

test("retries once on 503, then succeeds", async () => {
  mockFetch(json(503, {}), json(201, { key: "k.jpg", url: "u" }));
  assert.equal((await putFile(file)).key, "k.jpg");
  assert.equal(calls.length, 2);
  assert.notEqual(calls[0].init.body, calls[1].init.body, "fresh body per attempt");
});

test("network error twice → unavailable", async () => {
  mockFetch(new TypeError("fetch failed"), new TypeError("fetch failed"));
  await assert.rejects(putFile(file), (e) => e.message === MSG_UNAVAILABLE);
  assert.equal(calls.length, 2);
});

test("no retry on 400", async () => {
  mockFetch(json(400, { error: "Invalid folder" }), json(201, {}));
  await assert.rejects(putFile(file), (e) => e.status === 400);
  assert.equal(calls.length, 1);
});

test("delete routes by URL host", async () => {
  mockFetch(json(200, { deleted: true }));
  assert.deepEqual(await deleteFile({ url: "https://files.example.com/ryan-clinic/p1/aadhar/a_k.jpg" }), { deleted: true, notFound: false });
  assert.equal(calls[0].init.method, "DELETE");
  assert.deepEqual(JSON.parse(calls[0].init.body), { key: "ryan-clinic/p1/aadhar/a_k.jpg" });

  mockFetch(json(200, { deleted: false, notFound: true }));
  assert.deepEqual(await deleteFile({ key: "ryan-clinic/receipts/expense/r_k.png" }), { deleted: false, notFound: true });
  assert.equal(calls.length, 1);
});

test("delete guard: outside ryan-clinic is forbidden, never reaches a backend", async () => {
  await assert.rejects(deleteFile({ key: "other/x.jpg" }), (e) => e.status === 403);
  await assert.rejects(deleteFile({ key: "ryan-clinic/../x.jpg" }), (e) => e.status === 403);
  await assert.rejects(deleteFile({ url: "https://res.cloudinary.com/c/image/upload/v1/other/x.jpg" }), (e) => e.status === 403);
  await assert.rejects(deleteFile({}), (e) => e.status === 400);
  assert.equal(calls.length, 0);
});

test("storageKeyFromUrl + folderFor", () => {
  assert.equal(storageKeyFromUrl("https://files.example.com/ryan-clinic/p1/a/b_k.pdf?x=1"), "ryan-clinic/p1/a/b_k.pdf");
  assert.equal(storageKeyFromUrl("https://res.cloudinary.com/c/image/upload/v1/ryan-clinic/p1/a/b"), null);
  assert.equal(storageKeyFromUrl("https://files.example.com/ryan-clinic/../etc/x.pdf"), null);
  assert.equal(folderFor({ patientId: "66f1", section: "aadhar" }), "ryan-clinic/66f1/aadhar");
  assert.equal(folderFor({ patientId: "../x", section: "a b" }), "ryan-clinic/___x/a_b");
  assert.equal(folderFor({ section: "expense" }), "ryan-clinic/receipts/expense");
});
