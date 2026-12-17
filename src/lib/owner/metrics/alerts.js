// Alerts as an assistant tool ("aaj kya dekhna chahiye?") and a download. Stored alert state, not a new figure.
import { list } from "@/lib/owner/alerts/store";

const schema = (properties) => ({ type: "object", properties, additionalProperties: false });
const DEPARTMENTS = ["clinic", "surgery", "sales", "marketing", "finance", "collab", "people", "inventory"];
const PROPS = {
  department: { type: "string", enum: DEPARTMENTS, description: "people = HR & People" },
  severity: { type: "string", enum: ["info", "warning", "critical"] },
  status: { type: "string", enum: ["open", "snoozed", "resolved"], description: "Default open" },
};

export const ALERT_METRICS = [
  {
    id: "alerts.list", department: "alerts", title: "Alerts: what needs attention",
    description: "The panel's alerts now (most severe first): patients stuck, money leaking, data not entered, people falling behind. Each has a title, detail, count, amount, department, books and when it was first / last seen. Use for 'what should I look at today?'.",
    params: schema({ ...PROPS, limit: { type: "integer", minimum: 1, maximum: 50 } }), ai: true,
    run: async ({ limit = 20, ...p }, ctx) => list({ status: p.status || "open", department: p.department, severity: p.severity }, ctx.entity, { page: 1, pageSize: limit }),
  },
];

export const ALERT_DATASETS = [
  {
    id: "alerts.list", department: "tools", title: "Alerts",
    description: "Alerts in the active books with their status (open by default).",
    filters: ["status", "department", "severity", "q"],
    columns: [
      { key: "severity", label: "Severity" }, { key: "department", label: "Department" }, { key: "title", label: "Alert" }, { key: "detail", label: "Detail" },
      { key: "count", label: "Count", type: "number" }, { key: "amount", label: "Amount", type: "money" }, { key: "status", label: "Status" }, { key: "entity", label: "Books" },
      { key: "firstSeenAt", label: "First seen", type: "datetime" }, { key: "lastSeenAt", label: "Last seen", type: "datetime" }, { key: "note", label: "Note" },
    ],
    maxRows: 10_000,
    query: async (f, ctx) => (await list({ status: f.status || "open", department: f.department, severity: f.severity, q: f.q }, ctx.entity, { page: 1, pageSize: 10_000 })).rows,
  },
];
