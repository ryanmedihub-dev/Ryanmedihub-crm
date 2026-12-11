// Close-book ledger with several accounts = the sum of its single-account ledgers (GET only).
// Run: node --env-file=.env --import ./scripts/entity/alias-loader.mjs scripts/entity/ledger-multi-account-check.mjs
import assert from "node:assert/strict";
import mongoose from "mongoose";
await mongoose.connect(process.env.MONGODB_URI);
const { GET } = await import("@/app/api/close-book/ledger/route.js");
const { loadMasterData, accountsForEntitySync } = await import("@/lib/masterData");
const { computeNetMovement, getOpeningBalance } = await import("@/lib/accountBalances");
await loadMasterData?.();

const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 0.05, `${msg}: ${a} vs ${b}`);
const [from, to] = ["2026-11-20", "2026-12-10"];
for (const entity of ["RYAN", "LADOLCE", "ALL"]) {
  globalThis.__session = { user: { role: entity === "ALL" ? "super-admin" : "admin", branch: "All", entity, activeEntity: entity, name: "check", email: "check@local" } };
  const ledger = async (accounts, page = 1) => {
    const q = new URLSearchParams([...accounts.map((a) => ["account", a]), ["from", from], ["to", to], ["limit", "200"], ["page", String(page)]]);
    const res = await GET(new Request(`http://x/api/close-book/ledger?${q}`));
    const d = res.json ? await res.json() : res.body;
    assert.ok(d.success, JSON.stringify(d));
    return d;
  };
  const accounts = accountsForEntitySync(entity);
  const singles = [];
  for (const a of accounts) {
    const s = await ledger([a]);
    near(s.openingBalance, (await getOpeningBalance(a, from, null, entity)).openingBalance, `${entity} ${a} opening`);
    near(s.totalIn - s.totalOut, await computeNetMovement(a, from, to, null, null, entity), `${entity} ${a} net`);
    singles.push(s);
  }
  const all = await ledger(accounts);
  for (const f of ["openingBalance", "totalIn", "totalOut", "closingBalance", "movementCount"])
    near(all[f], singles.reduce((t, s) => t + s[f], 0), `${entity} ${f}`);
  const last = await ledger(accounts, all.pagination.totalPages);
  if (last.rows.length) near(last.rows.at(-1).runningBalance, all.closingBalance, `${entity} last running balance`);
  const seen = new Set();
  for (let p = 1; p <= all.pagination.totalPages; p++) for (const r of (await ledger(accounts, p)).rows) {
    assert.ok(accounts.includes(r.account), "row without a selected account");
    seen.add(`${r._id}-${r.account}`);
  }
  assert.equal(seen.size, all.movementCount, `${entity} rows across pages`);
  console.log(entity, "ok:", accounts.length, "accounts,", all.movementCount, "movements,", all.elapsedMs, "ms");
}
await mongoose.disconnect();
process.exit(0);
