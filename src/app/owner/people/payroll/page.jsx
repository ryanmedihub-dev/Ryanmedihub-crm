"use client";

import Link from "next/link";
import OwnerPage from "@/components/owner/OwnerPage";
import OwnerTable from "@/components/owner/OwnerTable";
import OwnerTabs from "@/components/owner/OwnerTabs";
import { FilterSearch } from "@/components/owner/TableFilters";
import useOwnerData from "@/components/owner/useOwnerData";
import { Badge, Skeleton, inputClass } from "@/components/ui";
import { todayISTKey } from "@/lib/dates";
import { formatCount, formatMoney } from "@/lib/owner/format";

const TABS = [{ value: "", label: "Everyone" }, { value: "notRaised", label: "Salary not raised" }];
const pending = (v) => (v ? <span className="text-rose-700">{formatMoney(v)}</span> : "—");
const COLUMNS = [
  { key: "name", label: "Name", render: (r) => <><Link href={`/owner/people/staff/${r.id}`} className="font-medium text-gray-900 hover:underline">{r.name}</Link>{r.notRaised && <Badge tone="amber" className="ml-2">Salary not raised</Badge>}</> },
  { key: "employeeId", label: "Emp ID", hidden: true },
  { key: "role", label: "Role", hidden: true },
  { key: "branch", label: "Branch" },
  { key: "salaryRaised", label: "Salary raised", render: (r) => (r.notRaised ? <span className="text-gray-500">base {formatMoney(r.baseSalary)}</span> : formatMoney(r.salary.raised)) },
  { key: "salaryPaid", label: "Salary paid", render: (r) => (r.salary.paid ? formatMoney(r.salary.paid) : "—") },
  { key: "salaryPending", label: "Salary pending", render: (r) => pending(r.salary.pending) },
  { key: "incentiveRaised", label: "Incentive raised", render: (r) => (r.incentive.raised ? formatMoney(r.incentive.raised) : "—") },
  { key: "incentivePaid", label: "Incentive paid", render: (r) => (r.incentive.paid ? formatMoney(r.incentive.paid) : "—"), hidden: true },
  { key: "incentivePending", label: "Incentive pending", render: (r) => pending(r.incentive.pending) },
];

function Trio({ label, t }) {
  return (
    <div className="rounded-xl border border-gray-200 bg-white px-4 py-3">
      <p className="text-[13px] font-medium text-gray-700">{label}</p>
      <dl className="mt-1.5 grid grid-cols-3 gap-2 text-[13px] tabular-nums">
        {[["Raised", t.raised], ["Paid", t.paid], ["Pending", t.pending]].map(([l, v]) => <div key={l}><dt className="text-xs text-gray-500">{l}</dt><dd className={`font-semibold ${l === "Pending" && v > 0 ? "text-rose-700" : "text-gray-900"}`}>{formatMoney(Math.round(v))}</dd></div>)}
      </dl>
    </div>
  );
}

function Payroll({ filters, setFilters, params }) {
  const [ty, tm] = todayISTKey().split("-").map(Number);
  const month = Number(params.get("month")) || tm, year = Number(params.get("year")) || ty;
  const only = params.get("only") === "notRaised" ? "notRaised" : "";
  const q = params.get("q") || "";
  const key = `${year}-${String(month).padStart(2, "0")}`;
  const { data } = useOwnerData("/api/owner/team/payroll", filters, { month, year, pageSize: 1 });
  return (
    <>
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <label className="text-[13px] text-gray-600">Month
          <input type="month" value={key} max={todayISTKey().slice(0, 7)} onChange={(e) => { const [y, m] = e.target.value.split("-"); if (y) setFilters({ year: y, month: String(Number(m)) }); }} className={inputClass(false, "ml-2 w-40")} />
        </label>
        <p className="text-[13px] text-gray-500">Salary and incentive payables raised for the month, whatever the period</p>
      </div>
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        {!data ? [0, 1, 2].map((i) => <Skeleton key={i} className="h-20" />) : <>
          <Trio label="Salary" t={data.totals.salary} />
          <Trio label="Incentives" t={data.totals.incentive} />
          <button type="button" onClick={() => setFilters({ only: only ? "" : "notRaised" })} className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-left text-[13px] text-amber-900 hover:bg-amber-100">
            <span className="block font-medium">Salary not raised</span>
            <span className="mt-1 block text-lg font-semibold tabular-nums">{formatCount(data.totals.notRaised)} staff</span>
            <span className="block text-xs">{formatMoney(data.totals.notRaisedSalary)} in base salaries</span>
          </button>
        </>}
      </div>
      <OwnerTabs label="Who" tabs={TABS} value={only} onChange={(o) => setFilters({ only: o })} className="mb-3" />
      <OwnerTable id="team-payroll" title={only ? "Salary not raised" : "Per person"} description="Active staff with a base salary and no salary payable for the month count as not raised" path="/api/owner/team/payroll" filters={filters}
        extra={{ month, year, only, q }} columns={COLUMNS} pageSize={50} download={{ dataset: "team.payroll", extra: { month, year } }} summary={(d) => `${formatCount(d.total)} people`}
        controls={<FilterSearch value={q} onChange={(v) => setFilters({ q: v })} placeholder="Name or emp ID" />} />
    </>
  );
}

export default function PayrollPage() {
  return <OwnerPage title="Payroll" description="Salary and incentives raised and paid, month by month." filterBar={{ period: false, compare: false }}>{(args) => <Payroll {...args} />}</OwnerPage>;
}
