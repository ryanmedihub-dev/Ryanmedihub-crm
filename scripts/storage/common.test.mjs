// node --test scripts/storage/common.test.mjs   (no DB / network needed)
import { test } from "node:test";
import assert from "node:assert/strict";
import { targetKey, withSuffix, sniffExt } from "./_common.mjs";
import { isValidKey } from "../../storage-service/src/keys.js";

test("targetKey keeps the Cloudinary path and adds the real extension", () => {
  assert.equal(targetKey("ryan-clinic/66f1/aadhar/kw9xq2abc", "pdf"), "ryan-clinic/66f1/aadhar/kw9xq2abc.pdf");
  assert.equal(targetKey("ryan-clinic/66f1/aadhar/aadhar_1731.pdf", "pdf"), "ryan-clinic/66f1/aadhar/aadhar_1731.pdf");
  assert.equal(targetKey("ryan-clinic/receipts/expense/abc", "jpg"), "ryan-clinic/receipts/expense/abc.jpg");
  assert.equal(targetKey("ryan-clinic/p/a/photo.jpeg", "jpg"), "ryan-clinic/p/a/photo.jpeg");
  assert.equal(targetKey("ryan-clinic/p/a/scan.pdf", "jpg"), "ryan-clinic/p/a/scan.pdf.jpg");
});

test("odd public ids still produce keys the storage service accepts", () => {
  const ids = [
    "ryan-clinic/66f1/aadhar/kw9xq2abc",
    "ryan-clinic/p 1/Consent Form/my file (1)",
    "ryan-clinic/a/b/c/d/e/f/deep",
    "ryan-clinic/only",
    "sample",
    "old/root/upload",
    "ryan-clinic/p/../x",
    "ryan-clinic/p/a/.hidden",
    "ryan-clinic/p/a/naïve—ü",
    `ryan-clinic/${"x".repeat(120)}/${"y".repeat(300)}`,
  ];
  for (const id of ids) {
    for (const ext of ["jpg", "png", "webp", "gif", "pdf"]) {
      const k = targetKey(id, ext);
      assert.ok(isValidKey(k), `${id} → ${k}`);
      assert.ok(isValidKey(withSuffix(k, 2)), `${k} _2`);
    }
  }
  assert.equal(targetKey("sample", "jpg"), "ryan-clinic/legacy/sample.jpg");
});

test("withSuffix + sniffExt", () => {
  assert.equal(withSuffix("ryan-clinic/a/b/x.pdf", 2), "ryan-clinic/a/b/x_2.pdf");
  assert.equal(sniffExt(Buffer.from("%PDF-1.4 xxxxxxxx")), "pdf");
  assert.equal(sniffExt(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0])), "jpg");
  assert.equal(sniffExt(Buffer.from("not a known type")), null);
});
