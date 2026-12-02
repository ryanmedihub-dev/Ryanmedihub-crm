// Undo one migrate-entities.mjs --apply run from its before-image file.
// Run: node --env-file=.env scripts/entity/revert-migration.mjs scripts/entity/out/migration-<ts>.json
import fs from "node:fs";
import { MongoClient, ObjectId } from "mongodb";

const file = process.argv[2];
if (!file) { console.error("usage: revert-migration.mjs <migration-<ts>.json>"); process.exit(2); }
const undo = JSON.parse(fs.readFileSync(file, "utf8"), (k, v) =>
  typeof v === "string" && /^[0-9a-f]{24}$/.test(v) && (k === "_id" || k === "" || /Id$/.test(k)) ? new ObjectId(v) : v);
const revive = (doc) => JSON.parse(JSON.stringify(doc), (k, v) =>
  typeof v === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(v) ? new Date(v) : v);

const client = new MongoClient(process.env.MONGODB_URI);
await client.connect();
const db = client.db();
const setOrUnset = (entity) => (entity === null ? { $unset: { entity: "" } } : { $set: { entity } });

for (const u of undo.users) await db.collection("users").updateOne({ _id: new ObjectId(String(u._id)) }, setOrUnset(u.entity));
for (const m of undo.masterdatas) await db.collection("masterdatas").updateOne({ _id: new ObjectId(String(m._id)) }, setOrUnset(m.entity));
const AP = db.collection("accountperiods");
for (const id of undo.insertedPeriods) await AP.deleteOne({ _id: new ObjectId(String(id)) });
// restore the old indexes before re-writing period rows, then drop the ones the run created
for (const i of undo.indexes.dropped) await AP.createIndex(i.key, { name: i.name, ...(i.unique ? { unique: true } : {}) });
for (const { before } of undo.accountperiods) {
  const doc = revive(before);
  doc._id = new ObjectId(String(before._id));
  await AP.replaceOne({ _id: doc._id }, doc);
}
for (const name of undo.indexes.created) await AP.dropIndex(name).catch(() => {});

console.log(`Reverted: ${undo.users.length} users, ${undo.masterdatas.length} master-data rows, ${undo.accountperiods.length} periods restored, ${undo.insertedPeriods.length} twins removed, indexes restored.`);
await client.close();
