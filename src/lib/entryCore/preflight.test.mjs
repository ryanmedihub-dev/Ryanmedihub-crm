// node --test src/lib/entryCore/preflight.test.mjs
// No database: AccountPeriod.find (the period lock's only query) is replaced below, and master
// data is the built-in literal lists.
import { test } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";

process.env.MONGODB_URI ||= "mongodb://127.0.0.1:1/unused";
process.env.NEXTAUTH_SECRET ||= "test";
register("../../../scripts/entity/alias-hooks.mjs", import.meta.url);
const mongoose = (await import("mongoose")).default;
mongoose.set("autoIndex", false);
mongoose.set("autoCreate", false);
const { default: AccountPeriod } = await import("@/models/AccountPeriod");
let closed = [];
AccountPeriod.find = (q) => ({ lean: async () => closed.filter((p) => p.account === q.account) });
const { preflightRevenue, preflightExpense } = await import("@/lib/entryCore/preflight");

const user = (role, branch = "Delhi", entity = "RYAN") => ({ user: { role, branch, entity, name: "t", email: "t@t" } });
const today = new Date().toISOString();
const old = new Date(Date.now() - 5 * 86400000).toISOString();
const cash = { branch: "Delhi", date: today, method: "cash", furtherMode: "Cash Book" };
const revenue = (session, payload) => preflightRevenue({ session, payload });
const expense = (session, payload) => preflightExpense({ session, payload });

test("a normal same-day entry passes", async () => {
  assert.equal(await revenue(user("reception"), cash), null);
  assert.equal(await expense(user("reception"), cash), null);
});

test("revenue: branch must be a known branch; it falls back to the user's", async () => {
  assert.deepEqual(await revenue(user("admin", "All"), { ...cash, branch: "" }), { error: "Branch is required", status: 400 });
  assert.deepEqual(await revenue(user("admin", "All"), { ...cash, branch: "Atlantis" }), { error: "Branch is required", status: 400 });
  assert.equal(await revenue(user("reception"), { ...cash, branch: undefined }), null);
});

test("back-dated: 403 for non-admins with the guard's own body, allowed for admins", async () => {
  for (const check of [revenue, expense]) {
    const denied = await check(user("reception"), { ...cash, date: old });
    assert.equal(denied.status, 403);
    assert.deepEqual(Object.keys(denied.body), ["success", "message", "error"]);
    assert.equal(await check(user("admin", "All"), { ...cash, date: old }), null);
  }
});

test("revenue: account required for cash methods only; expense doesn't ask here", async () => {
  const none = { ...cash, furtherMode: "" };
  assert.deepEqual(await revenue(user("admin", "All"), none), { error: "Account (received-in account) is required", status: 400 });
  assert.equal(await revenue(user("admin", "All"), { ...none, method: "paid_to_external" }), null);
  assert.equal(await expense(user("admin", "All"), none), null);
});

test("books: a Ryan user can't write a La Dolce row, nor use its account", async () => {
  const mumbai = { ...cash, branch: "Mumbai", furtherMode: "Mumbai Receipts" };
  assert.equal((await revenue(user("admin", "All"), { ...cash, furtherMode: "Mumbai Receipts" })).status, 400);
  assert.equal((await revenue(user("reception"), mumbai)).status, 403);
  assert.equal(await revenue(user("reception", "Mumbai", "LADOLCE"), mumbai), null);
});

test("closed period: 423 with periodLocked", async () => {
  closed = [{ account: "Cash Book", periodStart: new Date(old), periodEnd: new Date(Date.now() + 86400000), isClosed: true }];
  for (const check of [revenue, expense]) {
    const denied = await check(user("admin", "All"), cash);
    assert.equal(denied.status, 423);
    assert.equal(denied.periodLocked, true);
  }
  closed = [];
});
