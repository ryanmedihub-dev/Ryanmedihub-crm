"use client";

import OwnerPage from "@/components/owner/OwnerPage";
import OwnerTable from "@/components/owner/OwnerTable";
import { FilterSearch } from "@/components/owner/TableFilters";
import { rupees, vendorHref } from "@/components/owner/finance/financeUi";
import { formatCount } from "@/lib/owner/format";

function Vendors({ filters, setFilters, params }) {
  const q = params.get("q") || "";
  return (
    <OwnerTable id="finance-vendors" views title="Vendors" description="Paid in the period; pending payables now" path="/api/owner/finance/vendors" filters={filters} extra={{ q }}
      rowHref={(r) => vendorHref(r.id)} defaultSort={{ key: "paid", dir: "desc" }} download={{ dataset: "finance.vendors" }}
      summary={(d) => `${formatCount(d.total)} vendors · ${rupees(d.totals.paid)} paid · ${rupees(d.totals.pending)} pending`} totals={(d) => ({ paid: d.totals.paid, pending: d.totals.pending })}
      controls={<FilterSearch value={q} onChange={(v) => setFilters({ q: v })} placeholder="Vendor, deals in or GST no." />}
      columns={[
        { key: "name", label: "Vendor", sort: true }, { key: "dealsIn", label: "Deals in" }, { key: "gst", label: "GST no.", hidden: true }, { key: "contact", label: "Contact", hidden: true },
        { key: "paid", label: "Paid", format: "money", sort: true }, { key: "payments", label: "Payments", format: "count" }, { key: "last", label: "Last payment", format: "date", sort: true },
        { key: "pending", label: "Pending now", format: "money", sort: true }, { key: "openPayables", label: "Open payables", format: "count" },
      ]} />
  );
}

export default function VendorsPage() {
  return <OwnerPage title="Vendors" description="What we paid each vendor and what we still owe.">{(args) => <Vendors {...args} />}</OwnerPage>;
}
