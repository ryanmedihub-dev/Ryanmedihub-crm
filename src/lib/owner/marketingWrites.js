// The owner panel's only writes (part 07): ad campaigns, daily ad spend, campaign lead uploads.
// Every route that calls these uses ownerRoute({ write: true }), which clears the owner cache.
import mongoose from "mongoose";
import AdCampaign from "@/models/AdCampaign";
import AdSpend from "@/models/AdSpend";
import CampaignLead from "@/models/CampaignLead";
import Patient from "@/models/Patient";
import UploadBatch from "@/models/UploadBatch";
import { ALL_BRANCHES } from "@/lib/branches";
import { isDayKey, toUtcRange } from "@/lib/owner/periods";
import { MAX_LEAD_ROWS, checkLeadRows, planSpend } from "@/lib/owner/marketing";
import { OwnerParamError } from "@/lib/owner/params";

const STATUSES = ["Active", "Paused", "Ended"];
const PLATFORMS = ["Meta", "Google"];
const fail = (message, status = 400) => { throw new OwnerParamError(message, status); };
const oid = (v, what) => (mongoose.isValidObjectId(v) ? new mongoose.Types.ObjectId(v) : fail(`${what} not found`, 404));
const num = (v, what, { int = false } = {}) => {
  if (v === "" || v === null || v === undefined) return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || (int && !Number.isInteger(n))) fail(`${what} must be a ${int ? "whole " : ""}number of 0 or more`);
  return n;
};
const day = (v) => {
  if (!v) return null;
  const s = String(v).slice(0, 10);
  return isDayKey(s) ? new Date(`${s}T00:00:00+05:30`) : fail("Dates must be YYYY-MM-DD");
};

// ── Campaigns ──
export async function listCampaigns() {
  const [campaigns, spend, leads] = await Promise.all([
    AdCampaign.find().sort({ status: 1, name: 1 }).lean(),
    AdSpend.aggregate([{ $group: { _id: "$campaignId", amount: { $sum: "$amount" }, days: { $sum: 1 } } }]),
    CampaignLead.aggregate([{ $group: { _id: "$campaign", count: { $sum: 1 } } }]),
  ]);
  const s = new Map(spend.map((r) => [String(r._id), r])), l = new Map(leads.map((r) => [String(r._id), r.count]));
  return campaigns.map((c) => ({ ...c, id: String(c._id), _id: undefined, totalSpend: s.get(String(c._id))?.amount || 0, spendDays: s.get(String(c._id))?.days || 0, totalLeads: l.get(String(c._id)) || 0 }));
}

function campaignFields(b, partial) {
  const out = {};
  const has = (k) => b[k] !== undefined;
  if (!partial || has("name")) {
    const name = String(b.name || "").trim().slice(0, 150);
    if (!name) fail("Name is required");
    out.name = name; out.nameKey = name.toLowerCase();
  }
  if (!partial || has("platform")) out.platform = PLATFORMS.includes(b.platform) ? b.platform : fail("Platform must be Meta or Google");
  if (!partial || has("branch")) out.branch = ALL_BRANCHES.includes(b.branch) ? b.branch : fail("Pick a branch");
  if (has("status")) out.status = STATUSES.includes(b.status) ? b.status : fail("Status must be Active, Paused or Ended");
  for (const k of ["objective", "platformCampaignId", "notes"]) if (has(k)) out[k] = String(b[k] || "").trim().slice(0, k === "notes" ? 2000 : 200);
  if (has("dailyBudget")) out.dailyBudget = num(b.dailyBudget, "Daily budget") ?? 0;
  for (const k of ["targetAgeMin", "targetAgeMax"]) if (has(k)) out[k] = num(b[k], "Target age", { int: true });
  if (has("targetGender")) out.targetGender = ["All", "Male", "Female"].includes(b.targetGender) ? b.targetGender : "All";
  if (has("targetLocations")) out.targetLocations = (Array.isArray(b.targetLocations) ? b.targetLocations : String(b.targetLocations || "").split(",")).map((x) => String(x).trim()).filter(Boolean).slice(0, 50);
  for (const k of ["startDate", "endDate"]) if (has(k)) out[k] = day(b[k]);
  if (out.startDate && out.endDate && out.endDate < out.startDate) fail("End date is before the start date");
  return out;
}
const duplicateName = (err) => (err?.code === 11000 ? fail("A campaign with this name already exists on this platform", 409) : Promise.reject(err));

export async function createCampaign(body, actor) {
  const doc = await AdCampaign.create({ ...campaignFields(body, false), createdBy: actor, updatedBy: actor }).catch(duplicateName);
  return { id: String(doc._id) };
}
export async function updateCampaign(campaignId, body, actor) {
  const doc = await AdCampaign.findByIdAndUpdate(oid(campaignId, "Campaign"), { $set: { ...campaignFields(body, true), updatedBy: actor } }, { new: true, runValidators: true }).catch(duplicateName);
  if (!doc) fail("Campaign not found", 404);
  return { id: String(doc._id) };
}
// Only a campaign with no spend and no leads can be deleted; otherwise it is ended.
export async function deleteCampaign(campaignId) {
  const _id = oid(campaignId, "Campaign");
  const [spend, leads] = await Promise.all([AdSpend.exists({ campaignId: _id }), CampaignLead.exists({ campaign: _id })]);
  if (spend || leads) fail("This campaign has spend or leads. End it instead.", 409);
  const res = await AdCampaign.deleteOne({ _id });
  if (!res.deletedCount) fail("Campaign not found", 404);
  return { deleted: true };
}

// ── Daily spend ──
const dayRange = (key) => { const { start, end } = toUtcRange({ from: key, to: key }); return { $gte: start, $lt: end }; };
export async function spendDay(key) {
  if (!isDayKey(key)) fail("Pick a date");
  const rows = await AdSpend.find({ date: dayRange(key) }).lean();
  const ids = new Set(rows.map((r) => String(r.campaignId)));
  const campaigns = await AdCampaign.find({ $or: [{ status: "Active" }, { _id: { $in: [...ids].filter(mongoose.isValidObjectId) } }] }).sort({ platform: 1, name: 1 }).lean();
  const byCampaign = new Map(rows.map((r) => [String(r.campaignId), r]));
  return {
    date: key,
    rows: campaigns.map((c) => ({ campaignId: String(c._id), name: c.name, platform: c.platform, branch: c.branch, status: c.status, dailyBudget: c.dailyBudget || 0, amount: byCampaign.get(String(c._id))?.amount ?? null, clicks: byCampaign.get(String(c._id))?.clicks ?? null })),
  };
}
export async function saveSpendDay(key, entries, actor) {
  if (!isDayKey(key)) fail("Pick a date");
  if (key > new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10)) fail("Spend can't be entered for a future date");
  if (!Array.isArray(entries) || entries.length > 500) fail("Nothing to save");
  const clean = entries.map((e) => ({ campaignId: String(oid(e.campaignId, "Campaign")), amount: num(e.amount, "Amount"), clicks: num(e.clicks, "Clicks", { int: true }) }));
  const campaigns = new Map((await AdCampaign.find({ _id: { $in: clean.map((e) => e.campaignId) } }).lean()).map((c) => [String(c._id), c]));
  if (campaigns.size !== new Set(clean.map((e) => e.campaignId)).size) fail("A campaign was not found", 404);
  const existing = await AdSpend.find({ date: dayRange(key), campaignId: { $in: clean.map((e) => e.campaignId) } }).select("campaignId").lean();
  const { updates, inserts, removes } = planSpend(existing, clean.map((e) => ({ ...e, amount: e.amount ?? "" })));
  const fields = (e) => { const c = campaigns.get(e.campaignId); return { amount: e.amount, clicks: e.clicks, branch: c.branch, platform: c.platform, campaignName: c.name, enteredBy: actor }; };
  const ops = [
    ...updates.map(({ _id, entry }) => ({ updateOne: { filter: { _id }, update: { $set: fields(entry) } } })),
    ...inserts.map((e) => ({ insertOne: { document: { date: day(key), campaignId: e.campaignId, ...fields(e) } } })),
    ...(removes.length ? [{ deleteMany: { filter: { _id: { $in: removes } } } }] : []),
  ];
  if (ops.length) await AdSpend.bulkWrite(ops, { ordered: true });
  return { saved: updates.length + inserts.length, removed: removes.length };
}

// ── Lead uploads ──
async function campaignFor(campaignId) {
  const c = await AdCampaign.findById(oid(campaignId, "Campaign")).lean();
  return c || fail("Campaign not found", 404);
}
const checkRows = async (c, rows) => {
  if (!Array.isArray(rows) || !rows.length) fail("The file has no rows");
  if (rows.length > MAX_LEAD_ROWS) fail(`At most ${MAX_LEAD_ROWS.toLocaleString("en-IN")} rows per upload. Split the file.`);
  const phones = [...new Set(rows.map((r) => String(r?.Phone ?? r?.phone ?? "").replace(/\D/g, "").slice(-10)).filter(Boolean))];
  const existing = new Set(await CampaignLead.distinct("phoneNormalized", { campaign: c._id, phoneNormalized: { $in: phones } }));
  return checkLeadRows(rows, { existingPhones: existing });
};
export async function validateLeads({ campaignId, rows }) {
  const c = await campaignFor(campaignId);
  const results = await checkRows(c, rows);
  const summary = { rows: results.length, new: 0, duplicateInFile: 0, exists: 0, invalid: 0, warnings: results.filter((r) => r.warnings.length).length };
  for (const r of results) summary[r.status] += 1;
  return { campaign: c.name, summary, problems: results.filter((r) => r.status !== "new" || r.warnings.length).slice(0, 50).map(({ rowNumber, status, errors, warnings, lead }) => ({ rowNumber, status, errors, warnings, phone: lead.phone, name: lead.name })) };
}

// Big files come in chunks: the first creates the batch, the rest pass batchId, the last says final.
export async function commitLeads({ campaignId, rows, fileName, batchId, final = true, offset = 0 }, actor) {
  const c = await campaignFor(campaignId);
  let batch = batchId ? await UploadBatch.findOne({ _id: oid(batchId, "Upload"), kind: "CAMPAIGN_LEAD", status: "processing" }) : null;
  if (batchId && !batch) fail("This upload is no longer open", 409);
  if (!batch) {
    const batchNo = (await UploadBatch.countDocuments()) + 1;
    batch = await UploadBatch.create({ batchNo, kind: "CAMPAIGN_LEAD", label: `${c.platform}: ${c.name}`, fileName: String(fileName || "").slice(0, 200), totalRows: 0, status: "processing", createdBy: actor, sourceSync: { status: "pending", label: String(c._id) } });
  }
  const results = await checkRows(c, rows);
  const fresh = results.filter((r) => r.status === "new");
  const docs = fresh.map((r) => ({ ...r.lead, campaign: c._id, platform: c.platform, branch: c.branch, uploadBatch: batch._id, uploadedBy: actor }));
  let inserted = [];
  const failed = results.filter((r) => r.status !== "new").map((r) => ({ rowNumber: r.rowNumber + offset, error: r.errors.join("; ") || ({ duplicateInFile: "Same phone earlier in the file", exists: "Already uploaded for this campaign" }[r.status]) }));
  try {
    inserted = await CampaignLead.insertMany(docs, { ordered: false });
  } catch (err) { // ordered:false: the rest are inserted; a race with another upload of the same phone fails only that row
    inserted = err.insertedDocs || [];
    for (const e of err.writeErrors || []) failed.push({ rowNumber: fresh[e.index]?.rowNumber + offset, error: e.code === 11000 ? "Already uploaded for this campaign" : "Could not be saved" });
  }
  batch.createdCampaignLeads.push(...inserted.map((d) => d._id));
  batch.failedRows.push(...failed);
  batch.totalRows = (batch.totalRows || 0) + results.length;
  if (final) {
    const created = batch.createdCampaignLeads.length;
    batch.status = created === 0 ? "failed" : batch.failedRows.length ? "partial" : "completed";
    const phones = await CampaignLead.distinct("phoneNormalized", { uploadBatch: batch._id });
    const matched = phones.length ? (await Patient.distinct("personal.phoneNormalized", { "personal.phoneNormalized": { $in: phones } })).length : 0;
    batch.sourceSync = { status: "done", label: String(c._id), matched, unmatched: phones.length - matched, syncedAt: new Date() };
  }
  await batch.save();
  return { batchId: String(batch._id), batchNo: batch.batchNo, created: inserted.length, failed: failed.length, status: batch.status };
}

export async function leadBatches(campaignId) {
  const batches = await UploadBatch.find({ kind: "CAMPAIGN_LEAD", ...(campaignId && { "sourceSync.label": String(campaignId) }) }).sort({ createdAt: -1 }).limit(100).select("batchNo label fileName totalRows createdCampaignLeads failedRows status createdBy createdAt revertedAt revertedBy sourceSync").lean();
  return batches.map((b) => ({
    id: String(b._id), batchNo: b.batchNo, campaign: b.label || "", fileName: b.fileName || "", rows: b.totalRows || 0, created: b.createdCampaignLeads?.length || 0, failed: b.failedRows?.length || 0,
    failedRows: (b.failedRows || []).slice(0, 200), status: b.status, by: b.createdBy?.name || "", at: b.createdAt, revertedAt: b.revertedAt || null, revertedBy: b.revertedBy?.name || "",
    matchedPatients: b.sourceSync?.matched ?? null,
  }));
}
export async function revertBatch(batchId, actor) {
  const batch = await UploadBatch.findOne({ _id: oid(batchId, "Upload"), kind: "CAMPAIGN_LEAD" });
  if (!batch) fail("Upload not found", 404);
  if (batch.status === "reverted") fail("This upload was already reverted", 409);
  const { deletedCount } = await CampaignLead.deleteMany({ uploadBatch: batch._id });
  batch.status = "reverted"; batch.revertedAt = new Date(); batch.revertedBy = actor;
  await batch.save();
  return { removed: deletedCount };
}
