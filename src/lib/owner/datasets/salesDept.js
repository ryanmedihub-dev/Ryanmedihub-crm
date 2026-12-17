// Sales department downloads: the same rows as its pages.
import Patient from "@/models/Patient";
import { batched } from "@/lib/owner/datasets/batched";
import { PATIENT_FIELDS, patientMatch, patientRows } from "@/lib/owner/metrics/patients";
import { agentsList, incentives, leadRows, org } from "@/lib/owner/metrics/salesOrg";
import { parseBooks, parseMonth, targetsWithProgress } from "@/lib/owner/metrics/targets";

const n = (key, label, type = "number") => ({ key, label, type });
const t = (key, label) => ({ key, label });
const FIGURES = [n("patientsAdded", "Patients added"), n("appointments", "Appointments"), n("consulted", "Came"), n("converted", "Converted"), n("conversionRate", "Conversion %", "percent"), n("revenue", "Money earned", "money"), n("avgPerConverted", "Money per converted patient", "money")];
const TARGET = [t("targetLabel", "Target on"), n("target", "Target"), n("achievement", "Achieved %", "percent")];
const on = (v) => v === true || v === "1" || v === "true";

export const SALES_DEPT_DATASETS = [
  {
    id: "salesDept.agents", department: "sales", title: "Sales agents",
    description: "One row per agent with team leader, figures in the period and target. The branch filter is the patient's branch.",
    filters: ["period", "branch (patient's)", "tl", "manager", "status", "belowTarget", "noPatientsDays", "q"],
    columns: [t("name", "Agent"), t("employeeId", "Employee ID"), t("branch", "Branch"), t("tl", "Team leader"), t("manager", "Manager"), t("state", "Status"), ...FIGURES, ...TARGET],
    maxRows: 10_000,
    query: async ({ from, to, branch, q, tl, manager, status, belowTarget, noPatientsDays, sort, dir }, ctx) =>
      (await agentsList({ from, to, branch, q, tl, manager, status, belowTarget: on(belowTarget), noPatientsDays: Number(noPatientsDays) || undefined, ...(sort && { sort }), dir, pageSize: 10_000 }, ctx)).rows.map((r) => ({ ...r, state: r.active ? "Active" : "Left" })),
  },
  {
    id: "salesDept.teams", department: "sales", title: "Sales teams",
    description: "One row per team leader: manager, active agents and the team's figures in the period.",
    filters: ["period", "branch (patient's)"],
    columns: [t("tl", "Team leader"), t("manager", "Manager"), n("size", "Active agents"), n("left", "Left, with figures"), t("branchList", "Branches"), ...FIGURES, ...TARGET],
    query: async ({ from, to, branch }, ctx) => (await org({ from, to, branch }, ctx)).teams.map((r) => ({ ...r, branchList: r.branches.join(", ") })),
  },
  {
    id: "salesDept.patients", department: "sales", title: "Patients brought by sales",
    description: "One row per patient with who brought them. agentId: an employee id, \"any\" (default: anyone recorded), \"direct\" (direct clinic) or \"none\" (nobody recorded).",
    filters: ["period:visit date", "dateField", "branch", "agentId", "tl", "status", "q"],
    columns: [t("name", "Patient"), t("phone", "Phone"), t("branch", "Branch"), t("agent", "Agent"), t("tl", "Team leader"), n("visitDate", "Visit date", "date"), t("statusLabel", "Status"), t("counsellor", "Counsellor"),
      n("package", "Package", "money"), n("received", "Received", "money"), n("pending", "Pending", "money"), n("createdAt", "Added on", "datetime")],
    maxRows: 50_000,
    query: async ({ agentId = "any", ...f }, ctx) => batched(Patient.find(await patientMatch({ ...f, agentId }, ctx.entity)).select(PATIENT_FIELDS).sort({ "personal.visitDate": -1, _id: -1 }).lean().cursor({ batchSize: 1000 }), 1000, patientRows),
  },
  {
    id: "salesDept.targets", department: "sales", title: "Sales targets and progress",
    description: "Team leaders' and agents' monthly targets with actual, achievement, pace and projection. year / month: default this month.",
    filters: ["year", "month"],
    columns: [t("type", "Type"), t("name", "Name"), t("metricLabel", "Target on"), n("target", "Target"), n("actual", "Actual"), n("achievement", "Achieved %", "percent"), n("pace", "Pace %", "percent"), n("projected", "Projected month-end"), t("status", "Status")],
    maxRows: 10_000,
    query: async ({ year, month }, ctx) => (await targetsWithProgress({ ...parseMonth({ year, month }), books: parseBooks(undefined, ctx.entity) })).rows
      .filter((r) => r.scope === "tl" || r.scope === "agent").map((r) => ({ ...r, type: r.scope === "tl" ? "Team leader" : "Agent" })),
  },
  {
    id: "salesDept.leads", department: "sales", title: "Enquiries with matched patients",
    description: "Enquiries saved in the CRM in the period, with the patient of the same phone number.",
    filters: ["period:received", "tag", "matched", "q"],
    columns: [n("createdAt", "Received", "datetime"), t("name", "Name"), t("phone", "Phone"), t("location", "Location"), t("tag", "Source"), t("visitPlan", "Visit plan"), n("visitDate", "Visit date", "date"), t("remarks", "Remarks"), t("patient", "Patient"), t("statusLabel", "Patient status"), t("how", "Match")],
    maxRows: 100_000,
    query: async ({ from, to, tag, matched, q }) => (await leadRows({ from, to, tag, matched, q })).rows
      .map((r) => ({ ...r, how: r.credited ? "Became a patient" : r.alreadyPatient ? "Already a patient" : r.patientId ? "Earlier enquiry" : "Not a patient" })),
  },
  {
    id: "salesDept.incentives", department: "sales", title: "Agents' incentives",
    description: "One month per agent: incentives earned on patients, and incentive payables raised, paid, pending. Earned and raised overlap. year / month: default this month.",
    filters: ["year", "month"],
    columns: [t("name", "Agent"), t("employeeId", "Employee ID"), t("branch", "Branch"), t("tl", "Team leader"), n("patients", "Patient incentives"), n("earned", "Earned on patients", "money"), n("raised", "Payable raised", "money"), n("paid", "Paid", "money"), n("pending", "Pending", "money")],
    maxRows: 10_000,
    query: async ({ year, month }, ctx) => (await incentives({ year, month }, ctx)).rows,
  },
];
