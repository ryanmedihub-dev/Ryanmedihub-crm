// Marketing downloads.
import AdSpend from "@/models/AdSpend";
import Leads from "@/models/Leads";
import { campaignRows, leadRows, spendMatch } from "@/lib/owner/metrics/marketing";
import { dateMatch } from "@/lib/owner/periods";

const n = (key, label, type = "number") => ({ key, label, type });
const t = (key, label) => ({ key, label });
const platformOf = (v) => (["Meta", "Google"].includes(v) ? v : undefined);

export const MARKETING_DATASETS = [
  {
    id: "marketing.campaigns", department: "marketing", title: "Campaigns",
    description: "Each campaign with its spend and the results of the leads received in the period (up to today).",
    filters: ["period", "branch", "platform"],
    columns: [t("name", "Campaign"), t("platform", "Platform"), t("branch", "Branch"), t("status", "Status"), n("spend", "Spend", "money"), n("clicks", "Clicks"), n("leads", "Leads"), n("cpl", "Cost per lead", "money"),
      n("patients", "Became patients"), n("came", "Came"), n("converted", "Converted"), n("convRate", "Conversion %", "percent"), n("revenue", "Money earned", "money"), n("roas", "₹ earned per ₹1"), n("costPerConverted", "Cost per converted", "money")],
    query: ({ from, to, branch, platform }, ctx) => campaignRows({ from, to, branch, platform: platformOf(platform) }, ctx),
  },
  {
    id: "marketing.spend", department: "marketing", title: "Ad spend entries",
    description: "Daily spend as entered, one row per campaign per day.",
    filters: ["period", "branch", "platform"],
    columns: [{ key: "date", label: "Date", type: "date" }, t("campaignName", "Campaign"), t("platform", "Platform"), t("branch", "Branch"), n("amount", "Amount", "money"), n("clicks", "Clicks"), t("enteredBy", "Entered by")],
    maxRows: 100_000,
    query: async ({ from, to, branch, platform }, ctx) => (await AdSpend.find(spendMatch({ from, to, branch, platform: platformOf(platform) }, ctx.entity)).sort({ date: 1 }).lean())
      .map((r) => ({ ...r, enteredBy: r.enteredBy?.name || "" })),
  },
  {
    id: "marketing.campaignLeads", department: "marketing", title: "Campaign leads",
    description: "Leads received in the period with the matched patient and outcome up to today.",
    filters: ["period", "branch", "platform", "campaignId", "outcome"],
    columns: [{ key: "leadDate", label: "Lead date", type: "date" }, t("name", "Name"), t("phone", "Phone"), t("email", "Email"), t("city", "City"), t("campaign", "Campaign"), t("platform", "Platform"),
      t("branch", "Branch"), t("outcome", "Outcome"), t("patientName", "Patient"), t("statusLabel", "Patient status"), n("revenue", "Money earned", "money")],
    maxRows: 100_000,
    query: ({ from, to, branch, platform, campaignId, outcome }, ctx) => leadRows({ from, to, branch, platform: platformOf(platform), campaignId: campaignId || undefined, outcome: outcome || "all" }, ctx),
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
