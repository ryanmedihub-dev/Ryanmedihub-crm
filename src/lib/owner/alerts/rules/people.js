// entity: exempt — alert rules read all books; each finding is tagged with its books (booksOf / entityOfRow) and the API filters by the active books.
// Collab, HR and inventory rules (one file each would be three tiny files; they share nothing else).
import CollabSettlement from "@/models/CollabSettlement";
import Employee from "@/models/Employee";
import Onboarding from "@/models/Onboarding";
import Payable from "@/models/Payable";
import Stock from "@/models/Stock";
import Transactions from "@/models/Transactions";
import { COLLAB_BRANCHES } from "@/lib/branches";
import { toISTDateKey } from "@/lib/dates";
import { computeBalances } from "@/lib/finance/reports/collab";
import { DIRECT_CLINIC_EMPLOYEE_IDS, LOW_STOCK_UNITS } from "@/lib/owner/definitions";
import { booksOf, branchParam, finding, groupFindings, plural, rupees } from "@/lib/owner/alerts/findings";
import { daysAgo, istDayOfMonth, istDayRange, istStart, wholeDaysSince } from "@/lib/owner/alerts/time";

const fmt = (d) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
const staffItem = (e, sub) => ({ type: "employee", id: String(e._id), label: e.name, sub, href: `/owner/people/staff/${e._id}` });
const stockItem = (s, sub) => ({ type: "stock", id: String(s._id), label: s.name, sub, href: `/owner/inventory/stock/${s._id}` });
const ACTIVE_STAFF = { isactive: true, mergedInto: null, _id: { $nin: DIRECT_CLINIC_EMPLOYEE_IDS } };

// Pure: the month before today's (IST) as { month 1–12, year }.
export function previousMonth(now) {
  const [y, m] = istDayRange(now, 0).day.split("-").map(Number);
  return m === 1 ? { month: 12, year: y - 1 } : { month: m - 1, year: y };
}

export const COLLAB_RULES = [
  {
    id: "collab.unsettledBalance", department: "collab", title: "Collab balance not settled",
    description: "Collab clinics with a balance over minAmount (either way) and no settlement in N days.",
    defaultSeverity: "warning", settings: { minAmount: 50_000, days: 30 },
    run: async (s, { now }) => {
      const [{ balances }, last] = await Promise.all([
        computeBalances({ $in: COLLAB_BRANCHES }, Transactions.collection.name),
        CollabSettlement.aggregate([{ $group: { _id: "$clinic", date: { $max: "$date" } } }]),
      ]);
      const lastBy = new Map(last.map((r) => [r._id, r.date]));
      return balances.filter((b) => Math.abs(b.netPosition) > s.minAmount && (!lastBy.get(b.clinic) || wholeDaysSince(lastBy.get(b.clinic), now) > s.days)).map((b) => finding(COLLAB_RULES[0], {
        scope: `clinic:${b.clinic}`, entity: "RYAN", itemKey: `clinic:${b.clinic}`,
        title: `${b.clinic}: ${rupees(Math.abs(b.netPosition))} ${b.netPosition > 0 ? "owed to us" : "we owe"}, not settled`,
        detail: lastBy.get(b.clinic) ? `Last settlement ${fmt(lastBy.get(b.clinic))}.` : "No settlement recorded.",
        amount: Math.abs(b.netPosition), count: b.openCaseCount || 0, href: `/owner/collab/clinics/${encodeURIComponent(b.clinic)}`,
      }));
    },
  },
];

export const HR_RULES = [
  {
    id: "hr.onboardingStuck", department: "people", title: "Onboarding stuck",
    description: "Onboardings not finished more than N days after they started.",
    defaultSeverity: "info", settings: { days: 7 },
    run: async (s, { now }) => {
      const rows = await Onboarding.find({ status: { $in: ["DOCS_PENDING", "DOCS_SUBMITTED"] }, createdAt: { $lt: daysAgo(now, s.days) } }).select("details status createdAt").sort({ createdAt: 1 }).lean();
      return groupFindings(HR_RULES[0], rows, {
        scopeOf: () => "company", keyOf: (o) => `onboarding:${o._id}`, booksOf: (o) => booksOf(o.details?.branch, now),
        build: (list) => ({
          title: `${plural(list.length, "onboarding")} stuck for ${s.days}+ days`, detail: "Documents pending or waiting for review.",
          href: "/owner/people/onboarding?stuck=1",
          items: list.map((o) => ({ type: "onboarding", id: String(o._id), label: o.details?.name || "Candidate", sub: `${o.details?.designation || ""} · ${o.status === "DOCS_PENDING" ? "documents pending" : "waiting for review"} · started ${fmt(o.createdAt)}`, href: "/owner/people/onboarding" })),
        }),
      });
    },
  },
  {
    id: "hr.salaryNotRaised", department: "people", title: "Salary not raised",
    description: "From the fromDay of the month: active staff with a base salary, joined before last month ended, with no salary payable for last month.",
    defaultSeverity: "warning", settings: { fromDay: 5 },
    run: async (s, { now }) => {
      if (istDayOfMonth(now) < s.fromDay) return [];
      const { month, year } = previousMonth(now);
      const monthEnd = istStart(`${istDayRange(now, 0).day.slice(0, 8)}01`);
      const staff = await Employee.find({ ...ACTIVE_STAFF, "salaryStructure.baseSalary": { $gt: 0 }, $or: [{ dateOfJoining: null }, { dateOfJoining: { $lt: monthEnd } }] }).select("name role branch").lean();
      const raised = new Set((await Payable.distinct("payee.refId", { purpose: "SALARY", isCancelled: false, "period.month": month, "period.year": year, "payee.refId": { $in: staff.map((e) => e._id) } })).map(String));
      const missing = staff.filter((e) => !raised.has(String(e._id)));
      const label = new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
      return groupFindings(HR_RULES[1], missing, {
        scopeOf: (e) => `branch:${e.branch || "No branch"}`, keyOf: (e) => `employee:${e._id}:${year}-${month}`, booksOf: (e) => booksOf(e.branch, now),
        build: (list, { label: branch }) => ({
          title: `${plural(list.length, "staff member")} without a ${label} salary payable · ${branch}`,
          detail: "Raise the salary payables for last month.",
          href: `/owner/people/payroll?month=${month}&year=${year}&only=notRaised&branch=${encodeURIComponent(branchParam(branch))}`,
          items: list.map((e) => staffItem(e, e.role)),
        }),
      });
    },
  },
  {
    id: "hr.docsIncomplete", department: "people", title: "Staff documents incomplete",
    description: "Active staff who joined between joinedWithinDays and N days ago and whose documents aren't complete.",
    defaultSeverity: "info", settings: { days: 15, joinedWithinDays: 60 },
    run: async (s, { now }) => {
      const cutoff = toISTDateKey(daysAgo(now, s.days)); // joined before this IST day (the staff list's joinedBefore)
      const rows = await Employee.find({ ...ACTIVE_STAFF, documentsComplete: { $ne: true }, dateOfJoining: { $lt: new Date(`${cutoff}T00:00:00+05:30`), $gte: daysAgo(now, s.joinedWithinDays) } }).select("name role branch dateOfJoining").sort({ dateOfJoining: 1 }).lean();
      return groupFindings(HR_RULES[2], rows, {
        scopeOf: (e) => `branch:${e.branch || "No branch"}`, keyOf: (e) => `employee:${e._id}`, booksOf: (e) => booksOf(e.branch, now),
        build: (list, { label }) => ({
          title: `${plural(list.length, "staff member")} with incomplete documents · ${label}`,
          detail: `Joined in the last ${s.joinedWithinDays} days, more than ${s.days} days ago.`,
          href: `/owner/people/staff?branch=${encodeURIComponent(branchParam(label))}&documents=incomplete&active=active&joinedBefore=${cutoff}`,
          items: list.map((e) => staffItem(e, `${e.role} · joined ${fmt(e.dateOfJoining)}`)),
        }),
      });
    },
  },
];

const stockRule = (id, title, description, defaultSeverity, settings, filterOf, titleOf, hrefStatus) => ({
  id, department: "inventory", title, description, defaultSeverity, settings,
  run: async (s, { now }) => {
    const rows = await Stock.find(filterOf(s, now)).select("name location totalQuantity expiry").sort({ expiry: 1 }).lean();
    return groupFindings(INVENTORY_RULES.find((r) => r.id === id), rows, {
      scopeOf: () => "company", keyOf: (r) => `stock:${r._id}`,
      build: (list) => ({
        title: titleOf(list.length, s), href: `/owner/inventory/stock?status=${hrefStatus}${hrefStatus === "low" ? "" : "&inStock=1"}`,
        items: list.map((r) => stockItem(r, `${r.location || ""} · ${r.totalQuantity} left${r.expiry ? ` · expiry ${fmt(r.expiry)}` : ""}`)),
      }),
    });
  },
});

export const INVENTORY_RULES = [
  stockRule("inventory.expired", "Expired stock", "Stock with quantity left and the expiry date passed.", "critical", {},
    (s, now) => ({ totalQuantity: { $gt: 0 }, expiry: { $lte: now } }), (n) => `${plural(n, "stock item")} expired with quantity left`, "expired"),
  stockRule("inventory.expiringSoon", "Stock expiring soon", "Stock with quantity left expiring within N days.", "warning", { days: 30 },
    (s, now) => ({ totalQuantity: { $gt: 0 }, expiry: { $gt: now, $lte: new Date(now.getTime() + s.days * 86_400_000) } }), (n, s) => `${plural(n, "stock item")} expiring in ${s.days} days`, "expiring30"),
  stockRule("inventory.lowStock", "Low stock", `Items with 1 to ${LOW_STOCK_UNITS} units left.`, "info", {},
    () => ({ totalQuantity: { $gt: 0, $lte: LOW_STOCK_UNITS } }), (n) => `${plural(n, "stock item")} running low`, "low"),
];
