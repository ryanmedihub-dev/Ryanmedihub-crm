// Patient downloads.
import { prpSessionRows } from "@/lib/owner/metrics/surgery";
import Patient from "@/models/Patient";
import { istPeriodBounds } from "@/lib/dates";
import { mergeBranchFilter } from "@/lib/entities";
import { batched } from "@/lib/owner/datasets/batched";
import { PRP_LABELS } from "@/lib/owner/definitions";
import { branchMatch } from "@/lib/owner/matches";
import { PATIENT_FIELDS, duesRows, patientMatch, patientRows } from "@/lib/owner/metrics/patients";

const WHO = [{ key: "name", label: "Name" }, { key: "phone", label: "Phone" }, { key: "branch", label: "Branch" }];
const MONEY = [
  { key: "package", label: "Package", type: "money" },
  { key: "discount", label: "Discount", type: "money" },
  { key: "received", label: "Received", type: "money" },
  { key: "pending", label: "Pending", type: "money" },
];

export const PATIENT_DATASETS = [
  {
    id: "patients",
    department: "patients",
    title: "Patients",
    description: "One row per patient, by visit date (or the date added, or surgery date), with status, agent, counsellor, package and dues.",
    filters: ["period:visit date", "dateField", "branch", "status", "agentId", "counsellorId", "q", "minPending"],
    columns: [
      ...WHO,
      { key: "email", label: "Email" },
      { key: "age", label: "Age", type: "number" },
      { key: "gender", label: "Gender" },
      { key: "profession", label: "Profession" },
      { key: "visitDate", label: "Visit date", type: "date" },
      { key: "statusLabel", label: "Status" },
      { key: "agent", label: "Agent" },
      { key: "counsellor", label: "Counsellor" },
      { key: "techniqueSuggested", label: "Technique suggested" },
      { key: "graftsSuggested", label: "Grafts suggested", type: "number" },
      { key: "technique", label: "Technique" },
      { key: "graftsImplanted", label: "Grafts implanted", type: "number" },
      { key: "surgeryDate", label: "Surgery date", type: "date" },
      { key: "surgeryLocation", label: "Surgery location" },
      ...MONEY,
      { key: "createdAt", label: "Added on", type: "datetime" },
      { key: "createdBy", label: "Added by" },
    ],
    maxRows: 50_000,
    query: async ({ minPending, ...f }, ctx) => {
      const match = await patientMatch({ ...f, minPending: Number(minPending) || 0 }, ctx.entity);
      return batched(Patient.find(match).select(PATIENT_FIELDS).sort({ "personal.visitDate": -1, _id: -1 }).lean().cursor({ batchSize: 1000 }), 1000, patientRows);
    },
  },
  {
    id: "patients.dues",
    department: "patients",
    title: "Patients who owe money",
    description: "Booked patients who still owe part of their package, as recorded on the patient, with their last payment.",
    filters: ["branch"],
    columns: [
      ...WHO,
      { key: "statusLabel", label: "Status" },
      ...MONEY,
      { key: "lastPaymentDate", label: "Last payment", type: "date" },
      { key: "daysSincePayment", label: "Days since last payment", type: "number" },
      { key: "agent", label: "Agent" },
      { key: "counsellor", label: "Counsellor" },
    ],
    maxRows: 50_000,
    query: ({ branch, sort }, ctx) => duesRows({ branch, sort }, ctx),
  },
  {
    id: "patients.prpSessions",
    department: "patients",
    title: "PRP and GFC sessions",
    description: "One row per PRP / GFC / other session in the period: paid (a payment was made) or unpaid (scheduled on the patient, no payment yet). Same rows as the Surgery page's PRP panel.",
    filters: ["period:session date", "branch", "type", "status"],
    columns: [
      { key: "date", label: "Date", type: "date" }, { key: "name", label: "Patient" }, { key: "phone", label: "Phone" }, { key: "branch", label: "Branch" },
      { key: "typeLabel", label: "Type" }, { key: "number", label: "Session no.", type: "number" }, { key: "status", label: "Paid?" },
      { key: "amount", label: "Amount", type: "money" }, { key: "method", label: "Method" },
    ],
    maxRows: 50_000,
    query: ({ from, to, branch, type, status }, ctx) => prpSessionRows({ from, to, branch, type: type || "all", status: status || "all" }, ctx),
  },
];
