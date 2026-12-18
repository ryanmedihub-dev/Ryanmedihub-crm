// Surgery and inventory downloads.
import Patient from "@/models/Patient";
import { medicineSales, stockRows } from "@/lib/owner/metrics/inventory";
import { SLOTS } from "@/lib/owner/metrics/team";
import { surgeryMatch, surgeryRows, waitingMatch } from "@/lib/owner/metrics/surgery";
import { batched } from "@/lib/owner/datasets/batched";
import { duesRows } from "@/lib/owner/metrics/patients";

const money = (key, label) => ({ key, label, type: "money" });
const num = (key, label) => ({ key, label, type: "number" });

export const SURGERY_DATASETS = [
  {
    id: "surgery.list",
    department: "surgery",
    title: "Surgeries",
    description: "Surgeries done in the period with the OT team, grafts and payments.",
    filters: ["period:surgery date", "branch", "technique", "location", "doctorId", "missing"],
    columns: [
      { key: "date", label: "Surgery date", type: "date" }, { key: "name", label: "Patient" }, { key: "phone", label: "Phone" }, { key: "branch", label: "Branch" },
      { key: "location", label: "Location" }, num("ot", "OT"), { key: "technique", label: "Technique" }, num("graftsNeeded", "Grafts needed"), num("graftsImplanted", "Grafts implanted"),
      { key: "donorCondition", label: "Donor condition" }, ...SLOTS.map(([key, label]) => ({ key, label })),
      money("package", "Package"), money("received", "Paid"), money("pending", "Pending"),
    ],
    maxRows: 50_000,
    query: async function* ({ from, to, branch, technique, location, doctorId, missing }, ctx) {
      const cursor = Patient.find(await surgeryMatch({ from, to, branch, technique, location, doctorId, missing }, ctx.entity))
        .select("personal.name personal.phone personal.branch surgery payments.totalAmount payments.amountReceived payments.pendingAmount").sort({ "surgery.surgeryDate": 1, _id: 1 }).lean().cursor();
      yield* batched(cursor, 500, surgeryRows);
    },
  },
  {
    id: "surgery.upcoming",
    department: "surgery",
    title: "Waiting for a surgery date",
    description: "Paid patients (full or booking) with no surgery date yet, as of now. Only patients who visited on or after 1 Jan 2026.",
    filters: ["branch"],
    columns: [
      { key: "name", label: "Patient" }, { key: "phone", label: "Phone" }, { key: "branch", label: "Branch" }, { key: "statusLabel", label: "Status" },
      money("package", "Package"), money("received", "Paid"), money("pending", "Pending"), { key: "counsellor", label: "Counsellor" }, { key: "agent", label: "Agent" },
      { key: "lastPaymentDate", label: "Last payment", type: "date" }, num("daysSincePayment", "Days since last payment"),
    ],
    maxRows: 50_000,
    query: ({ branch }, ctx) => duesRows({ sort: "oldest", match: waitingMatch({ branch }, ctx.entity) }, ctx),
  },
  {
    id: "inventory.stock",
    department: "inventory",
    title: "Stock",
    description: "Stock items now. Not split by branch: location is as typed on the item.",
    filters: ["location", "status", "q", "inStock"],
    columns: [
      { key: "name", label: "Item" }, { key: "location", label: "Location" }, num("qty", "Quantity"), { key: "unit", label: "Unit" }, money("mrp", "MRP"), money("cost", "Purchase cost"),
      money("value", "Value at cost"), { key: "expiry", label: "Expiry", type: "date" }, num("daysToExpiry", "Days to expiry"), { key: "state", label: "Alert" }, { key: "vendors", label: "Vendors" },
      { key: "updatedAt", label: "Last updated", type: "datetime" },
    ],
    maxRows: 50_000,
    query: ({ location, status, q, inStock }) => stockRows({ location, status: status || "all", q, inStock: inStock === true || inStock === "true" || inStock === "1" }),
  },
  {
    id: "inventory.medicineSales",
    department: "inventory",
    title: "Medicine sales",
    description: "Medicine sold in the period by medicine: units, revenue, average price.",
    filters: ["period", "branch"],
    columns: [{ key: "label", label: "Medicine" }, { key: "location", label: "Stock location" }, num("units", "Units"), num("sales", "Sales"), money("revenue", "Revenue"), money("avgPrice", "Average price")],
    maxRows: 50_000,
    query: async ({ from, to, branch }, ctx) => (await medicineSales({ from, to, branch, groupBy: "medicine" }, ctx)).rows,
  },
];
