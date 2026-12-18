// entity: exempt — alert rules read all books; each finding is tagged with its books (booksOf / entityOfRow) and the API filters by the active books.
// Finance: money leaking (discounts, deletions, back-dated entries), dues, unsorted entries, books not
// closed, negative balances, expense spikes, a day with no entries. Figures reuse the finance libs.
import { getAccountsCloseStatus } from "@/lib/finance/reports/closeStatus";
import DeleteLog from "@/models/DeleteLog";
import Patient from "@/models/Patient";
import Payable from "@/models/Payable";
import Receivable from "@/models/Receivable";
import SuspenseEntry from "@/models/SuspenseEntry";
import Transactions from "@/models/Transactions";
import { RENT_PURPOSES, EMPLOYEE_PURPOSES } from "@/constants/payableGroups";
import { getAccountRollup } from "@/lib/accountRollup";
import { MAIN_BRANCHES } from "@/lib/branches";
import { buildPayableAggregationStages } from "@/lib/payableAggregation";
import { buildReceivableAggregationStages } from "@/lib/receivableAggregation";
import { expenseTxnMatch, revenueTxnMatch } from "@/lib/owner/matches";
import { booksOf, branchParam, finding, groupBy, groupFindings, plural, rupees } from "@/lib/owner/alerts/findings";
import { daysAgo, istDayOfMonth, istDayRange, istHour, istStart, isoWeek } from "@/lib/owner/alerts/time";
import { addDays } from "@/lib/owner/periods";

const fmt = (d) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
const txItem = (t, sub) => ({ type: "transaction", id: String(t._id), label: t.patientName || t.expense || t.procedure || "Entry", sub, href: `/owner/finance/transactions/${t._id}` });
const PAYABLE_GROUP = (purpose) => (RENT_PURPOSES.includes(purpose) ? "rent" : EMPLOYEE_PURPOSES.includes(purpose) ? "employees" : "other");
const GROUP_LABEL = { rent: "Rent & utilities", employees: "Employees", other: "Other" };

// Pure: is a discount big? (discount ≥ sharePercent % of the gross, or ≥ minAmount)
export const bigDiscount = ({ amount, discount }, { sharePercent, minAmount }) => discount > 0 && (discount >= minAmount || (discount / ((amount || 0) + discount)) * 100 >= sharePercent);
// Pure: an expense head's last 7 days vs its average week over the weeks before.
export const expenseSpiked = ({ last7, before }, { weeks, ratio, minAmount }) => last7 >= minAmount && last7 > ratio * (before / weeks);
// Pure: the last closed period ends before the previous month (it isn't closed).
export const notClosedSince = (lastClosedEnd, now) => {
  const firstOfMonth = istStart(`${istDayRange(now, 0).day.slice(0, 8)}01`);
  return !lastClosedEnd || new Date(lastClosedEnd) < new Date(firstOfMonth.getTime() - 12 * 3_600_000);
};

export const FINANCE_RULES = [
  {
    id: "finance.bigDiscount", department: "finance", title: "Big discounts",
    description: "Payments in the last N days with a discount of at least sharePercent % of the gross or at least minAmount.",
    defaultSeverity: "warning", settings: { days: 2, sharePercent: 20, minAmount: 25_000 },
    run: async (s, { now }) => {
      const rows = (await Transactions.find({ ...revenueTxnMatch(), date: { $gte: istStart(addDays(istDayRange(now, 0).day, 1 - s.days)) }, discount: { $gt: 0 } })
        .select("date branch amount discount patientName procedure createdBy.name").sort({ discount: -1 }).lean()).filter((t) => bigDiscount(t, s));
      return groupFindings(FINANCE_RULES[0], rows, {
        scopeOf: (t) => `branch:${t.branch || "No branch"}`, keyOf: (t) => `transaction:${t._id}`, booksOf: (t) => booksOf(t.branch, t.date),
        build: (list, { label }) => ({
          title: `${plural(list.length, "big discount")} in ${s.days} days · ${label}`,
          detail: `${rupees(list.reduce((t, x) => t + x.discount, 0))} given in discounts.`,
          amount: list.reduce((t, x) => t + x.discount, 0),
          href: `/owner/finance/revenue?branch=${encodeURIComponent(branchParam(label))}&discounted=1&preset=last7`,
          items: list.map((t) => txItem(t, `${fmt(t.date)} · ${rupees(t.discount)} off ${rupees(t.amount + t.discount)} · by ${t.createdBy?.name || "?"}`)),
        }),
      });
    },
  },
  {
    id: "finance.deletedEntries", department: "finance", title: "Finance entries deleted",
    description: "Transactions, payables or receivables deleted in the last N days.",
    defaultSeverity: "critical", settings: { days: 2 },
    run: async (s, { now }) => {
      const rows = await DeleteLog.find({ entityType: { $in: ["Transaction", "Payable", "Receivable"] }, deletedAt: { $gte: daysAgo(now, s.days) } }).sort({ deletedAt: -1 }).lean();
      return groupFindings(FINANCE_RULES[1], rows, {
        scopeOf: () => "company", keyOf: (d) => `${d.entityType.toLowerCase()}:${d.entityId}:${d._id}`, booksOf: (d) => booksOf(d.branch, d.entityDetails?.date || d.deletedAt),
        build: (list) => ({
          title: `${plural(list.length, "finance entry", "finance entries")} deleted in ${s.days} days`,
          detail: `By ${[...new Set(list.map((d) => d.deletedBy?.name).filter(Boolean))].join(", ") || "unknown"}.`,
          href: "/owner/finance/audit?action=deleted",
          items: list.map((d) => ({ type: d.entityType.toLowerCase(), id: d.entityId, label: d.entityName || d.entityType, sub: `${d.entityType} · ${fmt(d.deletedAt)} · by ${d.deletedBy?.name || "?"}`, href: "/owner/finance/audit?action=deleted" })),
        }),
      });
    },
  },
  {
    id: "finance.backDated", department: "finance", title: "Back-dated entries",
    description: "Entries created in the last N days dated more than lagDays days before they were entered (IST).",
    defaultSeverity: "warning", settings: { days: 2, lagDays: 3 },
    run: async (s, { now }) => {
      const rows = await Transactions.aggregate([
        { $match: { createdAt: { $gte: daysAgo(now, s.days) } } },
        { $match: { $expr: { $gt: [{ $dateDiff: { startDate: "$date", endDate: "$createdAt", unit: "day", timezone: "Asia/Kolkata" } }, s.lagDays] } } },
        { $sort: { createdAt: -1 } },
        { $project: { date: 1, createdAt: 1, branch: 1, amount: 1, patientName: 1, expense: 1, procedure: 1, "createdBy.name": 1 } },
      ]);
      return groupFindings(FINANCE_RULES[2], rows, {
        scopeOf: (t) => `branch:${t.branch || "No branch"}`, keyOf: (t) => `transaction:${t._id}`, booksOf: (t) => booksOf(t.branch, t.date),
        build: (list, { label }) => ({
          title: `${plural(list.length, "back-dated entry", "back-dated entries")} · ${label}`,
          detail: `Entered in the last ${s.days} days with a date more than ${s.lagDays} days earlier.`,
          href: `/owner/finance/transactions?branch=${encodeURIComponent(branchParam(label))}&backDated=${s.lagDays}`,
          items: list.map((t) => txItem(t, `${rupees(t.amount)} dated ${fmt(t.date)}, entered ${fmt(t.createdAt)} by ${t.createdBy?.name || "?"}`)),
        }),
      });
    },
  },
  {
    id: "finance.payablesOverdue", department: "finance", title: "Payables overdue",
    description: "Open payables past their due date, one alert per group (rent & utilities, employees, other). Critical when one is more than criticalDays overdue.",
    defaultSeverity: "warning", settings: { criticalDays: 30 },
    run: async (s, { now }) => {
      const rows = await Payable.aggregate([
        { $match: { isCancelled: false, dueDate: { $lt: now } } },
        ...buildPayableAggregationStages(Transactions.collection.name),
        { $match: { status: "Overdue", pending: { $gt: 0.005 } } },
        { $sort: { daysOverdue: -1 } },
        { $project: { payee: 1, purpose: 1, branch: 1, createdAt: 1, dueDate: 1, pending: 1, daysOverdue: 1 } },
      ]);
      return groupFindings(FINANCE_RULES[3], rows, {
        scopeOf: (p) => `payables:${PAYABLE_GROUP(p.purpose)}`, keyOf: (p) => `payable:${p._id}`, booksOf: (p) => booksOf(p.branch, p.createdAt),
        build: (list, { label }) => {
          const amount = list.reduce((t, p) => t + p.pending, 0);
          return {
            severity: list.some((p) => p.daysOverdue > s.criticalDays) ? "critical" : "warning",
            title: `${plural(list.length, "payable")} overdue · ${GROUP_LABEL[label]}`,
            detail: `${rupees(amount)} past due; oldest ${list[0].daysOverdue} days.`,
            amount, href: `/owner/finance/payables?group=${label}&status=overdue`,
            items: list.map((p) => ({ type: "payable", id: String(p._id), label: p.payee?.label || p.purpose, sub: `${p.branch} · ${rupees(p.pending)} · ${p.daysOverdue} days overdue`, href: `/owner/finance/payables/${p._id}` })),
          };
        },
      });
    },
  },
  {
    id: "finance.receivablesOld", department: "finance", title: "Old receivables",
    description: "Open receivables more than 90 days past due.",
    defaultSeverity: "warning", settings: {},
    run: async (s, { now }) => {
      const rows = await Receivable.aggregate([
        { $match: { isCancelled: false, dueDate: { $lt: daysAgo(now, 90) } } },
        ...buildReceivableAggregationStages(Transactions.collection.name),
        { $match: { pending: { $gt: 0.005 }, ageingBucket: "90+" } },
        { $sort: { pending: -1 } },
        { $project: { payer: 1, purpose: 1, branch: 1, createdAt: 1, pending: 1, daysOverdue: 1 } },
      ]);
      return groupFindings(FINANCE_RULES[4], rows, {
        scopeOf: () => "company", keyOf: (r) => `receivable:${r._id}`, booksOf: (r) => booksOf(r.branch, r.createdAt),
        build: (list) => {
          const amount = list.reduce((t, r) => t + r.pending, 0);
          return {
            title: `${plural(list.length, "receivable")} over 90 days old`, detail: `${rupees(amount)} still to receive.`, amount,
            href: "/owner/finance/receivables?ageing=90%2B",
            items: list.map((r) => ({ type: "receivable", id: String(r._id), label: r.payer?.label || r.purpose, sub: `${r.branch} · ${rupees(r.pending)} · ${r.daysOverdue} days`, href: `/owner/finance/receivables/${r._id}` })),
          };
        },
      });
    },
  },
  {
    id: "finance.suspenseOpen", department: "finance", title: "Suspense not sorted",
    description: "Unresolved suspense entries older than N days.",
    defaultSeverity: "warning", settings: { days: 7 },
    run: async (s, { now }) => {
      const rows = await SuspenseEntry.find({ isResolved: false, isCancelled: { $ne: true }, date: { $lt: daysAgo(now, s.days) } }).select("account direction amount date branch reference").sort({ date: 1 }).lean();
      return groupFindings(FINANCE_RULES[5], rows, {
        scopeOf: () => "company", keyOf: (e) => `suspense:${e._id}`, booksOf: (e) => booksOf(e.branch, e.date),
        build: (list) => {
          const amount = list.reduce((t, e) => t + e.amount, 0);
          return {
            title: `${plural(list.length, "suspense entry", "suspense entries")} older than ${s.days} days`, detail: `${rupees(amount)} not matched to a patient, vendor or head.`, amount,
            href: "/owner/finance/suspense",
            items: list.map((e) => ({ type: "suspense", id: String(e._id), label: `${e.direction === "OUT" ? "Out" : "In"} ${rupees(e.amount)} · ${e.account}`, sub: `${e.branch} · ${fmt(e.date)}${e.reference ? ` · ${e.reference}` : ""}`, href: "/owner/finance/suspense" })),
          };
        },
      });
    },
  },
  {
    id: "finance.periodNotClosed", department: "finance", title: "Books not closed",
    description: "From the fromDay of the month: accounts with a balance whose last closed period ends before the previous month.",
    defaultSeverity: "warning", settings: { fromDay: 10 },
    run: async (s, { now }) => {
      if (istDayOfMonth(now) < s.fromDay) return [];
      const accounts = await getAccountRollup({ filter: "cash", entity: "ALL" });
      const status = await getAccountsCloseStatus(accounts.map((a) => a.key), "ALL");
      const open = accounts.filter((a) => Math.abs(a.closing) > 0.005 && notClosedSince(status.get(a.key).lastClosedPeriod?.to, now));
      const month = addDays(`${istDayRange(now, 0).day.slice(0, 8)}01`, -1).slice(0, 7); // a new month not closed alerts again
      return groupFindings(FINANCE_RULES[6], open, {
        scopeOf: () => "company", keyOf: (a) => `account:${a.key}:${month}`,
        build: (list) => ({
          title: `${plural(list.length, "account")} not closed for last month`,
          detail: "Close the previous month in Close Book so the balances are locked.",
          href: "/owner/finance/close-book",
          items: list.map((a) => ({ type: "account", id: a.key, label: a.key, sub: status.get(a.key).label, href: `/owner/finance/accounts/${encodeURIComponent(a.key)}` })),
        }),
      });
    },
  },
  {
    id: "finance.negativeBalance", department: "finance", title: "Negative balance",
    description: "Cash or bank accounts with a balance below zero now.",
    defaultSeverity: "critical", settings: {},
    run: async () => {
      const neg = (await getAccountRollup({ filter: "cash", entity: "ALL" })).filter((a) => a.closing < -0.5);
      return groupFindings(FINANCE_RULES[7], neg, {
        scopeOf: () => "company", keyOf: (a) => `account:${a.key}`,
        build: (list) => ({
          title: `${plural(list.length, "account")} below zero`, detail: "A cash or bank balance can't be negative: an entry is missing or wrong.",
          amount: list.reduce((t, a) => t + a.closing, 0), href: "/owner/finance/accounts",
          items: list.map((a) => ({ type: "account", id: a.key, label: a.key, sub: rupees(a.closing), href: `/owner/finance/accounts/${encodeURIComponent(a.key)}` })),
        }),
      });
    },
  },
  {
    id: "finance.expenseSpike", department: "finance", title: "Expense spike",
    description: "An expense head whose last 7 days are more than ratio × its average week over the previous weeks (at least minAmount).",
    defaultSeverity: "info", settings: { weeks: 8, ratio: 2, minAmount: 20_000 },
    run: async (s, { now }) => {
      const today = istDayRange(now, 0).day;
      const cut = istStart(addDays(today, -6)), start = istStart(addDays(today, -6 - 7 * s.weeks));
      const heads = await Transactions.aggregate([
        { $match: { ...expenseTxnMatch(), date: { $gte: start, $lte: now } } },
        { $group: { _id: { $ifNull: ["$expense", "Other"] }, last7: { $sum: { $cond: [{ $gte: ["$date", cut] }, "$amount", 0] } }, before: { $sum: { $cond: [{ $lt: ["$date", cut] }, "$amount", 0] } } } },
      ]);
      return heads.filter((h) => expenseSpiked(h, s)).map((h) => finding(FINANCE_RULES[8], {
        scope: `head:${h._id}`, itemKey: `head:${h._id}:${isoWeek(today)}`,
        title: `${h._id}: ${rupees(h.last7)} in 7 days (usual week ${rupees(h.before / s.weeks)})`,
        detail: `Over ${s.ratio}× the average week of the previous ${s.weeks} weeks.`,
        amount: h.last7, href: `/owner/finance/expenses?head=${encodeURIComponent(h._id)}&preset=last7`,
      }));
    },
  },
  {
    id: "finance.noEntriesToday", department: "finance", title: "No payments entered today",
    description: "After afterHour (IST): a main branch with appointments today but no payment entered today.",
    defaultSeverity: "warning", settings: { afterHour: 19 },
    run: async (s, { now }) => {
      if (istHour(now) < s.afterHour) return [];
      const { day, start, end } = istDayRange(now, 0);
      const [appts, paid] = await Promise.all([
        Patient.aggregate([{ $match: { "personal.visitDate": { $gte: start, $lt: end }, "personal.branch": { $in: MAIN_BRANCHES } } }, { $group: { _id: "$personal.branch", n: { $sum: 1 } } }]),
        Transactions.distinct("branch", { ...revenueTxnMatch(), date: { $gte: start, $lt: end } }),
      ]);
      const quiet = appts.filter((a) => a.n > 0 && !paid.includes(a._id));
      return Array.from(groupBy(quiet, (a) => a._id), ([branch, [a]]) => finding(FINANCE_RULES[9], {
        scope: `branch:${branch}`, entity: booksOf(branch, start), itemKey: `noEntries:${branch}:${day}`,
        title: `No payments entered today · ${branch}`, detail: `${plural(a.n, "appointment")} today (${day}) and no payment entered yet.`,
        count: a.n, href: `/owner/finance/revenue?branch=${encodeURIComponent(branch)}&preset=today`,
      }));
    },
  },
];
