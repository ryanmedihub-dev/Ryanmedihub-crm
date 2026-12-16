// Sales downloads.
import Transactions from "@/models/Transactions";
import { ROW_FIELDS, leaderboard, salesDays, salesMatch, salesRows } from "@/lib/owner/metrics/sales";

// Reads a cursor in batches, so names are looked up once per batch and not once per row.
export async function* batched(cursor, size, map) {
  let batch = [];
  for await (const doc of cursor) {
    batch.push(doc);
    if (batch.length === size) {
      yield* await map(batch);
      batch = [];
    }
  }
  if (batch.length) yield* await map(batch);
}

const SPLIT = [
  { key: "transplant", label: "Transplant", type: "money" },
  { key: "service", label: "PRP / GFC & services", type: "money" },
  { key: "medicine", label: "Medicine", type: "money" },
];

export const SALES_DATASETS = [
  {
    id: "sales.transactions",
    department: "sales",
    title: "Patient payments",
    description: "Every payment entry counted as money earned, with patient, procedure, method, account, agent and counsellor.",
    filters: ["period:date", "branch", "category", "procedure", "method", "account", "agentId", "counsellorId", "q"],
    columns: [
      { key: "date", label: "Date", type: "date" },
      { key: "patient", label: "Patient" },
      { key: "phone", label: "Phone" },
      { key: "branch", label: "Branch" },
      { key: "category", label: "Category" },
      { key: "procedure", label: "Procedure" },
      { key: "amount", label: "Amount", type: "money" },
      { key: "discount", label: "Discount", type: "money" },
      { key: "method", label: "Method" },
      { key: "account", label: "Account" },
      { key: "agent", label: "Agent" },
      { key: "counsellor", label: "Counsellor" },
      { key: "enteredBy", label: "Entered by" },
      { key: "remarks", label: "Remarks" },
    ],
    maxRows: 100_000,
    query: async (filters, ctx) =>
      batched(Transactions.find(await salesMatch(filters, ctx.entity)).select(ROW_FIELDS).sort({ date: -1, _id: -1 }).lean().cursor({ batchSize: 1000 }), 1000, salesRows),
  },
  {
    id: "sales.daily",
    department: "sales",
    title: "Sales day by day",
    description: "One row per day: money earned and received, number of payments, and the split by category.",
    filters: ["period:date", "branch"],
    columns: [
      { key: "key", label: "Date" },
      { key: "label", label: "Day" },
      { key: "revenue", label: "Money earned", type: "money" },
      { key: "cashCollected", label: "Cash collected", type: "money" },
      { key: "payments", label: "Payments", type: "number" },
      ...SPLIT,
    ],
    maxRows: 5000,
    query: ({ from, to, branch }, ctx) => salesDays({ from, to, branch, groupBy: "day" }, ctx),
  },
  {
    id: "sales.byAgent",
    department: "sales",
    title: "Sales by agent",
    description: "Payments made in the period by each agent's patients (role = counsellor: each counsellor's), whenever the patient first came.",
    filters: ["period:date", "branch", "role"],
    columns: [
      { key: "name", label: "Name" },
      { key: "empCode", label: "Employee ID" },
      { key: "branch", label: "Branch" },
      { key: "revenue", label: "Money earned", type: "money" },
      ...SPLIT,
      { key: "payingPatients", label: "Patients who paid", type: "number" },
      { key: "payments", label: "Payments", type: "number" },
    ],
    maxRows: 5000,
    query: async ({ from, to, branch, role }, ctx) => {
      const { rows, unattributed } = await leaderboard({ from, to, branch, role: role === "counsellor" ? role : "agent" }, ctx);
      return unattributed.payments ? [...rows, { ...unattributed, name: "Unattributed", payingPatients: unattributed.patients }] : rows;
    },
  },
];
