// ===========================================================================
// scripts/check-deleted-settlements.mjs   —   READ-ONLY (DB mein kuch nahi likhta)
//
// Check: collab sheet script ("Collab Sheet Import") ne rebuild ke waqt koi
// asli purana CollabSettlement delete kiya tha? Agar haan, kya rollback ne
// use wapas lagaya?
//
// RUN (project root se):
//   node --env-file=.env scripts/check-deleted-settlements.mjs
// ===========================================================================

import mongoose from "mongoose";

const uri = process.env.MONGODB_URI;
if (!uri) {
  console.error("MONGODB_URI set nahi. Aise chalao: node --env-file=.env scripts/check-deleted-settlements.mjs");
  process.exit(1);
}

const fmt = (d) => (d ? new Date(d).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" }) : "—");
const rupee = (n) => `₹${Number(n || 0).toLocaleString("en-IN")}`;

try {
  await mongoose.connect(uri);
  const db = mongoose.connection.db;
  console.log(`\nREAD-ONLY check · Database: ${db.databaseName}\n`);

  const logs = await db
    .collection("deletelogs")
    .find({ entityType: "CollabSettlement", "deletedBy.name": "Collab Sheet Import" })
    .sort({ createdAt: 1 })
    .toArray();

  if (!logs.length) {
    console.log("✔ Script ne koi purana settlement delete NAHI kiya tha.");
    console.log("✔ Cash book poora 30 Nov se pehle jaisa hai — kuch karna baaki nahi.\n");
  } else {
    console.log(`⚠ Script ne ${logs.length} purane settlement delete kiye the:\n`);
    let i = 0;
    for (const lg of logs) {
      const d = lg.entityDetails || {};
      const caseIds = (d.coveredCases || []).map((c) => String(c.case));
      // Rollback ne wapas lagaya? (rollback ke restore pe remarks mein "[ROLLBACK] wapas lagaya")
      const back = await db.collection("collabsettlements").findOne({
        direction: d.direction,
        amount: d.amount,
        remarks: /\[ROLLBACK\] wapas/,
      });
      const cases = caseIds.length
        ? await db.collection("collabcases").find({ _id: { $in: caseIds.map((x) => new mongoose.Types.ObjectId(x)) } }).project({ patient: 1 }).toArray()
        : [];
      const pids = cases.map((c) => c.patient).filter(Boolean);
      const patients = pids.length ? await db.collection("patients").find({ _id: { $in: pids } }).project({ "personal.name": 1, "personal.phone": 1 }).toArray() : [];
      const who = patients.map((p) => `${p.personal?.name || "?"} (${p.personal?.phone || ""})`).join(", ") || "?";
      i++;
      console.log(
        `${String(i).padStart(2)}. ${d.direction === "WE_PAID" ? "Humne diya (WE_PAID)  " : "Clinic ne diya (THEY_PAID)"} ${rupee(d.amount).padEnd(10)} · ${fmt(d.date)} · ${d.clinic} · mode ${d.mode || "?"} · ${who}` +
          `\n    ${back ? "✔ Rollback ne wapas laga diya" : "✖ Wapas NAHI laga — cash book mein ye entry missing hai"}`,
      );
    }
    console.log("\nYe output Claude ko bhej do, aur batao ye settlements kis account (HDFC / ICICI / ...) se hue the.\n");
  }
} catch (err) {
  console.error(err);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
