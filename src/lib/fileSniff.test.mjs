import test from "node:test";
import assert from "node:assert/strict";
import { sniffType } from "./fileSniff.js";

const b = (...parts) => Buffer.concat(parts.map((p) => (typeof p === "string" ? Buffer.from(p, "latin1") : Buffer.from(p))));
const pad = Buffer.alloc(16);

test("sniffType", () => {
  assert.equal(sniffType(b("%PDF-1.7", pad)), "pdf");
  assert.equal(sniffType(b([0xff, 0xd8, 0xff, 0xe0], pad)), "image");
  assert.equal(sniffType(b([0x89], "PNG\r\n", pad)), "image");
  assert.equal(sniffType(b("GIF89a", pad)), "image");
  assert.equal(sniffType(b("RIFF", [0, 0, 0, 0], "WEBP", pad)), "image");
  assert.equal(sniffType(b("MZ", [0x90, 0], pad)), null); // .exe renamed to .pdf
  assert.equal(sniffType(b("<html>", pad)), null);
  assert.equal(sniffType(Buffer.from("%PDF")), null); // too short
});
