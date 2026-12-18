"use client";

import { useState } from "react";
import OwnerPage from "@/components/owner/OwnerPage";
import OwnerTable from "@/components/owner/OwnerTable";
import OwnerTabs from "@/components/owner/OwnerTabs";
import { FilterSearch, FilterSelect } from "@/components/owner/TableFilters";
import useOwnerData from "@/components/owner/useOwnerData";
import { txnHref } from "@/components/owner/finance/financeUi";
import { Modal } from "@/components/ui";
import { formatCount, formatDateTime } from "@/lib/owner/format";

const TABS = [{ value: "deleted", label: "Deleted" }, { value: "edited", label: "Edited" }, { value: "backDated", label: "Back-dated" }, { value: "closedPeriod", label: "In closed periods" }];
const DESC = {
  deleted: "Records deleted in the period (any kind), with what they held",
  edited: "Changes to finance entries made in the period: who, when, old → new",
  backDated: "Entries entered in the period with a date more than 3 days earlier (IST days)",
  closedPeriod: "Entries entered after their account's period was closed, dated inside it",
};
const TXN = [
  { key: "createdAt", label: "Entered at", format: "datetime" }, { key: "date", label: "Entry date", format: "date" }, { key: "daysLate", label: "Days late", format: "count" },
  { key: "category", label: "Category" }, { key: "head", label: "Head / procedure" }, { key: "party", label: "Patient / payee" }, { key: "branch", label: "Branch" },
  { key: "amount", label: "Amount", format: "money" }, { key: "account", label: "Account" }, { key: "enteredBy", label: "Entered by" },
];
const COLUMNS = {
  deleted: [{ key: "at", label: "Deleted at", format: "datetime" }, { key: "type", label: "Type" }, { key: "name", label: "Record" }, { key: "amount", label: "Amount", format: "money" }, { key: "branch", label: "Branch" }, { key: "by", label: "Deleted by" }],
  edited: [{ key: "at", label: "Edited at", format: "datetime" }, { key: "by", label: "By" }, { key: "what", label: "Entry" }, { key: "amount", label: "Amount", format: "money" }, { key: "branch", label: "Branch" },
    { key: "fields", label: "Changes", render: (r) => r.fields.map((f) => `${f.name}: ${f.from || "—"} → ${f.to || "—"}`).join("; ") || "—" }],
  backDated: TXN, closedPeriod: TXN,
};

function Snapshot({ row, onClose }) {
  return (
    <Modal title={`${row.type} deleted`} description={`${formatDateTime(row.at)} by ${row.by || "unknown"}`} onClose={onClose} size="lg">
      <dl className="grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
        {Object.entries(row.snapshot || {}).map(([k, v]) => <div key={k} className="min-w-0"><dt className="text-xs text-gray-500">{k}</dt><dd className="break-words text-gray-900">{typeof v === "object" ? JSON.stringify(v) : String(v)}</dd></div>)}
        <div><dt className="text-xs text-gray-500">Record id</dt><dd className="break-words text-gray-900">{row.recordId}</dd></div>
      </dl>
    </Modal>
  );
}

function Audit({ filters, setFilters, params }) {
  const action = TABS.some((t) => t.value === params.get("action")) ? params.get("action") : "deleted";
  const own = { user: params.get("user") || "", type: params.get("type") || "" };
  const extra = { action, user: own.user, ...(action === "deleted" && { type: own.type }) };
  const [open, setOpen] = useState(null);
  const types = useOwnerData(action === "deleted" ? "/api/owner/finance/audit" : null, filters, { action, pageSize: 1 }).data?.types || [];
  return (
    <>
      <OwnerTabs label="What" tabs={TABS} value={action} onChange={(a) => setFilters({ action: a, type: "" })} className="mb-4 max-w-full overflow-x-auto" />
      <OwnerTable id={`finance-audit-${action}`} title={TABS.find((t) => t.value === action).label} description={DESC[action]} path="/api/owner/finance/audit" filters={filters} extra={extra} columns={COLUMNS[action]} pageSize={50}
        download={{ dataset: "finance.audit", extra }} summary={(d) => `${formatCount(d.total)} rows`}
        emptyTitle={action === "closedPeriod" ? "No entries in closed periods (no period has been closed yet, or nothing was entered into one)" : "Nothing in this period"}
        {...(action === "deleted" ? { onRow: setOpen } : { rowHref: (r) => txnHref(r.transactionId || r.id) })}
        controls={<>
          <FilterSearch value={own.user} onChange={(user) => setFilters({ user })} placeholder="Who (name)" />
          {action === "deleted" && <FilterSelect label="Type" value={own.type} options={types} onChange={(type) => setFilters({ type })} />}
        </>} />
      {open && <Snapshot row={open} onClose={() => setOpen(null)} />}
    </>
  );
}

export default function AuditPage() {
  return <OwnerPage title="Audit" description="What was deleted, edited, back-dated or entered into a closed period, and by whom." filterBar={{ compare: false }}>{(args) => <Audit {...args} />}</OwnerPage>;
}
