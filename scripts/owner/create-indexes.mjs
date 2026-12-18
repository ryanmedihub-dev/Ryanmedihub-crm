// Fixes 02 phase 5.3: create the owner-panel indexes on the live DB. Never drops anything.
//   node --env-file=.env scripts/owner/create-indexes.mjs           (dry run: what's missing)
//   node --env-file=.env scripts/owner/create-indexes.mjs --apply   (createIndex, prints build time)
// The same indexes are declared in the schemas (src/models). Shared Atlas tier: builds run one at a time.
const { default: mongoose } = await import("mongoose");
const apply = process.argv.includes("--apply");
const WANTED = [
  { coll: "transactions", key: { procedure: 1, date: -1 }, why: "surgery.kpis PRP/GFC sessions by period" },
];
await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 20000 });
const db = mongoose.connection.db;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
for (const { coll, key, why } of WANTED) {
  const have = (await db.collection(coll).indexes()).some((i) => same(i.key, key));
  if (have) { console.log(`ok       ${coll} ${JSON.stringify(key)}`); continue; }
  if (!apply) { console.log(`missing  ${coll} ${JSON.stringify(key)}  (${why})`); continue; }
  const t = Date.now();
  const name = await db.collection(coll).createIndex(key);
  console.log(`created  ${coll} ${name} in ${Date.now() - t} ms`);
}
if (!apply) console.log("\nDry run. Add --apply to create.");
await mongoose.disconnect();
