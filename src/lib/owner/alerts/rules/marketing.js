// entity: exempt — alert rules read all books; each finding is tagged with its books (booksOf / entityOfRow) and the API filters by the active books.
// Marketing: spend not entered, cost per lead jumping, spend with no leads, leads not uploaded.
import AdCampaign from "@/models/AdCampaign";
import AdSpend from "@/models/AdSpend";
import CampaignLead from "@/models/CampaignLead";
import { booksOf, finding, plural, rupees } from "@/lib/owner/alerts/findings";
import { istDayRange, istStart, wholeDaysSince } from "@/lib/owner/alerts/time";
import { lastLeadUpload } from "@/lib/owner/metrics/marketingDept";
import { addDays } from "@/lib/owner/periods";
import { istDayBucket, toISTDateKey } from "@/lib/dates";

const campaignHref = (id) => `/owner/marketing/campaigns/${id}`;
const campaignItem = (c, sub) => ({ type: "campaign", id: String(c._id), label: c.name, sub, href: campaignHref(c._id) });

// Pure: CPL over the last days vs the 30-day CPL. recent/month: { spend, leads }.
export function cplSpiked({ recent, month }, { ratio, minLeads }) {
  if (month.leads < minLeads || !recent.leads || !month.spend) return false;
  return recent.spend / recent.leads > ratio * (month.spend / month.leads);
}

// Spend and leads per campaign per IST day over the last `days` full days (today excluded).
async function perCampaignDays(now, days) {
  const today = istDayRange(now, 0).day;
  const from = istStart(addDays(today, -days)), to = istStart(today);
  const [spend, leads] = await Promise.all([
    AdSpend.aggregate([{ $match: { date: { $gte: from, $lt: to }, campaignId: { $ne: null } } }, { $group: { _id: { c: "$campaignId", d: istDayBucket("$date") }, amount: { $sum: "$amount" } } }]),
    CampaignLead.aggregate([{ $match: { leadDate: { $gte: from, $lt: to } } }, { $group: { _id: { c: "$campaign", d: istDayBucket("$leadDate") }, n: { $sum: 1 } } }]),
  ]);
  const days_ = Array.from({ length: days }, (_, i) => addDays(today, -days + i));
  const by = new Map();
  const at = (c) => by.get(String(c)) || by.set(String(c), Object.fromEntries(days_.map((d) => [d, { spend: 0, leads: 0 }]))).get(String(c));
  for (const r of spend) if (at(r._id.c)[r._id.d]) at(r._id.c)[r._id.d].spend += r.amount;
  for (const r of leads) if (at(r._id.c)[r._id.d]) at(r._id.c)[r._id.d].leads += r.n;
  return { days: days_, by };
}
const sum = (dayMap, days, k) => days.reduce((t, d) => t + (dayMap[d]?.[k] || 0), 0);

export const MARKETING_RULES = [
  {
    id: "marketing.spendMissing", department: "marketing", title: "Ad spend not entered",
    description: "Active campaigns exist and no ad spend was entered for yesterday.",
    defaultSeverity: "warning", settings: {},
    run: async (s, { now }) => {
      const { day, start, end } = istDayRange(now, -1);
      const [active, spent] = await Promise.all([AdCampaign.countDocuments({ status: "Active" }), AdSpend.countDocuments({ date: { $gte: start, $lt: end } })]);
      if (!active || spent) return [];
      return [finding(MARKETING_RULES[0], { itemKey: `spend:${day}`, title: `No ad spend entered for yesterday (${day})`, detail: `${plural(active, "active campaign")}; spend for ${day} is missing.`, count: active, href: `/owner/marketing/spend?day=${day}` })];
    },
  },
  {
    id: "marketing.cplSpike", department: "marketing", title: "Cost per lead jumped",
    description: "Campaigns whose cost per lead over the last 3 days is above ratio × their 30-day cost per lead (at least minLeads leads in 30 days).",
    defaultSeverity: "warning", settings: { ratio: 1.5, minLeads: 10 },
    run: async (s, { now }) => {
      const { days, by } = await perCampaignDays(now, 30);
      const last3 = days.slice(-3);
      const hits = [...by].map(([id, m]) => ({ id, recent: { spend: sum(m, last3, "spend"), leads: sum(m, last3, "leads") }, month: { spend: sum(m, days, "spend"), leads: sum(m, days, "leads") } })).filter((r) => cplSpiked(r, s));
      if (!hits.length) return [];
      const camps = new Map((await AdCampaign.find({ _id: { $in: hits.map((h) => h.id) } }).select("name branch platform").lean()).map((c) => [String(c._id), c]));
      return hits.filter((h) => camps.has(h.id)).map((h) => {
        const c = camps.get(h.id), now3 = h.recent.spend / h.recent.leads, avg = h.month.spend / h.month.leads;
        return finding(MARKETING_RULES[1], {
          scope: `campaign:${h.id}`, entity: booksOf(c.branch, now), itemKey: `campaign:${h.id}`,
          title: `${c.name}: cost per lead ${rupees(now3)} (30-day ${rupees(avg)})`,
          detail: `Last 3 days: ${rupees(h.recent.spend)} for ${plural(h.recent.leads, "lead")}.`,
          count: h.recent.leads, amount: h.recent.spend, href: campaignHref(h.id), items: [campaignItem(c, `${c.platform} · ${c.branch}`)],
        });
      });
    },
  },
  {
    id: "marketing.spendNoLeads", department: "marketing", title: "Spending with no leads",
    description: "Campaigns with spend on each of the last 3 days and no leads uploaded for those days.",
    defaultSeverity: "warning", settings: { days: 3 },
    run: async (s, { now }) => {
      const { days, by } = await perCampaignDays(now, s.days);
      const hits = [...by].filter(([, m]) => days.every((d) => m[d].spend > 0) && sum(m, days, "leads") === 0);
      if (!hits.length) return [];
      const camps = new Map((await AdCampaign.find({ _id: { $in: hits.map(([id]) => id) } }).select("name branch platform").lean()).map((c) => [String(c._id), c]));
      return hits.filter(([id]) => camps.has(id)).map(([id, m]) => {
        const c = camps.get(id), spent = sum(m, days, "spend");
        return finding(MARKETING_RULES[2], {
          scope: `campaign:${id}`, entity: booksOf(c.branch, now), itemKey: `campaign:${id}`,
          title: `${c.name}: ${rupees(spent)} spent in ${s.days} days, no leads`,
          detail: `Spend every day from ${days[0]} to ${days.at(-1)}, no leads uploaded for those days.`,
          count: 0, amount: spent, href: campaignHref(id), items: [campaignItem(c, `${c.platform} · ${c.branch}`)],
        });
      });
    },
  },
  {
    id: "marketing.leadsNotUploaded", department: "marketing", title: "Leads not uploaded",
    description: "Active campaigns exist and no campaign-lead file was uploaded in the last N days.",
    defaultSeverity: "info", settings: { days: 2 },
    run: async (s, { now }) => {
      const [active, last] = await Promise.all([AdCampaign.countDocuments({ status: "Active" }), lastLeadUpload()]);
      const age = last ? wholeDaysSince(last, now) : null;
      if (!active || (age !== null && age < s.days)) return [];
      return [finding(MARKETING_RULES[3], { itemKey: `leads:${last ? toISTDateKey(last) : "never"}`, title: age === null ? "No campaign leads ever uploaded" : `No campaign leads uploaded in ${age} days`, detail: `${plural(active, "active campaign")}.`, count: active, href: "/owner/marketing/uploads" })];
    },
  },
];
