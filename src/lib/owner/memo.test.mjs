import { test } from "node:test";
import assert from "node:assert/strict";
import { createMetricContext, memo } from "./memo.js";

test("memo: one computation per key per request, failures not remembered, no ctx → no memo", async () => {
  const ctx = createMetricContext({ entity: "ALL" });
  let n = 0;
  const f = async () => ++n;
  assert.deepEqual(await Promise.all([memo(ctx, "a", f), memo(ctx, "a", f), memo(ctx, "b", f)]), [1, 1, 2]);
  assert.equal(await memo(createMetricContext({}), "a", f), 3); // another request computes again
  let fail = true;
  const g = async () => { if (fail) throw new Error("x"); return "ok"; };
  await assert.rejects(memo(ctx, "g", g));
  fail = false;
  await new Promise((r) => setImmediate(r));
  assert.equal(await memo(ctx, "g", g), "ok");
  assert.equal(await memo({ entity: "ALL" }, "a", f), 4);
});
