// Staff downloads.
import { ROLE_GROUPS } from "@/lib/owner/definitions";
import { todayISTKey } from "@/lib/dates";
import { SLOTS, incentiveRows, payroll, performance, teamRows } from "@/lib/owner/metrics/team";

const GROUP = Object.fromEntries(ROLE_GROUPS.map((g) => [g.id, g.label]));
const who = [{ key: "name", label: "Name" }, { key: "employeeId", label: "Employee ID" }, { key: "role", label: "Role" }, { key: "group", label: "Group" }, { key: "branch", label: "Branch" }];
const n = (key, label, type = "number") => ({ key, label, type });
const WORK = [
  n("patientsAdded", "Patients added"), n("appointments", "Appointments"), n("consulted", "Came"), n("converted", "Converted"), n("conversionRate", "Conversion %", "percent"), n("revenue", "Money earned", "money"),
  n("counselled", "Counselled"), n("counselConverted", "Converted after counselling"), n("packageValue", "Package value", "money"), n("avgPackage", "Average package", "money"),
  n("surgeries", "Surgeries"), ...SLOTS.map(([s, label]) => n(`slot_${s}`, `As ${label.toLowerCase()}`)), n("grafts", "Grafts implanted"),
];
const flat = (r) => ({ ...r, group: GROUP[r.roleGroup], active: r.active ? "Yes" : "No", documentsComplete: r.documentsComplete ? "Yes" : "No", ...Object.fromEntries(SLOTS.map(([s]) => [`slot_${s}`, r.bySlot?.[s] || 0])) });

export const TEAM_DATASETS = [
  {
    id: "team.employees",
    department: "team",
    title: "Staff",
    description: "Every staff member with their profile and what they did in the period (as agent, counsellor and in surgeries).",
    filters: ["period:work", "branch (staff branch)", "roleGroup", "active", "documents", "joinedBefore", "q"],
    columns: [...who, { key: "doj", label: "Joined", type: "date" }, { key: "tl", label: "Team leader" }, { key: "manager", label: "Manager" }, { key: "active", label: "Active" }, n("baseSalary", "Base salary", "money"), { key: "documentsComplete", label: "Documents complete" }, ...WORK],
    maxRows: 10_000,
    query: async ({ from, to, branch, roleGroup, active, q, documents, joinedBefore }, ctx) => (await teamRows({ from, to, branch, roleGroup, active, q, documents: ["complete", "incomplete"].includes(documents) ? documents : undefined, joinedBefore: /^\d{4}-\d{2}-\d{2}$/.test(joinedBefore || "") ? joinedBefore : undefined }, ctx)).rows.map(flat),
  },
  {
    id: "team.performance",
    department: "team",
    title: "Staff performance",
    description: "Leaderboard for the period: as = agent (default), counsellor or surgery.",
    filters: ["period:work", "branch (staff branch)", "as"],
    columns: [...who, ...WORK],
    maxRows: 10_000,
    query: async ({ from, to, branch, as }, ctx) => (await performance({ from, to, branch, as: ["counsellor", "surgery"].includes(as) ? as : "agent" }, ctx)).rows.map(flat),
  },
  {
    id: "team.payroll",
    department: "team",
    title: "Payroll",
    description: "One month's salary and incentive payables per employee: raised, paid, pending; and staff whose salary isn't raised yet. month / year: default this month.",
    filters: ["month", "year", "branch", "purpose"],
    columns: [
      { key: "period", label: "Month" }, { key: "name", label: "Name" }, { key: "employeeId", label: "Employee ID" }, { key: "branch", label: "Branch" },
      n("salaryRaised", "Salary raised", "money"), n("salaryPaid", "Salary paid", "money"), n("salaryPending", "Salary pending", "money"),
      n("incentiveRaised", "Incentive raised", "money"), n("incentivePaid", "Incentive paid", "money"), n("incentivePending", "Incentive pending", "money"),
      { key: "notRaised", label: "Salary not raised" }, n("baseSalary", "Base salary", "money"),
    ],
    maxRows: 10_000,
    query: async ({ month, year, branch, purpose }, ctx) => {
      const [y, m] = todayISTKey().split("-").map(Number);
      const d = await payroll({ month: Number(month) || m, year: Number(year) || y, branch, purpose: ["SALARY", "INCENTIVE"].includes(purpose) ? purpose : "both" }, ctx);
      return d.rows.map((r) => ({
        period: `${d.year}-${String(d.month).padStart(2, "0")}`, name: r.name, employeeId: r.employeeId, branch: r.branch,
        salaryRaised: r.salary.raised, salaryPaid: r.salary.paid, salaryPending: r.salary.pending,
        incentiveRaised: r.incentive.raised, incentivePaid: r.incentive.paid, incentivePending: r.incentive.pending,
        notRaised: r.notRaised ? "Yes" : "", baseSalary: r.baseSalary ?? null,
      }));
    },
  },
  {
    id: "team.incentives",
    department: "team",
    title: "Patient incentives",
    description: "Incentives earned on patients in the period, row by row, with the payable's status.",
    filters: ["period:incentive date", "branch", "employeeId"],
    columns: [{ key: "date", label: "Date", type: "date" }, { key: "employee", label: "Employee" }, { key: "role", label: "Role" }, { key: "patient", label: "Patient" }, { key: "purpose", label: "Purpose" }, n("amount", "Amount", "money"), { key: "branch", label: "Branch" }, { key: "payableStatus", label: "Payable" }],
    maxRows: 50_000,
    query: ({ from, to, branch, employeeId }, ctx) => incentiveRows({ from, to, branch, employeeId }, ctx),
  },
];
