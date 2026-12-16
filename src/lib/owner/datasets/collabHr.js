// Collab clinics and HR downloads.
import { byClinic, caseList, settlementRows } from "@/lib/owner/metrics/collab";
import { candidateRows, joinerRows, onboardingRows } from "@/lib/owner/metrics/hr";

const t = (key, label) => ({ key, label });
const n = (key, label, type = "number") => ({ key, label, type });
const d = (key, label) => ({ key, label, type: "date" });
const ALL = { page: 1, pageSize: 100_000 };

export const COLLAB_DATASETS = [
  {
    id: "collab.byClinic", department: "collab", title: "Collab cities",
    description: "One row per collab city: patients and money in the period, cases created in the period, open cases and balance with the clinic now.",
    filters: ["period"],
    columns: [t("label", "City"), n("appointments", "Appointments"), n("consulted", "Came"), n("converted", "Converted"), n("revenue", "Money earned", "money"), n("cases", "Cases created"),
      n("packageTotal", "Package total", "money"), n("collectedByUs", "Collected by us", "money"), n("collectedByClinic", "Collected by clinic", "money"), n("clinicShare", "Clinic share", "money"),
      n("openCases", "Open cases now"), n("theyOwe", "Clinic owes us", "money"), n("weOwe", "We owe clinic", "money"), n("net", "Net (+ they owe us)", "money")],
    query: ({ from, to }, ctx) => byClinic({ from, to }, ctx),
  },
  {
    id: "collab.cases", department: "collab", title: "Collab cases",
    description: "Collab cases created in the period (or all open now with scope=open).",
    filters: ["period", "clinic", "status", "scope"],
    columns: [d("createdAt", "Created"), t("patientName", "Patient"), t("phone", "Phone"), t("clinic", "City"), t("procedure", "Procedure"), n("packageAmount", "Package", "money"), n("clinicShare", "Clinic share", "money"),
      n("collectedByUs", "Collected by us", "money"), n("collectedByClinic", "Collected by clinic", "money"), n("discount", "Discount", "money"), n("patientOwes", "Patient still owes", "money"),
      n("theyOwe", "Clinic owes us", "money"), n("weOwe", "We owe clinic", "money"), t("status", "Status")],
    maxRows: 100_000,
    query: async ({ from, to, clinic, status, scope }, ctx) => (await caseList({ from, to, clinic: clinic || undefined, status: status || undefined, scope: scope || undefined, ...ALL }, ctx)).rows,
  },
  {
    id: "collab.settlements", department: "collab", title: "Collab settlements",
    description: "Settlements with collab clinics dated in the period.",
    filters: ["period", "clinic"],
    columns: [d("date", "Date"), t("clinic", "City"), t("direction", "Direction"), n("amount", "Amount", "money"), t("mode", "Mode"), t("reference", "Reference"), n("cases", "Cases covered"), t("remarks", "Remarks"), t("by", "Entered by")],
    maxRows: 100_000,
    query: async ({ from, to, clinic }, ctx) => (await settlementRows({ from, to, clinic: clinic || undefined, ...ALL }, ctx)).rows,
  },
];

export const HR_DATASETS = [
  {
    id: "hr.candidates", department: "hr", title: "Candidates",
    description: "Candidates added in the period.",
    filters: ["period", "status", "position"],
    columns: [d("added", "Added"), t("name", "Name"), t("phone", "Phone"), t("position", "Position"), t("source", "Source"), t("status", "Status"), d("interviewDate", "Interview date"), n("score", "Avg score (1–10)"),
      n("expectedSalary", "Expected salary", "money"), n("finalSalary", "Final salary", "money"), t("assignedHr", "HR person")],
    maxRows: 100_000,
    query: async ({ from, to, status, position }) => (await candidateRows({ from, to, status: status || undefined, position: position || undefined, ...ALL })).rows,
  },
  {
    id: "hr.onboarding", department: "hr", title: "Onboarding",
    description: "Onboardings now (cancelled left out unless chosen).",
    filters: ["status"],
    columns: [d("started", "Started"), t("name", "Name"), t("designation", "Designation"), t("branch", "Branch"), t("statusLabel", "Status"), n("docsDone", "Documents done"), n("docsRequired", "Documents required"), { key: "linkExpires", label: "Link expires", type: "datetime" }],
    query: async ({ status }) => (await onboardingRows({ status: status || undefined })).rows,
  },
  {
    id: "hr.joiners", department: "hr", title: "Joiners",
    description: "Staff whose date of joining is in the period.",
    filters: ["period", "branch"],
    columns: [d("doj", "Joined"), t("name", "Name"), t("code", "Employee ID"), t("role", "Role"), t("branch", "Branch"), n("baseSalary", "Base salary", "money"), { key: "docsCompleteText", label: "Documents complete" }, d("offerLetterIssuedAt", "Offer letter")],
    maxRows: 100_000,
    query: async ({ from, to, branch }) => (await joinerRows({ from, to, branch, ...ALL })).rows.map((r) => ({ ...r, docsCompleteText: r.docsComplete ? "Yes" : "No" })),
  },
];
