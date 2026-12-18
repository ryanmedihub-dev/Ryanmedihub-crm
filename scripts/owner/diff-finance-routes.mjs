// Part 06a / 08 / v2 10a check: the finance and collab routes whose computation moved to src/lib/finance/reports/ must
// return the same JSON as before. READ-ONLY (cache off, nothing written).
//
//   node --env-file=.env --import ./scripts/entity/alias-loader.mjs scripts/owner/diff-finance-routes.mjs [git-ref]
//
// Loads each route twice — as it is at <git-ref> (default HEAD) and as it is on disk — calls GET
// with the same session and query, and compares the JSON. Old copies live outside src/, so their
// "@/" imports load today's libs: only the route files themselves differ.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

delete process.env.UPSTASH_REDIS_REST_URL; // no cache: every call computes
delete process.env.UPSTASH_REDIS_REST_TOKEN;

const ref = process.argv[2] || "HEAD";
const ROUTES = ["collab-settlement/balances", "collab-settlement/cases", "close-book/pnl", "close-book/cash-flow", "close-book/balance-sheet", "close-book/overview", "payables/summary", "receivables/summary", "admin/expense-by-head",
  "close-book/ledger", "close-book/accounts", "close-book/opening-balance", "receipts-payments/reconciliation"];
const tmp = fs.mkdtempSync(path.resolve("scripts/owner/.old-routes-")); // inside the project so packages resolve; removed at the end

const { default: mongoose } = await import("mongoose");
await mongoose.connect(process.env.MONGODB_URI, { autoIndex: false, autoCreate: false, maxPoolSize: 5 });
globalThis.mongoose = { conn: mongoose, promise: Promise.resolve(mongoose) }; // connectDB() reuses it
await (await import("@/lib/legacySettlements")).loadLegacySettlements(mongoose.connection.db);
await (await import("@/lib/masterData")).warmup();

async function load(route) {
  const file = `src/app/api/${route}/route.js`;
  const old = path.join(tmp, route.replace(/\//g, "_") + ".mjs");
  fs.writeFileSync(old, execFileSync("git", ["show", `${ref}:${file}`], { encoding: "utf8" }));
  return { old: await import(pathToFileURL(old).href), now: await import(pathToFileURL(path.resolve(file)).href) };
}

const LAST = { from: "2026-11-01", to: "2026-11-30" };
const CASES = {
  "collab-settlement/balances": [{}, { clinic: "Lucknow" }],
  "collab-settlement/cases": [{}, { limit: "200" }, { status: "OPEN", limit: "200" }, { search: "a", page: "2" }, { dateFrom: "2026-11-01", dateTo: "2026-11-30" }],
  "close-book/pnl": [LAST, { ...LAST, branch: "Delhi" }, { ...LAST, accounts: "Cash Book" }, { from: "2026-12-01", to: "2026-12-16", branch: "Mumbai" }],
  "close-book/cash-flow": [LAST, { ...LAST, branch: "Hyderabad" }, { ...LAST, accounts: "Cash Book" }],
  "close-book/balance-sheet": [LAST, { from: "1970-01-01", to: "2026-11-30" }, { ...LAST, branch: "Mumbai" }],
  "close-book/overview": [{ side: "assets", to: "2026-11-30" }, { side: "liabilities", to: "2026-11-30" }, { side: "assets", to: "2026-12-16", branch: "Delhi" }],
  "payables/summary": [{}, { purpose: "RENT" }, { ageing: "1" }, { branch: "Delhi" }],
  "receivables/summary": [{}, { ageing: "1" }, { branch: "Mumbai" }],
  "admin/expense-by-head": [LAST, { ...LAST, branch: "Delhi", limit: "50" }, { ...LAST, accounts: "Cash Book" }],
  "close-book/ledger": [{ ...LAST, account: "Cash Book" }, { ...LAST, account: "Cash Book", page: "3", limit: "200" }, { ...LAST, account: "Cash Book", branch: "Delhi", method: "Cash" }, { from: "2026-12-01", to: "2026-12-16", account: "Bajaj Loan" }],
  "close-book/accounts": [{ from: "2026-11-01", to: "2026-11-30T23:59:59.999Z" }, { to: "2026-11-30T23:59:59.999Z", branch: "Delhi" }, { series: "30" }],
  "close-book/opening-balance": [{}, { branch: "Delhi" }, { branch: "Mumbai" }],
  "receipts-payments/reconciliation": [{ ...LAST, to: "2026-11-30T23:59:59.999Z" }, { from: "2026-12-01", to: "2026-12-16T23:59:59.999Z", branch: "Mumbai" }],
};
const ENTITIES = ["ALL", "RYAN", "LADOLCE"];
// Normalised before comparing: elapsedMs is timing; several routes $group without a sort, so the
// same code returns group rows in any order and float sums differ in the last bits run to run.
const strip = (body) => JSON.stringify(body, (k, v) => {
  if (k === "elapsedMs") return undefined;
  if (typeof v === "number") return Math.round(v * 100) / 100;
  if (Array.isArray(v) && v.every((r) => r && typeof r === "object" && "_id" in r)) return [...v].sort((x, y) => (JSON.stringify(x._id) < JSON.stringify(y._id) ? -1 : 1));
  return v;
});

let failed = 0, ran = 0;
for (const route of ROUTES) {
  const { old, now } = await load(route);
  for (const q of CASES[route]) {
    for (const entity of ENTITIES) {
      globalThis.__session = { user: { role: "super-admin", branch: "All", activeEntity: entity } };
      const url = `http://x/api/${route}?${new URLSearchParams(q)}`;
      const [a, b] = await Promise.all([old.GET(new Request(url)), now.GET(new Request(url))]);
      const [ja, jb] = [strip(await a.json()), strip(await b.json())];
      ran += 1;
      if (a.status !== b.status || ja !== jb) {
        failed += 1;
        console.log(`DIFF ${route} ${entity} ${JSON.stringify(q)}\n  before ${ja.slice(0, 300)}\n  after  ${jb.slice(0, 300)}`);
      }
    }
  }
  console.log(`${route}: checked`);
}
console.log(failed ? `${failed} of ${ran} responses differ` : `all ${ran} responses identical`);
fs.rmSync(tmp, { recursive: true, force: true });
await mongoose.disconnect();
process.exit(failed ? 1 : 0);
