import test from "node:test";
import assert from "node:assert/strict";
import { documentsComplete, documentProgress, defaultChecklistFor } from "./hrDocuments.js";

const d = (status, required = true) => ({ key: "X", required, status });

test("documentsComplete", () => {
  assert.equal(documentsComplete([]), false);
  assert.equal(documentsComplete([d("UPLOADED"), d("VERIFIED")]), true);
  assert.equal(documentsComplete([d("UPLOADED"), d("REJECTED")]), false);
  assert.equal(documentsComplete([d("UPLOADED"), d("PENDING")]), false);
  assert.equal(documentsComplete([d("VERIFIED"), d("PENDING", false)]), true); // optional ignored
  assert.equal(documentsComplete([d("PENDING", false)]), false);              // nothing required
});

test("documentProgress", () => {
  assert.deepEqual(
    documentProgress([d("UPLOADED"), d("VERIFIED"), d("REJECTED"), d("PENDING"), d("PENDING", false)]),
    { required: 4, done: 2, rejected: 1, pending: 1 },
  );
});

test("defaultChecklistFor fresher vs experienced", () => {
  const fresher = defaultChecklistFor({ experienceType: "Fresher" });
  const exp = defaultChecklistFor({ experienceType: "Experienced" });
  assert.equal(fresher.includes("EXPERIENCE"), false);
  assert.equal(fresher.includes("SALARY_SLIPS"), false);
  assert.equal(fresher.includes("AADHAAR"), true);
  assert.equal(exp.length, 9);
  assert.equal(defaultChecklistFor(null).length, 7);
});
