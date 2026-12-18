"use client";

import Link from "next/link";
import OwnerPage from "@/components/owner/OwnerPage";
import OwnerTable from "@/components/owner/OwnerTable";
import { FilterChip, FilterSearch, FilterSelect } from "@/components/owner/TableFilters";
import useOwnerData from "@/components/owner/useOwnerData";
import { patientHref, payableHref, receivableHref, rupees, txnHref } from "@/components/owner/finance/financeUi";
import { linkClass } from "@/components/owner/sales/salesUi";
import { inputClass } from "@/components/ui";
import { formatCount } from "@/lib/owner/format";

const KEYS = ["dateField", "category", "costType", "head", "subType", "procedure", "method", "account", "enteredBy", "flag", "backDated", "minAmount", "maxAmount", "q"];
const CATEGORIES = [{ value: "TRANSPLANT", label: "Transplant" }, { value: "SERVICE", label: "PRP / GFC & services" }, { value: "MEDICINE", label: "Medicine" }, { value: "EXPENSE", label: "Expense" }];
const FLAGS = [
  { value: "settlement", label: "Settlement" }, { value: "pendingApproval", label: "Pending approval" }, { value: "rejected", label: "Rejected" }, { value: "reversed", label: "Reversed / reversal" },
  { value: "backDated", label: "Back-dated (over 3 days)" }, { value: "hasPayable", label: "Pays a payable" }, { value: "hasReceivable", label: "Against a receivable" }, { value: "externalParty", label: "External party" },
];
const opts = (list = []) => list.map((v) => ({ value: v, label: String(v).replace(/_/g, " ") }));

const TXN_COLUMNS = [
  { key: "date", label: "Date", format: "date", sort: true },
  { key: "createdAt", label: "Entered at", format: "datetime", sort: true, hidden: true },
  { key: "category", label: "Category", render: (r) => (r.category || r.costType).toLowerCase().replace(/^./, (c) => c.toUpperCase()) },
  { key: "head", label: "Head / procedure" },
  { key: "subType", label: "Sub-type", hidden: true },
  { key: "party", label: "Patient / payee", render: (r) => (r.patientId ? <Link href={patientHref(r.patientId)} onClick={(e) => e.stopPropagation()} className={linkClass}>{r.party || "Patient"}</Link> : r.party || "—") },
  { key: "branch", label: "Branch" },
  { key: "amount", label: "Amount", format: "money", sort: true, render: (r) => <span className={r.costType === "Revenue" ? "text-emerald-700" : "text-gray-900"}>{r.costType === "Revenue" ? "+" : "−"}{rupees(r.amount)}</span> },
  { key: "discount", label: "Discount", format: "money", hidden: true },
  { key: "method", label: "Method", hidden: true },
  { key: "account", label: "Account" },
  { key: "flags", label: "Flags" },
  { key: "linked", label: "Linked", hidden: true, render: (r) => (r.payableId ? <Link href={payableHref(r.payableId)} onClick={(e) => e.stopPropagation()} className={linkClass}>Payable</Link> : r.receivableId ? <Link href={receivableHref(r.receivableId)} onClick={(e) => e.stopPropagation()} className={linkClass}>Receivable</Link> : "") },
  { key: "enteredBy", label: "Entered by", hidden: true },
  { key: "remarks", label: "Remarks", hidden: true },
];

function Amount({ value, placeholder, onChange }) {
  return <input type="number" inputMode="decimal" defaultValue={value} key={value} placeholder={placeholder} aria-label={placeholder} onBlur={(e) => e.target.value !== value && onChange(e.target.value)} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} className={inputClass(false, "h-9 md:w-28")} />;
}

function Transactions({ filters, setFilters, params }) {
  const own = Object.fromEntries(KEYS.map((k) => [k, params.get(k) || ""]));
  const extra = { ...own, flag: own.flag || (own.backDated ? "backDated" : "") };
  const { data } = useOwnerData("/api/owner/finance/transactions", filters, { ...extra, pageSize: 1 }); // filter choices for the period
  const o = data?.options || {};
  return (
    <OwnerTable id="finance-transactions" views title="Every finance entry" description="All categories, approved or not, newest first" path="/api/owner/finance/transactions" filters={filters} extra={extra}
      columns={TXN_COLUMNS} defaultSort={{ key: "date", dir: "desc" }} rowHref={(r) => txnHref(r.id)} download={{ dataset: "finance.transactions" }} pageSize={50}
      summary={(d) => `${formatCount(d.total)} entries · in ${rupees(d.totals.moneyIn)} · out ${rupees(d.totals.moneyOut)} · net ${rupees(d.totals.net)}`}
      totals={(d) => ({ amount: d.totals.net })}
      controls={
        <>
          <FilterSearch value={own.q} onChange={(q) => setFilters({ q })} placeholder="Patient, payee, remark, payment id" />
          <FilterSelect label="Date on" allLabel="Entry date" value={own.dateField} options={[{ value: "createdAt", label: "When entered" }]} onChange={(dateField) => setFilters({ dateField })} />
          <FilterSelect label="Category" value={own.category} options={CATEGORIES} onChange={(category) => setFilters({ category })} />
          <FilterSelect label="Head" value={own.head} options={opts(o.heads)} onChange={(head) => setFilters({ head, subType: "" })} className="md:w-48" />
          <FilterSelect label="Method" value={own.method} options={opts(o.methods)} onChange={(method) => setFilters({ method })} />
          <FilterSelect label="Account" value={own.account} options={[{ value: "none", label: "No account" }, ...opts(o.accounts)]} onChange={(account) => setFilters({ account })} />
          <FilterSelect label="Entered by" value={own.enteredBy} options={opts(o.enteredBy)} onChange={(enteredBy) => setFilters({ enteredBy })} className="md:w-48" />
          <FilterSelect label="Flag" value={extra.flag} options={FLAGS} onChange={(flag) => setFilters({ flag, backDated: "" })} className="md:w-48" />
          <Amount value={own.minAmount} placeholder="Min ₹" onChange={(minAmount) => setFilters({ minAmount })} />
          <Amount value={own.maxAmount} placeholder="Max ₹" onChange={(maxAmount) => setFilters({ maxAmount })} />
          {own.subType && <FilterChip onClear={() => setFilters({ subType: "" })}>Sub-type: {own.subType}</FilterChip>}
          {own.procedure && <FilterChip onClear={() => setFilters({ procedure: "" })}>Procedure: {own.procedure}</FilterChip>}
          {own.costType && <FilterChip onClear={() => setFilters({ costType: "" })}>{own.costType === "Revenue" ? "Money in" : "Money out"}</FilterChip>}
        </>
      } />
  );
}

export default function TransactionsPage() {
  return <OwnerPage title="Transactions" description="Every finance entry in the books, with who entered it.">{(args) => <Transactions {...args} />}</OwnerPage>;
}
