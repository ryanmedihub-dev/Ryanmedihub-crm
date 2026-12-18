// Part 10 check: the owner Finance pages show the admin figures. READ-ONLY (cache off, nothing written).
//
//   node --env-file=.env --import ./scripts/entity/alias-loader.mjs scripts/owner/finance-crosscheck.mjs [from] [to]
//
// For Combined, Ryan and La Dolce (default: last month): P&L, balance sheet, cash flow, reconciliation
// = the admin close-book / receipts routes; Cash Book ledger closing and every row's running balance
// (opening + Σ in − Σ out = closing, all pages); each account's balance now = admin accounts route;
// payables pending by group and receivables pending = the admin ledger overviews; downloads = pages.
delete process.env.UPSTASH_REDIS_REST_URL;
delete process.env.UPSTASH_REDIS_REST_TOKEN;

const { default: mongoose } = await import("mongoose");
await mongoose.connect(process.env.MONGODB_URI, { autoIndex: false, autoCreate: false, maxPoolSize: 8 });
globalThis.mongoose = { conn: mongoose, promise: Promise.resolve(mongoose) };
await (await import("@/lib/legacySettlements")).loadLegacySettlements(mongoose.connection.db);
await (await import("@/lib/masterData")).warmup();
const { runMetric } = await import("@/lib/owner/registry");
const { countRows } = await import("@/lib/owner/export");
const { todayISTKey } = await import("@/lib/dates");
const { addDays } = await import("@/lib/owner/periods");

const lastMonthEnd = addDays(`${todayISTKey().slice(0, 7)}-01`, -1);
const from = process.argv[2] || `${lastMonthEnd.slice(0, 7)}-01`, to = process.argv[3] || lastMonthEnd;
const P = { from, to };
const routes = {};
const admin = async (route, q) => {
  routes[route] ||= await import(`../../src/app/api/${route}/route.js`);
  const res = await routes[route].GET(new Request(`http://x/api/${route}?${new URLSearchParams(q)}`));
  return res.json();
};
const r2 = (n) => Math.round((n || 0) * 100) / 100;
let failed = 0, ran = 0;
const eq = (label, a, b) => {
  ran += 1;
  const ok = Math.abs(r2(a) - r2(b)) < 0.011;
  if (!ok) failed += 1;
  console.log(`${ok ? "ok  " : "DIFF"} ${label}: owner ${r2(a)} admin ${r2(b)}`);
};

console.log(`Period ${from} – ${to}`);
for (const entity of ["ALL", "RYAN", "LADOLCE"]) {
  globalThis.__session = { user: { role: "super-admin", branch: "All", activeEntity: entity } };
  const ctx = { entity, actor: { name: "crosscheck" } };
  const run = (id, p) => runMetric(id, p, ctx).then((x) => x.value ?? x.data ?? x);
  const tag = (s) => `${entity} ${s}`;

  const [cb, sheet, flow, recon, accounts, pay, rec] = await Promise.all([
    run("finance.closeBookOverview", P), run("finance.balanceSheet", P), run("finance.cashFlow", P), run("finance.reconciliation", P), run("finance.accountsList", P),
    Promise.all(["rent", "employees", "other"].map((group) => run("finance.payableList", { group, pageSize: 1 }))), run("finance.receivableList", { pageSize: 1 }),
  ]);
  const [aPnl, aSheet, aFlow, aRecon, aRec, aPay, aAcc, aLiab, aAssets] = await Promise.all([
    admin("close-book/pnl", P), admin("close-book/balance-sheet", P), admin("close-book/cash-flow", P), admin("receipts-payments/reconciliation", P),
    admin("receipts/grouped", { level: "1", ...P }), admin("payments/grouped", { level: "1", ...P }), admin("close-book/accounts", {}),
    admin("close-book/overview", { side: "liabilities", to: addDays(todayISTKey(), 1) }), admin("close-book/overview", { side: "assets", to: addDays(todayISTKey(), 1) }),
  ]);
  eq(tag("P&L income"), cb.pnl.income, aPnl.income); eq(tag("P&L expense"), cb.pnl.expense, aPnl.expense); eq(tag("P&L profit"), cb.pnl.profit, aPnl.profit);
  eq(tag("cash flow receipts"), flow.receipts, aFlow.receipts); eq(tag("cash flow payments"), flow.payments, aFlow.payments);
  eq(tag("close-book overview receipts"), cb.cash.receipts, aFlow.receipts);
  eq(tag("balance sheet closing total"), sheet.grandTotal.closingBalance, aSheet.grandTotal.closingBalance);
  eq(tag("balance sheet accounts"), sheet.rows.length, aSheet.accounts.length);
  for (const a of aSheet.accounts) eq(tag(`balance sheet ${a.account} closing`), sheet.rows.find((r) => r.account === a.account)?.closingBalance, a.closingBalance);
  for (const k of ["opening", "closing", "contraNet", "suspenseNet", "borrowingNet", "advanceNet", "loanReceipts", "loanPayments"]) eq(tag(`reconciliation ${k}`), recon[k], aRecon[k]);
  eq(tag("reconciliation receipts"), recon.receipts, aRec.rows.reduce((s, x) => s + (x.movement || 0), 0));
  eq(tag("reconciliation payments"), recon.payments, aPay.rows.reduce((s, x) => s + (x.movement || 0), 0));
  for (const a of aAcc.rows) eq(tag(`${a.key} balance now`), accounts.rows.find((r) => r.account === a.key)?.balance, a.closing);
  for (const [i, key] of ["rent", "employees", "other"].entries()) eq(tag(`payables pending ${key} (net)`), pay[i].totals.net, aLiab.sections.find((s) => s.key === key)?.amount);
  eq(tag("receivables pending (net)"), rec.totals.net, aAssets.sections.find((s) => s.key === "receivables")?.amount);

  // Cash Book ledger: owner = admin; every row's running balance adds up; the last row's balance = closing.
  const ledgerAccount = entity === "LADOLCE" ? accounts.rows[0]?.account : "Cash Book";
  if (ledgerAccount) {
    const own = await run("finance.accountLedger", { ...P, account: ledgerAccount, pageSize: 200 });
    const first = await admin("close-book/ledger", { ...P, account: ledgerAccount, limit: "200" });
    eq(tag(`${ledgerAccount} ledger opening`), own.openingBalance, first.openingBalance);
    eq(tag(`${ledgerAccount} ledger closing`), own.closingBalance, first.closingBalance);
    eq(tag(`${ledgerAccount} closing = opening + in − out`), own.openingBalance + own.totalIn - own.totalOut, own.closingBalance);
    let bal = own.openingBalance, last = own.openingBalance, rows = 0, broken = 0;
    for (let page = 1, l = first; ; page += 1) {
      if (page > 1) l = await admin("close-book/ledger", { ...P, account: ledgerAccount, limit: "200", page: String(page) });
      for (const r of l.rows) { bal += r.signedAmount; rows += 1; if (Math.abs(r2(bal) - r.runningBalance) > 0.011) broken += 1; last = r.runningBalance; }
      if (page >= l.pagination.totalPages) break;
    }
    eq(tag(`${ledgerAccount} rows whose running balance doesn't add up (of ${rows})`), broken, 0);
    eq(tag(`${ledgerAccount} last running balance = closing`), rows ? last : own.openingBalance, own.closingBalance);
    const series = await run("finance.accountSeries", { ...P, account: ledgerAccount });
    eq(tag(`${ledgerAccount} chart: last day = closing`), series.rows.at(-1).balance, own.closingBalance);
    const dl = await countRows("finance.accountLedger", { ...P, account: ledgerAccount }, ctx);
    eq(tag(`${ledgerAccount} download rows = entries + opening + closing`), dl.count, own.movementCount + 2);
  }

  // Downloads = pages.
  const tx = await run("finance.transactions", { ...P, pageSize: 1 });
  eq(tag("transactions download rows"), (await countRows("finance.transactions", P, ctx)).count, tx.total);
  eq(tag("balance sheet download rows = accounts + total"), (await countRows("finance.balanceSheet", P, ctx)).count, sheet.rows.length + 1);
  eq(tag("vendors download rows"), (await countRows("finance.vendors", P, ctx)).count, (await run("finance.vendors", { ...P, pageSize: 1 })).total);
}
console.log(failed ? `${failed} of ${ran} checks differ` : `all ${ran} checks equal`);
await mongoose.disconnect();
process.exit(failed ? 1 : 0);
