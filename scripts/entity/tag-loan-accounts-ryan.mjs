// One-off: tag the Bajaj Loan / Fibe Loan ACCOUNT master-data rows as RYAN (were SHARED).
// DRY RUN by default. Writes only MasterData.entity (+ a log line on the row).
//
//   Dry run: node --env-file=.env --import ./scripts/entity/alias-loader.mjs scripts/entity/tag-loan-accounts-ryan.mjs
//   Apply:   … tag-loan-accounts-ryan.mjs --apply
//   Undo:    … tag-loan-accounts-ryan.mjs --undo scripts/entity/out/tag-loans-ryan-<ts>.json
//
// Why a script: PATCH /api/master-data/[id] refuses an entity change while the other books'
// branches use the account (Mumbai rows on Bajaj / Fibe), and that guardrail stays as it is for
// every other account. La Dolce entries may keep using these two (entities.js
// LADOLCE_USABLE_RYAN_ACCOUNTS); their Mumbai money becomes the inter-company line.
// Master data is cached for 60 s per server instance, so the change shows within a minute.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import mongoose from "mongoose";

const args = process.argv.slice(2);
const APPLY = args.includes("--apply");
const UNDO = args.includes("--undo") ? args[args.indexOf("--undo") + 1] : null;
const TARGET = "RYAN";
const by = { name: "tag-loan-accounts-ryan.mjs", email: "script@local" };
const out = (s = "") => console.log(s);

await mongoose.connect(process.env.MONGODB_URI, { autoIndex: false });
const md = mongoose.connection.db.collection("masterdatas");
const { LADOLCE_USABLE_RYAN_ACCOUNTS: ACCOUNTS, LADOLCE_BRANCHES } = await import("@/lib/entities");

if (UNDO) {
  const before = JSON.parse(fs.readFileSync(UNDO, "utf8"));
  out(`# Undo ${UNDO} — ${before.rows.length} row(s)`);
  for (const r of before.rows) {
    const res = await md.updateOne(
      { _id: new mongoose.Types.ObjectId(r._id), entity: TARGET },
      {
        $set: { entity: r.entity },
        $push: { log: { action: "Note Added", note: `entity ${TARGET} → ${r.entity ?? "(default)"} (undo ${path.basename(UNDO)})`, performedBy: by, performedAt: new Date() } },
      },
    );
    out(`  ${r.value}: ${res.modifiedCount ? `restored to ${r.entity ?? "(default)"}` : "unchanged (entity is no longer RYAN — left alone)"}`);
  }
  await mongoose.disconnect();
  process.exit(0);
}

const takenAt = new Date().toISOString();
out(`# Tag Bajaj / Fibe as Ryan accounts — ${APPLY ? "APPLY" : "DRY RUN (nothing is written)"} — ${takenAt}`);
out(`db: ${mongoose.connection.db.databaseName}\n`);

const rows = await md.find({ kind: "ACCOUNT", value: { $in: ACCOUNTS } }).toArray();
const missing = ACCOUNTS.filter((a) => !rows.some((r) => r.value === a));
if (missing.length) out(`  ! no master-data row for: ${missing.join(", ")} (the ACCOUNT_ENTITY constant already says RYAN)`);

const plan = rows.filter((r) => r.entity !== TARGET);
out("## Master data ACCOUNT rows");
for (const r of rows) {
  out(`  ${r.value.padEnd(12)} entity ${String(r.entity ?? "(none)").padEnd(7)} → ${TARGET}${plan.includes(r) ? "" : "  (already)"}   active: ${r.isActive !== false}`);
}

// What the guardrail sees — and what keeps working: Mumbai rows on these accounts.
out("\n## Mumbai (La Dolce) rows on these accounts — they stay where they are");
const db = mongoose.connection.db;
const mumbai = { branch: { $in: LADOLCE_BRANCHES } };
for (const [coll, field] of [["transactions", "furtherMode"], ["accounttransfers", "fromAccount"], ["accounttransfers", "toAccount"], ["suspenseentries", "account"], ["borrowings", "account"], ["advances", "account"]]) {
  const n = await db.collection(coll).countDocuments({ ...mumbai, [field]: { $in: ACCOUNTS } });
  if (n) out(`  ${`${coll}.${field}`.padEnd(28)} ${n}`);
}
const { warmup } = await import("@/lib/masterData");
await warmup();
const { getInterCompanyDue } = await import("@/lib/interCompany");
const due = await getInterCompanyDue({ to: takenAt });
out(`\n## Inter-company as of now: ₹${due.amount.toLocaleString("en-IN")} over ${due.count} Mumbai rows`);
out("  La Dolce books: asset  \"Due from Ryan (Bajaj/Fibe)\"");
out("  Ryan books:     liability \"Due to La Dolce (Bajaj/Fibe)\"   (Combined: nets to 0)");

out("\n## After the change");
out("  • Ryan + Combined: Bajaj / Fibe balance, ledger and close book include every branch's rows.");
out("  • La Dolce: no Bajaj / Fibe in balances, close book, loan tile; Mumbai entries may still choose them.");
out("  • Period lock: Bajaj / Fibe rows of any branch follow Ryan's closed periods.");

if (!APPLY) {
  out(`\nDRY RUN — ${plan.length} row(s) would change. Re-run with --apply.`);
  await mongoose.disconnect();
  process.exit(0);
}

const HERE = path.dirname(fileURLToPath(import.meta.url));
fs.mkdirSync(path.join(HERE, "out"), { recursive: true });
const file = path.join(HERE, "out", `tag-loans-ryan-${takenAt.replace(/[:.]/g, "-")}.json`);
fs.writeFileSync(file, JSON.stringify({ takenAt, rows: plan.map((r) => ({ _id: String(r._id), value: r.value, entity: r.entity ?? null })) }, null, 1));
out(`\nbefore-image: ${file}`);
for (const r of plan) {
  const res = await md.updateOne(
    { _id: r._id, entity: r.entity ?? null },
    {
      $set: { entity: TARGET },
      $push: { log: { action: "Note Added", note: `entity ${r.entity ?? "(default)"} → ${TARGET} (Ryan account; La Dolce entries may still use it)`, performedBy: by, performedAt: new Date() } },
    },
  );
  out(`  ${r.value}: ${res.modifiedCount ? `→ ${TARGET}` : "NOT changed (entity changed since the read — re-run)"}`);
}
await mongoose.disconnect();
out("\nDone. Visible on every server within ~60 s (master-data cache).");
