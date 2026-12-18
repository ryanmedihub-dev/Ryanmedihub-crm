// Marketing: ad spend (entered), ad payments (books), campaign leads and what they became.
// Cohort view: the leads received in the period, followed up to today.
import mongoose from "mongoose";
import AdCampaign from "@/models/AdCampaign";
import AdSpend from "@/models/AdSpend";
import CampaignLead from "@/models/CampaignLead";
import Leads from "@/models/Leads";
import Patient from "@/models/Patient";
import Transactions from "@/models/Transactions";
import { istDayBucket, toISTDateKey } from "@/lib/dates";
import { entityOfRow, mergeBranchFilter } from "@/lib/entities";
import { STATUS_LABELS } from "@/lib/owner/definitions";
import { formatBucket, percentOf } from "@/lib/owner/format";
import { creditLeads, ratio } from "@/lib/owner/marketing";
import { matchesText, pageOf, sorted } from "@/lib/owner/metrics/clinic";
import { CONVERTED_STATUSES, NOT_CONSULTED_STATUSES, branchMatch, expenseTxnMatch, revenueTxnMatch, txnMatch, withBooks } from "@/lib/owner/matches";
import { BRANCH_PROP, LIST_PROPS, OwnerParamError, PERIOD_PROPS } from "@/lib/owner/params";
import { bucketOf, bucketsOf, dateMatch, previousPeriod } from "@/lib/owner/periods";

const money = (n) => Math.round((n || 0) * 100) / 100;
export const PLATFORMS = ["Meta", "Google"];
export const PLATFORM_EXPENSE = { Meta: "Meta ads", Google: "Google ads" }; // expenseType of the Marketing head
export const objectId = (v, name) => {
  if (!mongoose.isValidObjectId(v)) throw new OwnerParamError(`${name} is not valid`);
  return new mongoose.Types.ObjectId(v);
};

// Spend rows and leads follow the books by their own date and branch.
const scoped = ({ from, to, branch, platform, campaignId }, entity, dateField, campaignField) => mergeBranchFilter(entity, {
  ...branchMatch(branch, "branch"), [dateField]: dateMatch({ from, to }),
  ...(platform && { platform }), ...(campaignId && { [campaignField]: objectId(campaignId, "campaignId") }),
}, "branch", dateField);
export const spendMatch = (p, entity) => scoped(p, entity, "date", "campaignId");
export const leadMatch = (p, entity) => scoped(p, entity, "leadDate", "campaign");

// What finance paid for ads (expense head "Marketing"); a platform narrows to its expense type.
export async function adPayments(p, ctx) {
  const [r] = await Transactions.aggregate([
    { $match: { ...txnMatch(expenseTxnMatch(), p, ctx.entity), expense: "Marketing", ...(p.platform && { expenseType: PLATFORM_EXPENSE[p.platform] }) } },
    { $group: { _id: null, amount: { $sum: "$amount" } } },
  ]);
  return money(r?.amount);
}

/*
 * Leads of the period with their outcome up to today. Credit needs every lead of the same phones
 * (any campaign, any date) and the patients with those phones.
 * ponytail: built in memory per request (cached 60 s); fine to ~100k leads a period. Precompute per
 * upload batch (UploadBatch.sourceSync) if that is ever too slow.
 * match: another set of leads followed the same way (one phone's leads).
 */
export async function cohort(p, ctx, { fields = "", match } = {}) {
  const leads = await CampaignLead.find(match || leadMatch(p, ctx.entity)).select(`campaign platform branch leadDate phoneNormalized ${fields}`).lean();
  if (!leads.length) return [];
  const phones = [...new Set(leads.map((l) => l.phoneNormalized))];
  const [allLeads, patients] = await Promise.all([
    CampaignLead.find({ phoneNormalized: { $in: phones } }).select("phoneNormalized leadDate").lean(),
    Patient.find({ "personal.phoneNormalized": { $in: phones } }).select("personal.name personal.phoneNormalized personal.visitDate ops.status createdAt").lean(),
  ]);
  const credit = creditLeads(
    allLeads.map((l) => ({ id: String(l._id), phone: l.phoneNormalized, leadDate: l.leadDate })),
    patients.map((x) => ({ id: String(x._id), phone: x.personal?.phoneNormalized, createdAt: x.createdAt })),
  );
  const patientOf = new Map(patients.map((x) => [String(x._id), x]));
  const creditedIds = [...new Set(leads.map((l) => credit.get(String(l._id))).filter((c) => c?.credited).map((c) => c.patientId))];
  const payments = creditedIds.length ? await Transactions.aggregate([
    { $match: withBooks(ctx.entity, { ...revenueTxnMatch(), patient: { $in: creditedIds.map((x) => new mongoose.Types.ObjectId(x)) } }, "branch", "Transactions") },
    { $group: { _id: { p: "$patient", d: "$date" }, amount: { $sum: "$amount" } } },
  ]) : [];
  const paid = new Map();
  for (const r of payments) (paid.get(String(r._id.p)) || paid.set(String(r._id.p), []).get(String(r._id.p))).push(r);

  return leads.map((l) => {
    const c = credit.get(String(l._id));
    const pt = c && patientOf.get(c.patientId);
    const status = pt?.ops?.status || "";
    const got = !!c?.credited;
    return {
      ...l, id: String(l._id), campaign: String(l.campaign), day: toISTDateKey(l.leadDate),
      patientId: c?.patientId || null, patientName: pt?.personal?.name || "", status, statusLabel: STATUS_LABELS[status] || status,
      credited: got, alreadyPatient: !!c?.alreadyPatient,
      appointment: got && !!pt?.personal?.visitDate,
      came: got && !!status && !NOT_CONSULTED_STATUSES.includes(status),
      converted: got && CONVERTED_STATUSES.includes(status),
      revenue: got ? money((paid.get(c.patientId) || []).filter((r) => new Date(r._id.d) >= new Date(new Date(l.leadDate).setUTCHours(0, 0, 0, 0))).reduce((s, r) => s + r.amount, 0)) : 0,
    };
  });
}

// One set of figures from spend rows and cohort leads.
export function measures(spendRows, leads, payments = null) {
  const spend = money(spendRows.reduce((s, r) => s + r.amount, 0));
  const clicks = spendRows.reduce((s, r) => s + (r.clicks || 0), 0);
  const count = (k) => leads.filter((l) => l[k]).length;
  const revenue = money(leads.reduce((s, l) => s + l.revenue, 0));
  const converted = count("converted");
  return {
    spend, ...(payments !== null && { adPayments: payments }), clicks, leads: leads.length, patients: count("credited"), alreadyPatients: count("alreadyPatient"),
    appointments: count("appointment"), came: count("came"), converted, revenue,
    cpl: ratio(spend, leads.length), costPerConverted: ratio(spend, converted), roas: ratio(revenue, spend), convRate: percentOf(converted, leads.length),
  };
}

export const spendRows = (p, ctx) => AdSpend.find(spendMatch(p, ctx.entity)).select("date branch platform campaignId campaignName amount clicks enteredBy").lean();
// The spend and leads behind every figure of a period; pass it on when one page needs several splits.
export async function marketingData(p, ctx) {
  const [spend, leads] = await Promise.all([spendRows(p, ctx), cohort(p, ctx)]);
  return { spend, leads };
}
export async function kpisFor(p, ctx, data) {
  const [{ spend, leads }, payments] = await Promise.all([data || marketingData(p, ctx), adPayments(p, ctx)]);
  return measures(spend, leads, payments);
}

const KEYS = {
  platform: (r) => r.platform, branch: (r) => r.branch || "No branch", campaign: (r) => String(r.campaignId || r.campaign || "none"),
  day: (r) => toISTDateKey(r.date || r.leadDate), week: (r) => bucketOf(toISTDateKey(r.date || r.leadDate), "week"), month: (r) => toISTDateKey(r.date || r.leadDate).slice(0, 7),
};
export async function grouped({ groupBy, ...p }, ctx, data) {
  const { spend, leads } = data || await marketingData(p, ctx);
  const key = KEYS[groupBy];
  const keys = ["day", "week", "month"].includes(groupBy) ? bucketsOf(p, groupBy) : [...new Set([...spend.map(key), ...leads.map(key)])];
  return keys.map((k) => ({ key: k, label: ["day", "week", "month"].includes(groupBy) ? formatBucket(k, groupBy) : k, ...measures(spend.filter((r) => key(r) === k), leads.filter((l) => key(l) === k)) }));
}

const SORTS = ["spend", "leads", "cpl", "patients", "came", "converted", "convRate", "revenue", "roas", "costPerConverted", "lastSpend", "name"];
// Last day with spend per campaign in the active books, whatever the period.
export async function lastSpends(match, ctx) {
  const found = await AdSpend.aggregate([{ $match: mergeBranchFilter(ctx.entity, match, "branch", "date") }, { $group: { _id: "$campaignId", date: { $max: "$date" } } }]);
  return new Map(found.map((r) => [String(r._id), r.date]));
}
// A campaign runs in the books its branch belongs to today.
export const campaignInBooks = (c, entity) => entity === "ALL" || entityOfRow({ branch: c.branch, date: new Date() }) === entity;
// Active campaigns, and any other with spend or leads in the period. Asking for a status lists all of it.
export async function campaignRows({ platform, status, branch, sort = "spend", dir, limit, ...p }, ctx, data) {
  const filter = { ...(platform && { platform }), ...(status && { status }), ...branchMatch(branch, "branch") };
  const [campaigns, byCampaign, last] = await Promise.all([AdCampaign.find(filter).lean(), grouped({ ...p, branch, platform, groupBy: "campaign" }, ctx, data), lastSpends({}, ctx)]);
  const figures = new Map(byCampaign.map((r) => [r.key, r]));
  const rows = campaigns.map((c) => {
    const f = figures.get(String(c._id)) || measures([], []);
    return { id: String(c._id), name: c.name, platform: c.platform, branch: c.branch, status: c.status, dailyBudget: c.dailyBudget || 0, lastSpend: last.get(String(c._id)) || null, ...f, key: undefined, label: undefined };
  }).filter((r) => r.spend || r.leads || ((r.status === "Active" || status) && campaignInBooks(r, ctx.entity)));
  const way = (dir || (sort === "name" || sort === "cpl" || sort === "costPerConverted" ? "asc" : "desc")) === "asc" ? 1 : -1;
  rows.sort((a, b) => {
    const x = sort === "name" ? a.name.toLowerCase() : a[sort], y = sort === "name" ? b.name.toLowerCase() : b[sort];
    if (x === y) return a.name.localeCompare(b.name);
    if (x === null) return 1;
    if (y === null) return -1;
    return x > y ? way : -way;
  });
  return limit ? rows.slice(0, limit) : rows;
}

export const OUTCOMES = { all: () => true, patient: (l) => l.credited, came: (l) => l.came, converted: (l) => l.converted, notPatient: (l) => !l.patientId, alreadyPatient: (l) => l.alreadyPatient };
export const outcomeOf = (l) => (l.converted ? "Converted" : l.came ? "Came" : l.credited ? "Became patient" : l.alreadyPatient ? "Already a patient" : l.patientId ? "Earlier lead" : "Not a patient yet");
export async function leadRows({ outcome = "all", q, sort, dir, ...p }, ctx) {
  const leads = await cohort(p, ctx, { fields: "name phone email city platformLeadId" });
  const names = new Map((await AdCampaign.find({ _id: { $in: [...new Set(leads.map((l) => l.campaign))] } }).select("name").lean()).map((c) => [String(c._id), c.name]));
  const rows = leads.filter(OUTCOMES[outcome] || OUTCOMES.all).sort((a, b) => new Date(b.leadDate) - new Date(a.leadDate)).map((l) => ({
    id: l.id, name: l.name || "", phone: l.phone, email: l.email || "", city: l.city || "", leadDate: l.leadDate, campaignId: l.campaign, campaign: names.get(l.campaign) || "", platform: l.platform, branch: l.branch,
    patientId: l.patientId, patientName: l.patientName, outcome: outcomeOf(l),
    status: l.status, statusLabel: l.credited || l.alreadyPatient ? l.statusLabel : "", revenue: l.revenue,
  }));
  return sorted(rows.filter((r) => matchesText(r, q)), sort, dir);
}

export async function crmLeads({ from, to, groupBy = "tag" }) {
  const found = await Leads.aggregate([
    { $match: { createdAt: dateMatch({ from, to }) } },
    { $group: { _id: groupBy === "day" ? istDayBucket("$createdAt") : { $ifNull: ["$tag", ""] }, count: { $sum: 1 } } },
  ]);
  if (groupBy === "day") {
    const by = new Map(found.map((r) => [r._id, r.count]));
    return { rows: bucketsOf({ from, to }, "day").map((d) => ({ key: d, label: formatBucket(d, "day"), count: by.get(d) || 0 })), total: found.reduce((s, r) => s + r.count, 0) };
  }
  return { rows: found.map((r) => ({ key: r._id || "untagged", label: (r._id || "Untagged").replace(/ Leads$/, ""), count: r.count })).sort((a, b) => b.count - a.count), total: found.reduce((s, r) => s + r.count, 0) };
}

export const schema = (properties, required = []) => ({ type: "object", properties, required, additionalProperties: false });
export const FILTERS = { platform: { type: "string", enum: PLATFORMS }, campaignId: { type: "string" } };

export const MARKETING_METRICS = [
  {
    id: "marketing.kpis", department: "marketing", title: "Marketing summary",
    description: "Ad spend entered for the period, ad payments in the books (expense head Marketing), and the leads received in the period with what they did up to today: became patients, appointments, came, converted, money earned from them since the lead date; cost per lead, cost per converted patient, ₹ earned per ₹1 spent (roas). With the previous period.",
    params: schema({ ...PERIOD_PROPS, ...BRANCH_PROP, ...FILTERS }, ["from", "to"]), ai: true,
    run: async (p, ctx) => {
      const prev = previousPeriod(p);
      const [now, before] = await Promise.all([kpisFor(p, ctx), kpisFor({ ...p, ...prev }, ctx)]);
      return { ...now, previous: before, previousPeriod: prev };
    },
  },
  {
    id: "marketing.campaigns", department: "marketing", title: "Campaigns",
    description: "Each campaign (active, or with spend / leads in the period; with status: every campaign of that status): platform, branch, status, spend, clicks, leads, cost per lead, patients, came, converted, conversion %, money earned, ₹ earned per ₹1 spent, last day with spend.",
    params: schema({ ...PERIOD_PROPS, ...BRANCH_PROP, platform: FILTERS.platform, status: { type: "string", enum: ["Active", "Paused", "Ended"] }, sort: { type: "string", enum: SORTS }, ...LIST_PROPS, limit: { type: "integer", minimum: 1, maximum: 500 } }, ["from", "to"]), ai: true,
    run: async ({ page, pageSize = 25, ...p }, ctx) => {
      const rows = await campaignRows(p, ctx);
      return page ? { rows: rows.slice((page - 1) * pageSize, page * pageSize), total: rows.length } : { rows, total: rows.length };
    },
  },
  {
    id: "marketing.byGroup", department: "marketing", title: "Marketing split by",
    description: "Spend, leads and results split by platform, branch, day, week or month.",
    params: schema({ ...PERIOD_PROPS, ...BRANCH_PROP, ...FILTERS, groupBy: { type: "string", enum: ["platform", "branch", "day", "week", "month"] } }, ["from", "to", "groupBy"]), ai: true, maxRows: 400,
    run: async (p, ctx) => ({ rows: await grouped(p, ctx) }),
  },
  {
    id: "marketing.campaignLeads", department: "marketing", title: "Campaign leads",
    description: "Leads received in the period (optionally one campaign) with their outcome up to today: name, phone, city, lead date, matched patient, status, money earned. outcome filters: patient, came, converted, notPatient, alreadyPatient.",
    params: schema({ ...PERIOD_PROPS, ...BRANCH_PROP, ...FILTERS, outcome: { type: "string", enum: Object.keys(OUTCOMES) }, q: { type: "string", description: "Name or phone" }, sort: { type: "string", enum: ["name", "leadDate", "revenue"] }, ...LIST_PROPS }, ["from", "to"]), ai: true, maxRows: 50,
    run: async ({ page = 1, pageSize = 25, ...p }, ctx) => {
      const rows = await leadRows(p, ctx);
      return { rows: pageOf(rows, { page, pageSize }), total: rows.length };
    },
  },
  {
    id: "marketing.crmLeads", department: "marketing", title: "Website and form enquiries",
    description: "Enquiries saved in the CRM (Leads) in the period, by tag (Google, Meta, Form, Collab, untagged) or by day. Not split by branch.",
    params: schema({ ...PERIOD_PROPS, groupBy: { type: "string", enum: ["tag", "day"] } }, ["from", "to"]), ai: true,
    run: (p) => crmLeads(p),
  },
];
