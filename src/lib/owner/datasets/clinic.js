// Clinic downloads: the same rows as its pages. The appointments list downloads the "patients" dataset.
import Patient from "@/models/Patient";
import { batched } from "@/lib/owner/datasets/batched";
import { CONSULT_FIELDS, consultMatch, consultRows, counsellorsAll, duesList, followUpRows } from "@/lib/owner/metrics/clinic";

const n = (key, label, type = "number") => ({ key, label, type });
const t = (key, label) => ({ key, label });
const num = (v) => (v === undefined || v === "" || Number.isNaN(Number(v)) ? undefined : Number(v));
const WHO = [t("name", "Patient"), t("phone", "Phone"), t("branch", "Branch")];
const STAFF = [t("counsellor", "Counsellor"), t("agent", "Agent")];

export const CLINIC_DATASETS = [
  {
    id: "clinic.consultations", department: "clinic", title: "Consultations",
    description: "Patients who came for consultation, by visit date, with what was suggested and what they chose.",
    filters: ["period:visit date", "branch", "counsellorId", "agentId", "technique", "status", "q"],
    columns: [...WHO, n("visitDate", "Visit date", "date"), ...STAFF, t("techniqueSuggested", "Technique suggested"), n("graftsSuggested", "Grafts suggested"), n("quoted", "Package quoted", "money"), n("finalPackage", "Final package", "money"),
      t("ready", "Ready for surgery"), t("statusLabel", "Status"), n("firstPaymentDate", "First payment", "date"), n("received", "Received", "money"), n("discount", "Discount", "money"), n("pending", "Pending", "money")],
    maxRows: 50_000,
    query: async (f, ctx) => batched(Patient.find(await consultMatch(f, ctx.entity)).select(CONSULT_FIELDS).sort({ "personal.visitDate": -1, _id: -1 }).lean().cursor({ batchSize: 1000 }), 1000, (docs) => consultRows(docs, ctx)),
  },
  {
    id: "clinic.counsellors", department: "clinic", title: "Counsellors",
    description: "One row per counsellor with the period's figures and target. The branch filter is the patient's branch.",
    filters: ["period", "branch (patient's)"],
    columns: [t("name", "Counsellor"), t("employeeId", "Employee ID"), t("branch", "Branch"), t("state", "Status"), n("counselled", "Counselled"), n("converted", "Converted"), n("conversionRate", "Conversion %", "percent"), n("packageValue", "Package value sold", "money"),
      n("avgPackage", "Average package", "money"), n("revenue", "Paid by their patients", "money"), t("targetLabel", "Target on"), n("target", "Target"), n("achievement", "Achieved %", "percent")],
    maxRows: 10_000,
    query: async ({ from, to, branch }, ctx) => (await counsellorsAll({ from, to, branch }, ctx)).rows.map((r) => ({ ...r, state: r.active ? "Active" : "Left" })),
  },
  {
    id: "clinic.followUps", department: "clinic", title: "Patients to call back",
    description: "As of now: consulted and not converted, and bookings with no recent payment.",
    filters: ["reason", "branch", "counsellorId", "minDays", "maxDays", "payDays", "age", "q"],
    columns: [t("reasonLabel", "Reason"), n("days", "Days waiting"), ...WHO, n("visitDate", "Visit date", "date"), n("lastPaymentDate", "Last payment", "date"), n("package", "Package", "money"), n("received", "Received", "money"), n("pending", "Pending", "money"), ...STAFF],
    maxRows: 50_000,
    query: async ({ reason, branch, counsellorId, minDays, maxDays, payDays, age, q }, ctx) => (await followUpRows({ reason, branch, counsellorId, minDays: num(minDays), maxDays: num(maxDays), payDays: num(payDays), age, q }, ctx)).rows,
  },
  {
    id: "clinic.dues", department: "clinic", title: "Dues with age",
    description: "Booked patients who still owe money, as of now, with days since their last payment.",
    filters: ["branch", "bucket", "counsellorId", "status", "noPaymentDays", "minPending", "q"],
    columns: [...WHO, t("statusLabel", "Status"), n("package", "Package", "money"), n("discount", "Discount", "money"), n("received", "Received", "money"), n("pending", "Pending", "money"), n("lastPaymentDate", "Last payment", "date"), n("daysSincePayment", "Days since last payment"), ...STAFF],
    maxRows: 50_000,
    query: async ({ branch, bucket, counsellorId, status, noPaymentDays, minPending, q }, ctx) => (await duesList({ branch, bucket, counsellorId, status, noPaymentDays: num(noPaymentDays), minPending: num(minPending), q }, ctx)).rows,
  },
];
