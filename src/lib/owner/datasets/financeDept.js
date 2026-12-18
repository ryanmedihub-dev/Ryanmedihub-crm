// Finance department downloads (v2 part 10): the same rows as the pages.
import Transactions from "@/models/Transactions";
import { batched } from "@/lib/owner/datasets/batched";
import { computeLedger } from "@/lib/finance/reports/ledger";
import { describeLedgerRow, ledgerType } from "@/lib/owner/financeText";
import { finBranch } from "@/lib/owner/metrics/finance";
import { FINANCE_DEPT_METRICS, patientNames, readableAccount, transactionsMatch, txnRow } from "@/lib/owner/metrics/financeDept";
import { FINANCE_DOC_METRICS } from "@/lib/owner/metrics/financeDocs";

const t = (key, label) => ({ key, label });
const m = (key, label) => ({ key, label, type: "money" });
const n = (key, label) => ({ key, label, type: "number" });
const d = (key, label) => ({ key, label, type: "date" });
const dt = (key, label) => ({ key, label, type: "datetime" });
const metric = (id) => [...FINANCE_DEPT_METRICS, ...FINANCE_DOC_METRICS].find((x) => x.id === id);
const run = (id, p, ctx) => metric(id).run(p, ctx);
const num = (v) => (v === undefined || v === "" ? undefined : Number(v));
const TXN_FIELDS = "date createdAt transactionCategory costType procedure expense expenseType patient patientName expenseGiver.name branch amount discount method furtherMode isSettlement approvalStatus isReversed reversalOf payableId receivableId receivableAllocations.receivableId externalParty.direction externalParty.name createdBy.name remarks";

export const FINANCE_DEPT_DATASETS = [
  {
    id: "finance.transactions", department: "finance", title: "Every finance entry",
    description: "Every transaction in the period with the page's filters (all categories and approval states).",
    filters: ["period", "dateField", "branch", "category", "costType", "head", "subType", "procedure", "method", "account", "enteredBy", "flag", "backDated", "minAmount", "maxAmount", "q"],
    columns: [d("date", "Date"), dt("createdAt", "Entered at"), t("category", "Category"), t("costType", "In / out"), t("head", "Head / procedure"), t("subType", "Sub-type"), t("party", "Patient / payee"), t("branch", "Branch"),
      m("amount", "Amount"), m("discount", "Discount"), t("method", "Method"), t("account", "Account"), t("flags", "Flags"), t("payableId", "Payable"), t("receivableId", "Receivable"), t("enteredBy", "Entered by"), t("remarks", "Remarks"), t("id", "Record ID")],
    maxRows: 100_000,
    query: async function* ({ minAmount, maxAmount, backDated, ...f }, ctx) {
      const match = transactionsMatch({ ...f, minAmount: num(minAmount), maxAmount: num(maxAmount), backDated: num(backDated) }, ctx.entity);
      const cursor = Transactions.find(match).select(TXN_FIELDS).sort({ date: 1, _id: 1 }).lean().cursor({ batchSize: 1000 });
      yield* batched(cursor, 1000, async (rows) => { const names = await patientNames(rows); return rows.map((r) => txnRow(r, names)); });
    },
  },
  {
    id: "finance.accountLedger", department: "finance", title: "Account ledger",
    description: "One account's ledger with the same columns as the admin close-book download: opening, every entry with running balance, closing.",
    filters: ["period", "branch", "account", "category", "method"],
    columns: [t("Date", "Date"), t("Account", "Account"), t("Transaction ID", "Transaction ID"), t("Type", "Type"), t("Category", "Category"), t("Patient", "Patient"), t("Patient Phone", "Patient Phone"), t("Patient ID", "Patient ID"),
      t("Procedure", "Procedure"), t("Expense Head", "Expense Head"), t("Expense Type", "Expense Type"), t("Description", "Description"), t("Method", "Method"), t("Branch", "Branch"), t("Reference", "Reference"), t("Remarks", "Remarks"),
      m("Money In", "Money In"), m("Money Out", "Money Out"), m("Balance", "Balance"), t("Record ID", "Record ID")],
    maxRows: 100_000,
    query: async function* ({ from, to, branch, account, category, method }, ctx) {
      await readableAccount(account, ctx.entity);
      const args = { accounts: [account], from, to, transactionCategory: category || "", method: method || "", branch: finBranch(branch), limit: 2000, entity: ctx.entity };
      const first = await computeLedger({ ...args, page: 1 }, { lockReasons: false });
      yield { Date: from, Description: "Opening balance", Balance: first.openingBalance };
      for (let page = 1, l = first; ; ) {
        for (const r of l.rows) {
          const special = r.isContra || r.isSuspense;
          yield {
            Date: r.date ? new Date(r.date).toISOString().slice(0, 10) : "", Account: r.account, "Transaction ID": special ? "" : r.paymentId || "", Type: ledgerType(r), Category: special ? "" : r.transactionCategory || "",
            Patient: r.patientName || "", "Patient Phone": r.patientPhone ? String(r.patientPhone) : "", "Patient ID": r.patient ? String(r.patient) : "", Procedure: r.procedure || "", "Expense Head": r.expense || "", "Expense Type": r.expenseType || "",
            Description: describeLedgerRow(r), Method: special ? "" : (r.method || "").replace(/_/g, " "), Branch: r.isContra ? "" : r.branch || "", Reference: r.reference || "", Remarks: r.remarks || "",
            "Money In": r.signedAmount > 0 ? r.signedAmount : null, "Money Out": r.signedAmount < 0 ? Math.abs(r.signedAmount) : null, Balance: r.runningBalance ?? null, "Record ID": String(r._id || ""),
          };
        }
        if (page >= l.pagination.totalPages) break;
        page += 1;
        l = await computeLedger({ ...args, page }, { lockReasons: false });
      }
      yield { Date: to, Description: "Closing balance", "Money In": first.totalIn, "Money Out": first.totalOut, Balance: first.closingBalance };
    },
  },
  {
    id: "finance.balanceSheet", department: "finance", title: "Balance sheet",
    description: "Per account for the period: opening, money in, money out, closing, entries, transfers.",
    filters: ["period", "branch"],
    columns: [t("account", "Account"), m("openingBalance", "Opening"), m("totalIn", "Money in"), m("totalOut", "Money out"), m("closingBalance", "Closing"), n("transactionCount", "Entries"), n("contraCount", "Transfers"), n("suspenseCount", "Suspense")],
    query: async ({ from, to, branch }, ctx) => {
      const s = await run("finance.balanceSheet", { from, to, branch }, ctx);
      return [...s.rows, { account: "Total", ...s.grandTotal }];
    },
  },
  {
    id: "finance.cashFlow", department: "finance", title: "Cash flow",
    description: "Receipts and payments per day, week or month in the period, with the totals.",
    filters: ["period", "branch"],
    columns: [t("label", "Period"), m("receipts", "Receipts"), m("payments", "Payments"), m("net", "Difference")],
    query: async ({ from, to, branch }, ctx) => {
      const c = await run("finance.cashFlow", { from, to, branch }, ctx);
      return [...c.trend, { label: "Total", receipts: c.receipts, payments: c.payments, net: c.balanceLeft }];
    },
  },
  {
    id: "finance.periodStatus", department: "finance", title: "Period close status",
    description: "Per account: last closed period, by whom and when, its opening, reopens, opening balance entered.",
    filters: ["branch"],
    columns: [t("account", "Account"), d("closedFrom", "Last closed from"), d("closedTo", "Last closed to"), t("closedBy", "Closed by"), dt("closedAt", "Closed at"), m("closedOpening", "Opening used"), m("closedClosing", "Closing"),
      m("seedAmount", "Opening balance entered"), d("seedAsOf", "As of"), n("reopens", "Reopened"), t("behind", "Not closed for last month")],
    query: async ({ branch }, ctx) => (await run("finance.periodStatus", { branch }, ctx)).rows.map((r) => ({
      account: r.account, closedFrom: r.lastClosed?.from, closedTo: r.lastClosed?.to, closedBy: r.lastClosed?.by, closedAt: r.lastClosed?.at, closedOpening: r.lastClosed?.opening, closedClosing: r.lastClosed?.closing,
      seedAmount: r.opening?.amount, seedAsOf: r.opening?.asOf, reopens: r.reopens.length, behind: r.behind ? "Yes" : "",
    })),
  },
  {
    id: "finance.vendors", department: "finance", title: "Vendors",
    description: "Every vendor: paid in the period, payments, last payment, pending payables now.",
    filters: ["period", "branch", "q"],
    columns: [t("name", "Vendor"), t("dealsIn", "Deals in"), t("gst", "GST no."), t("contact", "Contact"), m("paid", "Paid in period"), n("payments", "Payments"), d("last", "Last payment"), m("pending", "Pending now"), n("openPayables", "Open payables")],
    query: async ({ from, to, branch, q }, ctx) => (await run("finance.vendors", { from, to, branch, q, pageSize: 100_000 }, ctx)).rows,
  },
  {
    id: "finance.audit", department: "finance", title: "Finance audit",
    description: "action deleted / edited / backDated / closedPeriod, with the page's filters.",
    filters: ["period", "branch", "action", "user", "type"],
    columns: [dt("at", "When"), t("action", "What"), t("type", "Record type"), t("what", "Record"), t("by", "By"), t("branch", "Branch"), d("date", "Entry date"), n("daysLate", "Days late"), m("amount", "Amount"), t("changes", "Changes / snapshot"), t("recordId", "Record ID")],
    maxRows: 50_000,
    query: async function* ({ from, to, branch, action = "deleted", user, type }, ctx) {
      for (let page = 1; ; page += 1) {
        const r = await run("finance.audit", { from, to, branch, action, user, type, page, pageSize: 1000 }, ctx);
        yield* r.rows.map((x) => ({
          at: x.at || x.createdAt, action, type: x.type || "Transaction", what: x.what || x.name || [x.category, x.head, x.party].filter(Boolean).join(" · "), by: x.by || x.enteredBy, branch: x.branch, date: x.date, daysLate: x.daysLate, amount: x.amount,
          changes: x.fields ? x.fields.map((f) => `${f.name}: ${f.from} → ${f.to}`).join("; ") : x.snapshot ? JSON.stringify(x.snapshot) : "", recordId: x.recordId || x.transactionId || x.id,
        }));
        if (page * 1000 >= r.total) break;
      }
    },
  },
];
