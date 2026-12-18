// The Marketing pages (v2 part 09): overview, one campaign, one lead, the month's spend by day,
// entered spend against the books, Meta vs Google. Figures come from metrics/marketing.js.
import AdCampaign from "@/models/AdCampaign";
import AdSpend from "@/models/AdSpend";
import CampaignLead from "@/models/CampaignLead";
import Transactions from "@/models/Transactions";
import UploadBatch from "@/models/UploadBatch";
import { istDayBucket, toISTDateKey, todayISTKey } from "@/lib/dates";
import { formatBucket } from "@/lib/owner/format";
import { ratio } from "@/lib/owner/marketing";
import { branchMatch, expenseTxnMatch, txnMatch } from "@/lib/owner/matches";
import {
  FILTERS, PLATFORMS, PLATFORM_EXPENSE, campaignInBooks, campaignRows, cohort, grouped, kpisFor, lastSpends, marketingData, measures, objectId, outcomeOf, schema, spendRows,
} from "@/lib/owner/metrics/marketing";
import { patientJourney } from "@/lib/owner/metrics/patientDetails";
import { BRANCH_PROP, OwnerParamError, PERIOD_PROPS } from "@/lib/owner/params";
import { addDays, autoGroup, bucketsOf, previousPeriod } from "@/lib/owner/periods";
import { monthWindow } from "@/lib/owner/targetsMath";

const money = (n) => Math.round((n || 0) * 100) / 100;
const total = (rows, k = "amount") => money(rows.reduce((s, r) => s + (r[k] || 0), 0));
const NEED = ["from", "to"];

// ── Payments for marketing in the books ──
// Per month and expense type, under the expense head Marketing.
async function paymentRows(p, ctx) {
  const found = await Transactions.aggregate([
    { $match: { ...txnMatch(expenseTxnMatch(), p, ctx.entity), expense: "Marketing" } },
    { $group: { _id: { d: istDayBucket("$date"), t: "$expenseType" }, amount: { $sum: "$amount" } } },
  ]);
  return found.map((r) => ({ month: r._id.d.slice(0, 7), type: r._id.t || "", amount: r.amount }));
}
const platformOfType = (type) => PLATFORMS.find((x) => PLATFORM_EXPENSE[x] === type) || null;
const byPlatform = (payments) => ({
  ...Object.fromEntries(PLATFORMS.map((x) => [x, total(payments.filter((r) => platformOfType(r.type) === x))])),
  other: total(payments.filter((r) => !platformOfType(r.type))),
});

// Pure. Every month × platform of the period, newest month first: entered here, paid in the books, the difference.
export function reconcile(months, spend, payments) {
  const rows = [...months].reverse().flatMap((m) => PLATFORMS.map((platform) => {
    const entered = total(spend.filter((r) => r.platform === platform && toISTDateKey(r.date).slice(0, 7) === m));
    const paid = total(payments.filter((r) => r.month === m && platformOfType(r.type) === platform));
    return { key: `${m}|${platform}`, month: m, label: formatBucket(m, "month"), platform, entered, paid, difference: money(paid - entered) };
  }));
  return { rows, totals: { entered: total(rows, "entered"), paid: total(rows, "paid"), difference: total(rows, "difference") }, otherPayments: byPlatform(payments).other };
}
export async function reconciliation(p, ctx) {
  const [spend, payments] = await Promise.all([spendRows(p, ctx), paymentRows(p, ctx)]);
  return reconcile(bucketsOf(p, "month"), spend, payments);
}

// ── One month, every day and campaign ──
// Pure. rows: the month's AdSpend; known: campaigns by id. Two entries for one campaign and day are added.
export function matrixOf(days, rows, known = new Map()) {
  const campaigns = new Map(), byDay = new Map(days.map((d) => [d, { day: d, amounts: {}, total: 0 }]));
  for (const r of rows) {
    const id = String(r.campaignId || "none"), c = known.get(id), d = byDay.get(toISTDateKey(r.date));
    if (!d) continue;
    if (!campaigns.has(id)) campaigns.set(id, { id, name: c?.name || r.campaignName || "No campaign", platform: r.platform, branch: r.branch, total: 0 });
    d.amounts[id] = money((d.amounts[id] || 0) + r.amount);
    d.total = money(d.total + r.amount);
    campaigns.get(id).total = money(campaigns.get(id).total + r.amount);
  }
  const split = (k) => [...new Set(rows.map((r) => r[k] || "None"))].map((v) => ({ key: v, label: v, amount: total(rows.filter((r) => (r[k] || "None") === v)) })).sort((a, b) => b.amount - a.amount);
  return { days: [...byDay.values()], campaigns: [...campaigns.values()].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name)), byPlatform: split("platform"), byBranch: split("branch"), total: total(rows) };
}
export async function spendMatrix({ year, month, ...p }, ctx) {
  const win = monthWindow(year, month), last = `${win.from.slice(0, 8)}${String(win.days).padStart(2, "0")}`;
  const rows = await spendRows({ ...p, from: win.from, to: last }, ctx);
  const known = new Map((await AdCampaign.find({ _id: { $in: rows.map((r) => r.campaignId).filter(Boolean) } }).select("name").lean()).map((c) => [String(c._id), c]));
  return { year, month, today: todayISTKey(), ...matrixOf(bucketsOf({ from: win.from, to: last }, "day"), rows, known) };
}

// ── Is the data complete? ──
// When campaign leads were last uploaded (reverted and failed uploads don't count). Also the alert "Leads not uploaded".
export async function lastLeadUpload() {
  const b = await UploadBatch.findOne({ kind: "CAMPAIGN_LEAD", status: { $in: ["completed", "partial"] } }).sort({ _id: -1 }).select("createdAt").lean();
  return b?.createdAt || null;
}
const SILENT_DAYS = 7;
async function dataHealth({ branch }, ctx) {
  const today = todayISTKey(), recent = { branch, from: addDays(today, -(SILENT_DAYS - 1)), to: today };
  const [campaigns, spend, leads, last, uploadedAt] = await Promise.all([
    AdCampaign.find({ status: "Active", ...branchMatch(branch, "branch") }).select("name platform branch").sort({ name: 1 }).lean(),
    spendRows(recent, ctx), cohort(recent, ctx), lastSpends(branchMatch(branch, "branch"), ctx), lastLeadUpload(),
  ]);
  const active = campaigns.filter((c) => campaignInBooks(c, ctx.entity));
  const busy = new Set([...spend.map((r) => String(r.campaignId)), ...leads.map((l) => l.campaign)]);
  const dates = [...last.values()].map((d) => d.getTime());
  return {
    active: active.length, lastSpend: dates.length ? new Date(Math.max(...dates)) : null, lastUpload: uploadedAt, days: SILENT_DAYS,
    silent: active.filter((c) => !busy.has(String(c._id))).map((c) => ({ id: String(c._id), name: c.name, platform: c.platform, branch: c.branch, lastSpend: last.get(String(c._id)) || null })),
  };
}

// ── Overview ──
export async function marketingOverview(p, ctx) {
  const prev = previousPeriod(p), group = autoGroup(p);
  const [data, before, payments, health] = await Promise.all([marketingData(p, ctx), kpisFor({ ...p, ...prev }, ctx), paymentRows(p, ctx), dataHealth(p, ctx)]);
  const [trend, campaigns] = await Promise.all([grouped({ ...p, groupBy: group }, ctx, data), campaignRows({ ...p, sort: "roas" }, ctx, data)]);
  return {
    kpis: { ...measures(data.spend, data.leads, total(payments)), previous: before }, payments: byPlatform(payments), group,
    trend: trend.map((r) => ({ key: r.key, spend: r.spend, leads: r.leads })),
    campaigns: campaigns.filter((r) => r.spend || r.leads).slice(0, 8), platforms: platformRows(data, payments), health,
  };
}

// ── Meta vs Google ──
const only = ({ spend, leads }, keep) => measures(spend.filter(keep), leads.filter(keep));
const platformRows = (data, payments) => { const paid = byPlatform(payments); return PLATFORMS.map((x) => ({ platform: x, ...only(data, (r) => r.platform === x), adPayments: paid[x] })); };
const sideBySide = (data, keep) => Object.fromEntries(PLATFORMS.map((x) => { const m = only(data, (r) => r.platform === x && keep(r)); return [x, { spend: m.spend, leads: m.leads, cpl: m.cpl, converted: m.converted, revenue: m.revenue, roas: m.roas }]; }));
export const TREND_MONTHS = 6;
// The trend covers the last 6 months up to the end of the period, so one month is never a single point.
export async function platformsCompared(p, ctx) {
  const end = monthWindow(Number(p.to.slice(0, 4)), Number(p.to.slice(5, 7))), months = [];
  for (let m = p.to.slice(0, 7); months.length < TREND_MONTHS; m = addDays(`${m}-01`, -1).slice(0, 7)) months.unshift(m);
  const span = { ...p, from: `${months[0]}-01`, to: `${end.from.slice(0, 8)}${String(end.days).padStart(2, "0")}` };
  const [data, payments, history] = await Promise.all([marketingData(p, ctx), paymentRows(p, ctx), marketingData(span, ctx)]);
  const monthOf = (r) => toISTDateKey(r.date || r.leadDate).slice(0, 7);
  const branches = [...new Set([...data.spend, ...data.leads].map((r) => r.branch || "No branch"))].sort();
  return {
    platforms: platformRows(data, payments),
    trend: months.map((m) => ({ key: m, label: formatBucket(m, "month"), ...sideBySide(history, (r) => monthOf(r) === m) })),
    branches: branches.map((b) => ({ key: b, label: b, ...sideBySide(data, (r) => (r.branch || "No branch") === b) })),
  };
}

// ── One campaign ──
const missing = (what) => { throw new OwnerParamError(`No ${what} with this id`, 404); };
const find = async (Model, id, what) => { try { objectId(id, what); } catch { missing(what); } return (await Model.findById(id).lean()) || missing(what); };
export async function campaignDetail({ id, ...p }, ctx) {
  const c = await find(AdCampaign, id, "campaign");
  const own = { from: p.from, to: p.to, campaignId: id }, group = autoGroup(own), prev = previousPeriod(own);
  const [data, before, last, anySpend, anyLead] = await Promise.all([
    marketingData(own, ctx), marketingData({ ...own, ...prev }, ctx), lastSpends({ campaignId: c._id }, ctx), AdSpend.exists({ campaignId: c._id }), CampaignLead.exists({ campaign: c._id }),
  ]);
  const trend = await grouped({ ...own, groupBy: group }, ctx, data);
  const leadsOn = (day) => data.leads.filter((l) => l.day === day).length;
  return {
    campaign: {
      id, name: c.name, platform: c.platform, status: c.status, branch: c.branch, dailyBudget: c.dailyBudget || 0, startDate: c.startDate, endDate: c.endDate, objective: c.objective || "", targetLocations: c.targetLocations || [],
      targetAgeMin: c.targetAgeMin, targetAgeMax: c.targetAgeMax, targetGender: c.targetGender, platformCampaignId: c.platformCampaignId || "", notes: c.notes || "", createdAt: c.createdAt, createdBy: c.createdBy?.name || "",
    },
    figures: { ...measures(data.spend, data.leads), previous: measures(before.spend, before.leads) }, group, trend: trend.map((r) => ({ key: r.key, spend: r.spend, leads: r.leads })),
    lastSpend: last.get(id) || null, deletable: !anySpend && !anyLead,
    spendLog: data.spend.map((r) => { const day = toISTDateKey(r.date), leads = leadsOn(day); return { key: String(r._id), day, amount: r.amount, clicks: r.clicks ?? null, leads, cpl: ratio(r.amount, leads), enteredBy: r.enteredBy?.name || "" }; }).sort((a, b) => (a.day < b.day ? 1 : -1)),
  };
}

// ── One lead ──
export async function leadDetail({ id }, ctx) {
  const lead = await find(CampaignLead, id, "lead");
  // Every lead of the phone, so the credit is the one the lists show.
  const same = await cohort({}, ctx, { match: { phoneNormalized: lead.phoneNormalized } });
  const campaigns = new Map((await AdCampaign.find({ _id: { $in: same.map((l) => l.campaign) } }).select("name status").lean()).map((c) => [String(c._id), c]));
  const batch = await UploadBatch.findById(lead.uploadBatch).select("batchNo fileName createdAt").lean();
  const show = (l) => ({ id: l.id, campaignId: l.campaign, campaign: campaigns.get(l.campaign)?.name || "Deleted campaign", platform: l.platform, branch: l.branch, leadDate: l.leadDate, outcome: outcomeOf(l) });
  const mine = same.find((l) => l.id === String(lead._id));
  const j = mine.patientId ? await patientJourney(mine.patientId, ctx) : null;
  const title = `Lead from ${show(mine).campaign}`;
  return {
    lead: {
      ...show(mine), name: lead.name || "", phone: lead.phone, email: lead.email || "", city: lead.city || "", platformLeadId: lead.platformLeadId || "", extra: (lead.extraDetails || []).map(({ label, value }) => ({ label, value })),
      uploadedAt: lead.createdAt, uploadedBy: lead.uploadedBy?.name || "", batchNo: batch?.batchNo ?? null, fileName: batch?.fileName || "", revenue: mine.revenue, credited: mine.credited,
    },
    patient: j && { id: mine.patientId, name: j.patient.name, status: j.patient.status, branch: j.patient.branch, agent: j.patient.agent?.name || "", counsellor: j.patient.counsellor?.name || "", package: j.patient.package, received: j.patient.received, pending: j.patient.pending },
    // Stable sort: a lead of the same moment stays before what followed.
    timeline: [{ date: lead.leadDate, kind: "lead", title, detail: lead.city || "" }, ...(j?.timeline || [])].sort((a, b) => new Date(a.date) - new Date(b.date)),
    others: same.filter((l) => l !== mine).map(show).sort((a, b) => new Date(b.leadDate) - new Date(a.leadDate)),
  };
}

const P = { ...PERIOD_PROPS, ...BRANCH_PROP };
export const MARKETING_DEPT_METRICS = [
  {
    id: "marketing.campaignDetail", department: "marketing", title: "One campaign",
    description: "One campaign by id, for the period: its settings, spend, clicks, leads, patients, came, converted, money earned, cost per lead, ₹ earned per ₹1 (figures, with the period before), spend and leads over time, and each day's spend (spendLog). Find the id with marketing.campaigns.",
    params: schema({ id: { type: "string" }, ...PERIOD_PROPS }, ["id", ...NEED]), ai: true, run: campaignDetail,
  },
  {
    id: "marketing.leadDetail", department: "marketing", title: "One campaign lead",
    description: "One campaign lead by id: name, phone, campaign, details from the upload, the patient with the same phone, the journey from lead to surgery, and the other campaigns the phone came from. Find the id with marketing.campaignLeads.",
    params: schema({ id: { type: "string" } }, ["id"]), ai: true, run: leadDetail,
  },
  {
    id: "marketing.spendMatrix", department: "marketing", title: "Ad spend by day and campaign",
    description: "One month of entered ad spend: every day with the amount per campaign, and totals per campaign, platform and branch.",
    params: schema({ year: { type: "integer", minimum: 2020, maximum: 2100 }, month: { type: "integer", minimum: 1, maximum: 12 }, ...BRANCH_PROP, platform: FILTERS.platform }, ["year", "month"]), ai: true, run: spendMatrix,
  },
  {
    id: "marketing.reconciliation", department: "marketing", title: "Ad spend entered and ad payments in the books",
    description: "Per month and platform: ad spend entered in the panel, ad payments in the books (expense types Meta ads, Google ads) and paid minus entered. They differ in timing: platforms bill after the spend or take advances. otherPayments: the rest of the Marketing head (tools, agencies).",
    params: schema(P, NEED), ai: true, run: reconciliation,
  },
  {
    id: "marketing.platforms", department: "marketing", title: "Meta vs Google",
    description: "Meta and Google side by side for the period: spend, ad payments in the books, clicks, leads, cost per lead, patients, converted, money earned, ₹ earned per ₹1, cost per converted; by branch; and month by month for the last 6 months.",
    params: schema(P, NEED), ai: true, run: platformsCompared,
  },
];
