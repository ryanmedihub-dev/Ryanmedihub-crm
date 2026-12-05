// Phase 6 (La Dolce entity separation) — migration. DRY RUN by default.
//
//   Dry run:  node --env-file=.env --import ./scripts/entity/alias-loader.mjs scripts/entity/migrate-entities.mjs
//   Apply:    … migrate-entities.mjs --apply --backup-confirmed
//   Undo:     node --env-file=.env scripts/entity/revert-migration.mjs scripts/entity/out/migration-<ts>.json
//
// Finance documents need no migration (their entity comes from `branch`). This only sets
// User.entity, MasterData.entity (ACCOUNT / PAYMENT_METHOD) and AccountPeriod.entity, swaps the
// AccountPeriod unique index, and twins closed shared-account periods into La Dolce's books.
// Idempotent: it only touches documents whose entity is still missing.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import mongoose from "mongoose";

const args = process.argv.slice(2);
const APPLY = args.includes("--apply");
if (APPLY && !args.includes("--backup-confirmed")) {
  console.error(
    "Refusing to --apply without --backup-confirmed. Take a backup first:\n\n" +
      '  mongodump --uri="$MONGODB_URI" --out=backup-before-ladolce-$(date +%F)\n\n' +
      "then re-run with --apply --backup-confirmed.",
  );
  process.exit(2);
}

await mongoose.connect(process.env.MONGODB_URI, { autoIndex: false });
const db = mongoose.connection.db;
const { defaultEntityFor, isMultiEntityRole, accountEntityTag, methodEntityTag, entityOfBranch, LADOLCE_BRANCHES } = await import("@/lib/entities");
const { computePeriodFigures } = await import("@/lib/accountPeriods");
const { warmup } = await import("@/lib/masterData");
await warmup();

const HERE = path.dirname(fileURLToPath(import.meta.url));
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const undo = { takenAt: new Date().toISOString(), users: [], masterdatas: [], accountperiods: [], insertedPeriods: [], indexes: { dropped: [], created: [] } };
const out = (s = "") => console.log(s);
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
out(`# La Dolce migration — ${APPLY ? "APPLY" : "DRY RUN (nothing is written)"} — ${undo.takenAt}`);
out(`db: ${db.databaseName}\n`);

// ── 1. Users ──────────────────────────────────────────────────────────────
const users = await db.collection("users").find({}, { projection: { name: 1, email: 1, role: 1, branch: 1, entity: 1 } }).toArray();
const userPlan = [];
for (const u of users) {
  const target = isMultiEntityRole(u.role) ? "ALL" : u.entity || defaultEntityFor({ role: u.role, branch: u.branch });
  if (u.entity !== target) userPlan.push({ u, target });
}
out(`## Users: ${userPlan.length} of ${users.length} get an entity`);
const counts = userPlan.reduce((m, p) => ({ ...m, [p.target]: (m[p.target] || 0) + 1 }), {});
out(`  ${Object.entries(counts).map(([k, v]) => `${k}: ${v}`).join(", ") || "nothing to do"}`);
out("  Users who become LADOLCE (confirm the La Dolce team; others are set later in manage-users):");
for (const { u, target } of userPlan.filter((p) => p.target === "LADOLCE")) out(`    - ${u.name} (${u.role}, ${u.branch})`);
if (APPLY) {
  for (const { u, target } of userPlan) {
    undo.users.push({ _id: u._id, entity: u.entity ?? null });
    await db.collection("users").updateOne({ _id: u._id }, { $set: { entity: target } });
  }
}

// ── 2. Master data ACCOUNT / PAYMENT_METHOD ───────────────────────────────
const mdRows = await db.collection("masterdatas").find({ kind: { $in: ["ACCOUNT", "PAYMENT_METHOD"] } }).toArray();
const mdPlan = mdRows
  .filter((r) => !r.entity)
  .map((r) => ({ r, target: r.kind === "ACCOUNT" ? accountEntityTag(r.value, null) : methodEntityTag(r.value, null) }));
out(`\n## Master data: ${mdPlan.length} account / method rows get an entity`);
for (const { r, target } of mdPlan) out(`  - ${r.kind.padEnd(14)} ${r.value.padEnd(34)} → ${target}`);
if (APPLY) {
  for (const { r, target } of mdPlan) {
    undo.masterdatas.push({ _id: r._id, entity: r.entity ?? null });
    await db.collection("masterdatas").updateOne({ _id: r._id }, { $set: { entity: target } });
  }
}
const accountTag = Object.fromEntries(mdRows.filter((r) => r.kind === "ACCOUNT").map((r) => [r.value, r.entity || accountEntityTag(r.value, null)]));
const tagOf = (account) => accountTag[account] || accountEntityTag(account, null);

out("\n### Accounts vs the branches using them (mis-routed rows are listed, never moved)");
const use = await db.collection("transactions").aggregate([
  { $match: { furtherMode: { $nin: [null, ""] } } },
  { $group: { _id: { account: "$furtherMode", ld: { $in: ["$branch", LADOLCE_BRANCHES] } }, n: { $sum: 1 }, sum: { $sum: "$amount" } } },
]).toArray();
for (const g of use) {
  const tag = tagOf(g._id.account);
  const wrong = (tag === "RYAN" && g._id.ld) || (tag === "LADOLCE" && !g._id.ld);
  if (wrong) out(`  ! ${g._id.account} (${tag}) has ${g.n} ${g._id.ld ? "Mumbai" : "non-Mumbai"} transactions, ₹${r2(g.sum)}`);
}

// ── 3. AccountPeriod ──────────────────────────────────────────────────────
const AP = db.collection("accountperiods");
const periods = await AP.find({}).toArray();
const isSeed = (p) => +new Date(p.periodStart) === +new Date(p.periodEnd);
const periodEntity = (p) => (p.branch ? entityOfBranch(p.branch) : tagOf(p.account) === "LADOLCE" ? "LADOLCE" : "RYAN");
const apPlan = periods.filter((p) => !p.entity).map((p) => ({ p, target: periodEntity(p) }));
out(`\n## AccountPeriod: ${periods.length} rows, ${apPlan.length} get an entity`);
for (const { p, target } of apPlan) out(`  - ${p.account} / ${p.branch ?? "(company)"} ${new Date(p.periodStart).toISOString().slice(0, 10)}–${new Date(p.periodEnd).toISOString().slice(0, 10)}${isSeed(p) ? " (opening seed)" : ""} → ${target}`);
if (APPLY) {
  for (const { p, target } of apPlan) {
    undo.accountperiods.push({ before: p });
    await AP.updateOne({ _id: p._id }, { $set: { entity: target } });
  }
}

// index swap (before any twin insert, or the old unique index collides)
const OLD = [
  { name: "account_1_branch_1_periodStart_1_periodEnd_1", key: { account: 1, branch: 1, periodStart: 1, periodEnd: 1 }, unique: true },
  { name: "account_1_branch_1_isClosed_1_periodEnd_-1", key: { account: 1, branch: 1, isClosed: 1, periodEnd: -1 } },
];
const NEW = [
  { name: "account_1_entity_1_branch_1_periodStart_1_periodEnd_1", key: { account: 1, entity: 1, branch: 1, periodStart: 1, periodEnd: 1 }, unique: true },
  { name: "account_1_entity_1_branch_1_isClosed_1_periodEnd_-1", key: { account: 1, entity: 1, branch: 1, isClosed: 1, periodEnd: -1 } },
];
const existing = new Set((await AP.indexes()).map((i) => i.name));
const toDrop = OLD.filter((i) => existing.has(i.name));
const toCreate = NEW.filter((i) => !existing.has(i.name));
out(`\n### Index swap: drop [${toDrop.map((i) => i.name).join(", ") || "—"}], create [${toCreate.map((i) => i.name).join(", ") || "— (already present)"}]`);
if (APPLY) {
  for (const i of toCreate) {
    await AP.createIndex(i.key, { name: i.name, ...(i.unique ? { unique: true } : {}) });
    undo.indexes.created.push(i.name);
  }
  for (const i of toDrop) {
    await AP.dropIndex(i.name);
    undo.indexes.dropped.push(i);
  }
}

// closed company-level periods on SHARED accounts → twin into La Dolce's books
const shared = (p) => tagOf(p.account) === "SHARED";
const closedShared = periods.filter((p) => p.isClosed && !p.branch && !isSeed(p) && shared(p));
out(`\n### Closed shared-account periods to twin into La Dolce: ${closedShared.length}`);
for (const p of closedShared) {
  const twin = await AP.findOne({ account: p.account, entity: "LADOLCE", branch: null, periodStart: p.periodStart, periodEnd: p.periodEnd });
  const ld = await computePeriodFigures(p.account, p.periodStart, p.periodEnd, null, "LADOLCE");
  const ry = await computePeriodFigures(p.account, p.periodStart, p.periodEnd, null, "RYAN");
  out(`  - ${p.account} ${new Date(p.periodStart).toISOString().slice(0, 10)}–${new Date(p.periodEnd).toISOString().slice(0, 10)}: RYAN closing ${r2(p.closingBalance)} → ${ry.closingBalance}; LADOLCE ${twin ? "already exists" : `new, closing ${ld.closingBalance}`}`);
  if (APPLY) {
    if (!undo.accountperiods.some((x) => String(x.before._id) === String(p._id))) undo.accountperiods.push({ before: p });
    await AP.updateOne({ _id: p._id }, { $set: { ...ry, entity: "RYAN" } });
    if (!twin) {
      const { _id, log, createdAt, updatedAt, ...rest } = p;
      const res = await AP.insertOne({
        ...rest, ...ld, entity: "LADOLCE", createdAt: new Date(), updatedAt: new Date(),
        log: [{ action: "Closed", reason: "Twinned into La Dolce books by the entity migration", newClosingBalance: ld.closingBalance, performedBy: { name: "entity migration" }, performedAt: new Date() }],
      });
      undo.insertedPeriods.push(res.insertedId);
    }
  }
}

out("\n### Opening seeds on SHARED accounts (stay on Ryan; La Dolce sets its own via Close Book → Opening balances)");
for (const p of periods.filter((x) => isSeed(x) && shared(x))) out(`  - ${p.account} / ${p.branch ?? "(company)"} ${new Date(p.periodEnd).toISOString().slice(0, 10)} ₹${r2(p.closingBalance)}`);

out("\n### Closed non-shared periods whose stored figures change when recomputed for RYAN (mis-routed Mumbai rows)");
for (const p of periods.filter((x) => x.isClosed && !x.branch && !isSeed(x) && !shared(x))) {
  const books = periodEntity(p);
  const f = await computePeriodFigures(p.account, p.periodStart, p.periodEnd, null, books);
  if (r2(f.closingBalance) !== r2(p.closingBalance)) {
    out(`  - ${p.account} (${books}) closing ${r2(p.closingBalance)} → ${f.closingBalance}`);
    if (APPLY) {
      if (!undo.accountperiods.some((x) => String(x.before._id) === String(p._id))) undo.accountperiods.push({ before: p });
      await AP.updateOne({ _id: p._id }, { $set: f });
    }
  }
}

out("\n## Redis: deploy with CACHE_VERSION=v2 (or unset — the code default is v2). Old ryan:v1:* keys simply stop matching; flush them optionally.");

if (APPLY) {
  fs.mkdirSync(path.join(HERE, "out"), { recursive: true });
  const file = path.join(HERE, "out", `migration-${stamp}.json`);
  fs.writeFileSync(file, JSON.stringify(undo, null, 1));
  out(`\nApplied. Before-images: ${file}\nUndo: node --env-file=.env scripts/entity/revert-migration.mjs "${file}"`);
} else {
  out("\nDry run only — nothing was written. Apply with --apply --backup-confirmed after a mongodump.");
}
await mongoose.disconnect();
