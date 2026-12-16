// Read-only. Patients whose stored payments.amountReceived differs from the sum of their linked
// revenue transactions (fix pack 2026-12, issue 7: transplant create floored the transaction
// amount but added the unfloored one to the patient).
//
// node --env-file=.env --import ./scripts/entity/alias-loader.mjs scripts/reports/patient-amount-drift.mjs
//
// Uses the raw driver, not the Mongoose models, so it can't build indexes or fire hooks.
import { MongoClient } from "mongodb";

const client = new MongoClient(process.env.MONGODB_URI, { readPreference: "secondaryPreferred" });
const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

try {
  await client.connect();
  const db = client.db();
  const rows = await db.collection("patients").aggregate([
    { $match: { "payments.transactions.0": { $exists: true } } },
    { $lookup: {
      from: "transactions",
      localField: "payments.transactions",
      foreignField: "_id",
      pipeline: [{ $project: { amount: 1, costType: 1, transactionCategory: 1 } }],
      as: "txns",
    } },
    { $match: { "txns.transactionCategory": "TRANSPLANT" } },
    { $project: {
      name: "$personal.name",
      branch: "$personal.branch",
      received: { $ifNull: ["$payments.amountReceived", 0] },
      linked: { $sum: { $map: {
        input: { $filter: { input: "$txns", cond: { $eq: ["$$this.costType", "Revenue"] } } },
        in: { $ifNull: ["$$this.amount", 0] },
      } } },
    } },
  ]).toArray();

  const drifted = rows
    .map((r) => ({ ...r, diff: round2(r.received - r.linked) }))
    .filter((r) => r.diff !== 0);
  const fraction = drifted.filter((r) => Math.abs(r.diff) < 1);
  const larger = drifted.length - fraction.length;

  console.log(`Patients with a transplant transaction: ${rows.length}`);
  console.log(`Fraction-only drift (0 < |diff| < 1, this bug): ${fraction.length}`);
  if (fraction.length) {
    console.table(fraction.map((r) => ({
      patientId: String(r._id), name: r.name, branch: r.branch,
      amountReceived: r.received, linkedRevenue: round2(r.linked), diff: r.diff,
    })));
  }
  console.log(`Larger differences (probably imports, reported only): ${larger}`);
} finally {
  await client.close();
}
