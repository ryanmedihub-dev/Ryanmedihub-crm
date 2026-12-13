// HR admin consistency checks. Read-only: every Mongoose write is blocked for this process.
// Run: npm run check:hr-admin   (needs MONGODB_URI in .env). Exit code 1 if any check that should be 0 isn't.
import mongoose from "mongoose";

const blocked = () => { throw new Error("WRITE BLOCKED IN hr-admin smoke-check"); };
for (const m of ["create", "insertMany", "updateOne", "updateMany", "findOneAndUpdate", "findByIdAndUpdate", "deleteOne", "deleteMany", "findByIdAndDelete", "findOneAndDelete", "bulkWrite", "replaceOne"]) mongoose.Model[m] = blocked;
mongoose.Model.prototype.save = blocked;

await mongoose.connect(process.env.MONGODB_URI);
const { default: Onboarding } = await import("@/models/Onboarding");
const { default: Employee } = await import("@/models/Employee");
const { default: OfferLetter } = await import("@/models/OfferLetter");
const { documentsComplete } = await import("@/constants/hrDocuments");

let failed = 0;
const check = (label, rows, show = (r) => String(r._id)) => {
  const ok = rows.length === 0;
  if (!ok) failed++;
  console.log(`${ok ? "OK  " : "FAIL"} ${label}: ${rows.length}`);
  for (const r of rows.slice(0, 10)) console.log(`       ${show(r)}`);
};

// 1. Onboardings by status
const byStatus = await Onboarding.aggregate([{ $group: { _id: "$status", n: { $sum: 1 } } }, { $sort: { _id: 1 } }]);
console.log("Onboardings by status");
for (const s of byStatus) console.log(`  ${String(s._id).padEnd(18)} ${s.n}`);
console.log("");

const obs = await Onboarding.find({}).select("status documents.required documents.status employee details.name").lean();
const complete = new Map(obs.map((o) => [String(o._id), documentsComplete(o.documents)]));

// 2. Status disagrees with documents (only the two document-driven statuses are recomputed)
check(
  "Onboardings whose status disagrees with their documents",
  obs.filter((o) => (o.status === "DOCS_PENDING" && complete.get(String(o._id))) || (o.status === "DOCS_SUBMITTED" && !complete.get(String(o._id)))),
  (o) => `${o._id} ${o.details?.name || ""} status=${o.status}`,
);

// 3. Employee.documentsComplete flag vs its onboarding
const linked = await Employee.find({ onboarding: { $ne: null }, mergedInto: null }).select("name onboarding documentsComplete").lean();
check(
  "Employees whose documentsComplete flag disagrees with their onboarding",
  linked.filter((e) => complete.has(String(e.onboarding)) && !!e.documentsComplete !== complete.get(String(e.onboarding))),
  (e) => `${e._id} ${e.name} flag=${!!e.documentsComplete}`,
);
check("Employees linked to an onboarding that doesn't exist", linked.filter((e) => !complete.has(String(e.onboarding))), (e) => `${e._id} ${e.name}`);

// 4. Duplicate employee IDs (case-insensitive, non-merged)
const dupIds = await Employee.aggregate([
  { $match: { mergedInto: null, employeeId: { $nin: [null, ""] } } },
  { $group: { _id: { $toLower: "$employeeId" }, n: { $sum: 1 }, names: { $push: "$name" } } },
  { $match: { n: { $gt: 1 } } },
]);
check("Duplicate employee IDs", dupIds, (d) => `${d._id}: ${d.names.join(", ")}`);

// 5. Overrides without a reason
const noReason = await OfferLetter.find({ override: true, $or: [{ overrideReason: null }, { overrideReason: "" }] }).select("employee version").lean();
check("Override offer letters without a reason", noReason, (l) => `${l._id} employee=${l.employee} v${l.version}`);

// 6. More than one ISSUED letter per employee
const multi = await OfferLetter.aggregate([
  { $match: { status: "ISSUED" } },
  { $group: { _id: "$employee", n: { $sum: 1 } } },
  { $match: { n: { $gt: 1 } } },
]);
check("Employees with more than one ISSUED offer letter", multi, (m) => `employee=${m._id} issued=${m.n}`);

await mongoose.disconnect();
console.log(failed ? `\n${failed} check(s) failed` : "\nAll checks passed");
process.exit(failed ? 1 : 0);
