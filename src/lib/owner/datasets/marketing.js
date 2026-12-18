// Marketing downloads.
import AdSpend from "@/models/AdSpend";
import Leads from "@/models/Leads";
import { campaignRows, leadRows, spendMatch } from "@/lib/owner/metrics/marketing";
import { reconciliation, spendMatrix } from "@/lib/owner/metrics/marketingDept";
import { todayISTKey } from "@/lib/dates";
import { dateMatch } from "@/lib/owner/periods";

const n = (key, label, type = "number") => ({ key, label, type });
const t = (key, label) => ({ key, label });
const statusOf = (v) => (["Active", "Paused", "Ended"].includes(v) ? v : undefined);
const platformOf = (v) => (["Meta", "Google"].includes(v) ? v : undefined);

export const MARKETING_DATASETS = [
  {
    id: "marketing.campaigns", department: "marketing", title: "Campaigns",
    description: "Each campaign with its spend and the results of the leads received in the period (up to today).",
    filters: ["period", "branch", "platform", "status"],
    columns: [t("name", "Campaign"), t("platform", "Platform"), t("branch", "Branch"), t("status", "Status"), n("spend", "Spend", "money"), n("clicks", "Clicks"), n("leads", "Leads"), n("cpl", "Cost per lead", "money"),
      n("patients", "Became patients"), n("came", "Came"), n("converted", "Converted"), n("convRate", "Conversion %", "percent"), n("revenue", "Money earned", "money"), n("roas", "₹ earned per ₹1"), n("costPerConverted", "Cost per converted", "money"), { key: "lastSpend", label: "Last spend", type: "date" }],
    query: ({ from, to, branch, platform, status }, ctx) => campaignRows({ from, to, branch, platform: platformOf(platform), status: statusOf(status) }, ctx),
  },
  {
    id: "marketing.spend", department: "marketing", title: "Ad spend entries",
    description: "Daily spend as entered, one row per campaign per day.",
    filters: ["period", "branch", "platform", "campaignId"],
    columns: [{ key: "date", label: "Date", type: "date" }, t("campaignName", "Campaign"), t("platform", "Platform"), t("branch", "Branch"), n("amount", "Amount", "money"), n("clicks", "Clicks"), t("enteredBy", "Entered by")],
    maxRows: 100_000,
    query: async ({ from, to, branch, platform, campaignId }, ctx) => (await AdSpend.find(spendMatch({ from, to, branch, platform: platformOf(platform), campaignId: campaignId || undefined }, ctx.entity)).sort({ date: 1 }).lean())
      .map((r) => ({ ...r, enteredBy: r.enteredBy?.name || "" })),
  },
  {
    id: "marketing.campaignLeads", department: "marketing", title: "Campaign leads",
    description: "Leads received in the period with the matched patient and outcome up to today.",
    filters: ["period", "branch", "platform", "campaignId", "outcome", "q"],
    columns: [{ key: "leadDate", label: "Lead date", type: "date" }, t("name", "Name"), t("phone", "Phone"), t("email", "Email"), t("city", "City"), t("campaign", "Campaign"), t("platform", "Platform"),
      t("branch", "Branch"), t("outcome", "Outcome"), t("patientName", "Patient"), t("statusLabel", "Patient status"), n("revenue", "Money earned", "money")],
    maxRows: 100_000,
    query: ({ from, to, branch, platform, campaignId, outcome, q }, ctx) => leadRows({ from, to, branch, platform: platformOf(platform), campaignId: campaignId || undefined, outcome: outcome || "all", q }, ctx),
  },
  {
    id: "marketing.spendMatrix", department: "marketing", title: "Ad spend by day",
    description: "One month of entered spend: a row per campaign, a column per day. year / month: default this month.",
    filters: ["year", "month", "branch", "platform"],
    columns: [t("name", "Campaign"), t("platform", "Platform"), t("branch", "Branch"), ...Array.from({ length: 31 }, (_, i) => n(`d${i + 1}`, String(i + 1), "money")), n("total", "Total", "money")],
    query: async ({ year, month, branch, platform }, ctx) => {
      const [y, m] = todayISTKey().split("-").map(Number);
      const d = await spendMatrix({ year: Number(year) || y, month: Number(month) || m, branch, platform: platformOf(platform) }, ctx);
      return d.campaigns.map((c) => ({ ...c, ...Object.fromEntries(d.days.map((x, i) => [`d${i + 1}`, x.amounts[c.id]])) }));
    },
  },
  {
    id: "marketing.reconciliation", department: "marketing", title: "Ad spend and ad payments",
    description: "Per month and platform: spend entered here against what was paid in the books (expense types Meta ads, Google ads).",
    filters: ["period", "branch"],
    columns: [t("label", "Month"), t("platform", "Platform"), n("entered", "Spend entered", "money"), n("paid", "Paid in the books", "money"), n("difference", "Paid minus entered", "money")],
    query: async ({ from, to, branch }, ctx) => (await reconciliation({ from, to, branch }, ctx)).rows,
  },
  {
    id: "marketing.crmLeads", department: "marketing", title: "Website and form enquiries",
    description: "Enquiries saved in the CRM in the period.",
    filters: ["period"],
    columns: [{ key: "createdAt", label: "Received", type: "datetime" }, t("name", "Name"), t("phone", "Phone"), t("tag", "Source"), t("remarks", "Remarks")],
    maxRows: 100_000,
    query: async ({ from, to }) => (await Leads.find({ createdAt: dateMatch({ from, to }) }).select("name phone tag remarks createdAt").sort({ createdAt: 1 }).lean()).map((l) => ({ ...l, tag: l.tag || "Untagged" })),
  },
];
