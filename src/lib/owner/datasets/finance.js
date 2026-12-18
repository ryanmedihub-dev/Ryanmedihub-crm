// Finance downloads. Rows come from the same libs as the pages; nothing here computes a figure.
import AccountTransfer from "@/models/AccountTransfer";
import Advance from "@/models/Advance";
import Payable from "@/models/Payable";
import Receivable from "@/models/Receivable";
import SuspenseEntry from "@/models/SuspenseEntry";
import Transactions from "@/models/Transactions";
import { mergeBranchFilter, ENTITY_DATE_FIELD } from "@/lib/entities";
import { buildPayableAggregationStages } from "@/lib/payableAggregation";
import { buildReceivableAggregationStages } from "@/lib/receivableAggregation";
import { advanceRemainingStages } from "@/lib/finance/reports/closeBookOverview";
import { batched } from "@/lib/owner/datasets/batched";
import { withBooks } from "@/lib/owner/matches";
import { dateMatch } from "@/lib/owner/periods";
import { EXPENSE_LIST_FIELDS, FINANCE_METRICS, cashBank, expenseRow, finBranch, paymentsMatch } from "@/lib/owner/metrics/finance";

const money = (key, label) => ({ key, label, type: "money" });
const text = (key, label) => ({ key, label });
const date = (key, label) => ({ key, label, type: "date" });
const m2 = (n) => Math.round((n || 0) * 100) / 100;

// One row per open obligation, with paid / pending from the shared aggregation.
const openRows = (Model, stages, branch, entity) => Model.aggregate([
  { $match: mergeBranchFilter(entity, { isCancelled: false, ...(branch && { branch }) }, "branch", ENTITY_DATE_FIELD.Payable) },
  ...stages,
  { $match: { pending: { $gt: 0.005 } } },
  { $sort: { pending: -1 } },
]);

export const FINANCE_DATASETS = [
  {
    id: "finance.pnl", department: "finance", title: "Profit and loss",
    description: "Close-book P&L for the period: income, expense by head (direct + payables raised), profit.",
    filters: ["period", "branch"],
    columns: [text("line", "Line"), money("direct", "Direct entries"), money("payable", "Payables raised"), money("amount", "Amount")],
    query: async ({ from, to, branch }, ctx) => {
      const p = await FINANCE_METRICS.find((m) => m.id === "finance.pnl").run({ from, to, branch }, ctx);
      return [
        { line: "Income", amount: p.income },
        ...p.heads.map((h) => ({ line: `Expense: ${h.label}`, direct: h.direct, payable: h.payable, amount: h.amount })),
        { line: "Total expense", amount: p.expense },
        { line: "Profit", amount: p.profit },
      ];
    },
  },
  {
    id: "finance.cashBank", department: "finance", title: "Cash and bank",
    description: "Balance now of each account, and its last closed period.",
    filters: ["branch"],
    columns: [text("account", "Account"), text("type", "Type"), money("balance", "Balance"), date("lastClosed", "Closed up to"), text("closeLabel", "Close status"), text("note", "Note")],
    query: async ({ branch }, ctx) => (await cashBank({ branch }, ctx)).rows.map((r) => ({
      ...r, type: r.type === "loan" ? "Loan account (money with the financier)" : "Cash / bank", note: r.misrouted ? "Has entries of the other books" : r.otherBooks ? "Other books' account" : "",
    })),
  },
  {
    id: "finance.expenseTransactions", department: "finance", title: "Payments made",
    description: "Every payment out in the period (the cash-flow payments).",
    filters: ["period", "branch", "head", "subType", "method", "account", "q"],
    columns: [date("date", "Date"), text("head", "Head"), text("subType", "Sub-type"), text("payee", "Paid to"), text("branch", "Branch"), money("amount", "Amount"), text("method", "Method"), text("account", "Account"), text("enteredBy", "Entered by"), text("remarks", "Remarks")],
    maxRows: 100_000,
    query: async function* (p, ctx) {
      const cursor = Transactions.find(paymentsMatch(p, ctx.entity)).select(EXPENSE_LIST_FIELDS).sort({ date: 1, _id: 1 }).lean().cursor();
      yield* batched(cursor, 1000, (rows) => rows.map(expenseRow));
    },
  },
  {
    id: "finance.receivables", department: "finance", title: "Money to receive",
    description: "Every open receivable now, with received and pending.",
    filters: ["branch"],
    columns: [text("party", "Owed by"), text("category", "Category"), text("purpose", "Purpose"), text("branch", "Branch"), date("createdAt", "Raised"), date("dueDate", "Due"), money("total", "Amount"), money("received", "Received"), money("pending", "Pending"), text("age", "Age")],
    maxRows: 50_000,
    query: async ({ branch }, ctx) => (await openRows(Receivable, buildReceivableAggregationStages(Transactions.collection.name), finBranch(branch), ctx.entity)).map((r) => ({
      party: r.payer?.label || "", category: r.revenueCategory || "", purpose: r.purpose || "", branch: r.branch || "", createdAt: r.createdAt, dueDate: r.dueDate || null,
      total: m2(r.totalAmount), received: m2(r.received ?? r.totalAmount - r.pending), pending: m2(r.pending), age: r.ageingBucket || "",
    })),
  },
  {
    id: "finance.payables", department: "finance", title: "Money to pay",
    description: "Every open payable now, with paid and pending.",
    filters: ["branch"],
    columns: [text("payee", "Owed to"), text("purpose", "Purpose"), text("head", "Head"), text("branch", "Branch"), date("createdAt", "Raised"), date("dueDate", "Due"), money("total", "Amount"), money("paid", "Paid"), money("pending", "Pending"), text("status", "Status"), text("age", "Age")],
    maxRows: 50_000,
    query: async ({ branch }, ctx) => (await openRows(Payable, buildPayableAggregationStages(Transactions.collection.name), finBranch(branch), ctx.entity)).map((r) => ({
      payee: r.payee?.label || "", purpose: r.purpose || "", head: r.expenseSubType || r.expenseCategory || "", branch: r.branch || "", createdAt: r.createdAt, dueDate: r.dueDate || null,
      total: m2(r.totalAmount), paid: m2(Math.min(r.paid, r.totalAmount)), pending: m2(r.pending), status: r.status || "", age: r.ageingBucket || "",
    })),
  },
  {
    id: "finance.advances", department: "finance", title: "Advances open",
    description: "Advances given that are not fully recovered or settled yet.",
    filters: ["branch"],
    columns: [date("date", "Date"), text("party", "Given to"), text("branch", "Branch"), text("account", "Account"), money("amount", "Amount"), money("remaining", "Still open"), text("remarks", "Remarks")],
    maxRows: 50_000,
    query: async ({ branch }, ctx) => (await Advance.aggregate([...advanceRemainingStages({ branch: finBranch(branch), entity: ctx.entity }), { $sort: { date: -1 } }])).map((r) => ({
      date: r.date, party: r.party?.label || "", branch: r.branch || "", account: r.account || "", amount: m2(r.amount), remaining: m2(r.remaining), remarks: r.remarks || "",
    })),
  },
  {
    id: "finance.borrowings", department: "finance", title: "Borrowings open",
    description: "Borrowing payables (money we borrowed) still to repay.",
    filters: ["branch"],
    columns: [text("payee", "Lender"), text("branch", "Branch"), date("createdAt", "Raised"), money("total", "Amount"), money("paid", "Repaid"), money("pending", "Pending")],
    maxRows: 50_000,
    query: async ({ branch }, ctx) => (await Payable.aggregate([
      { $match: mergeBranchFilter(ctx.entity, { isCancelled: false, expenseCategory: "Borrowings", ...(finBranch(branch) && { branch: finBranch(branch) }) }, "branch", ENTITY_DATE_FIELD.Payable) },
      ...buildPayableAggregationStages(Transactions.collection.name), { $match: { pending: { $gt: 0.005 } } }, { $sort: { pending: -1 } },
    ])).map((r) => ({ payee: r.payee?.label || "", branch: r.branch || "", createdAt: r.createdAt, total: m2(r.totalAmount), paid: m2(Math.min(r.paid, r.totalAmount)), pending: m2(r.pending) })),
  },
  {
    id: "finance.contras", department: "finance", title: "Transfers between accounts",
    description: "Money moved between our own accounts in the period.",
    filters: ["period", "branch"],
    columns: [date("date", "Date"), text("from", "From"), text("to", "To"), money("amount", "Amount"), text("branch", "Branch"), text("kind", "Kind"), text("reference", "Reference"), text("remarks", "Remarks"), text("by", "Entered by")],
    maxRows: 50_000,
    query: async ({ from, to, branch }, ctx) => (await AccountTransfer.find(withBooks(ctx.entity, { isCancelled: { $ne: true }, date: dateMatch({ from, to }), ...(finBranch(branch) && { branch: finBranch(branch) }) }, "branch", "AccountTransfer")).sort({ date: 1 }).lean()).map((t) => ({
      date: t.date, from: t.fromAccount, to: t.toAccount, amount: m2(t.amount), branch: t.branch || "", kind: t.transferKind || "", reference: t.reference || "", remarks: t.remarks || "", by: t.createdBy?.name || "",
    })),
  },
  {
    id: "finance.suspense", department: "finance", title: "Suspense entries open",
    description: "Suspense entries not resolved yet.",
    filters: ["branch"],
    columns: [date("date", "Date"), text("account", "Account"), text("direction", "In / out"), money("amount", "Amount"), text("branch", "Branch"), text("reference", "Reference"), text("remarks", "Remarks")],
    maxRows: 50_000,
    query: async ({ branch }, ctx) => (await SuspenseEntry.find(mergeBranchFilter(ctx.entity, { isCancelled: { $ne: true }, isResolved: { $ne: true }, ...(finBranch(branch) && { branch: finBranch(branch) }) })).sort({ date: -1 }).lean()).map((e) => ({
      date: e.date, account: e.account, direction: e.direction === "OUT" ? "Out" : "In", amount: m2(e.amount), branch: e.branch || "", reference: e.reference || "", remarks: e.remarks || "",
    })),
  },
];
