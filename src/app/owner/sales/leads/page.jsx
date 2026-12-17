"use client";

import Link from "next/link";
import KpiCard, { KpiGrid } from "@/components/owner/KpiCard";
import OwnerPage from "@/components/owner/OwnerPage";
import OwnerTable from "@/components/owner/OwnerTable";
import StatusBadge from "@/components/owner/StatusBadge";
import { FilterSearch, FilterSelect } from "@/components/owner/TableFilters";
import useOwnerData from "@/components/owner/useOwnerData";
import { linkClass } from "@/components/owner/sales/salesUi";
import { formatCount } from "@/lib/owner/format";

const TAGS = [...["Google", "Meta", "Form", "Collab"].map((t) => ({ value: `${t} Leads`, label: t })), { value: "untagged", label: "Untagged" }];
const COLUMNS = [
  { key: "name", label: "Name" }, { key: "phone", label: "Phone" }, { key: "createdAt", label: "Received", format: "date" }, { key: "tag", label: "Source", render: (r) => r.tag.replace(/ Leads$/, "") },
  { key: "patient", label: "Patient", render: (r) => (r.patientId ? <><Link href={`/owner/clinic/patients/${r.patientId}`} className={linkClass}>{r.patient || "Open"}</Link>{!r.credited && <span className="ml-1.5 text-xs text-gray-500">{r.alreadyPatient ? "before the enquiry" : "from a later enquiry"}</span>}</> : "—") },
  { key: "status", label: "Patient status", render: (r) => (r.status ? <StatusBadge status={r.status} /> : "—") },
  { key: "location", label: "Location" }, { key: "visitPlan", label: "Visit plan" }, { key: "visitDate", label: "Visit date", format: "date" }, { key: "remarks", label: "Remarks" },
];

function Leads({ filters, setFilters, params }) {
  const extra = { tag: params.get("tag") || "", matched: params.get("matched") || "", q: params.get("q") || "" };
  const F = { ...filters, branch: "All" };
  const { data, isLoading } = useOwnerData("/api/owner/sales-dept/leads", F, { tag: extra.tag, pageSize: 1 });
  const c = data?.counts;
  return (
    <>
      <KpiGrid className="mb-5">
        <KpiCard label="Enquiries" info="Website, form and collab enquiries saved in the CRM in the period. Not split by branch or books." value={c?.leads} loading={isLoading} />
        <KpiCard label="Matched to a patient" info="A patient has the same phone number." value={c?.matched} loading={isLoading} note={c && `${formatCount(c.becamePatients)} became patients after it · ${formatCount(c.alreadyPatients)} already were`} />
        <KpiCard label="Came" info="Of those who became patients after the enquiry, up to today." value={c?.came} loading={isLoading} />
        <KpiCard label="Converted" info="Of those who became patients after the enquiry, how many have paid, up to today." value={c?.converted} loading={isLoading} />
      </KpiGrid>
      <OwnerTable id="sales-leads" title="Enquiries" description="Newest first, with the patient of the same phone number" path="/api/owner/sales-dept/leads" filters={F} extra={extra} columns={COLUMNS} download={{ dataset: "salesDept.leads" }} summary={(d) => `${formatCount(d.total)} enquiries`}
        controls={
          <>
            <FilterSearch value={extra.q} onChange={(q) => setFilters({ q })} />
            <FilterSelect label="Source" value={extra.tag} options={TAGS} onChange={(tag) => setFilters({ tag })} />
            <FilterSelect label="Patient" value={extra.matched} options={[{ value: "yes", label: "Matched" }, { value: "no", label: "Not matched" }]} onChange={(matched) => setFilters({ matched })} />
          </>
        } />
    </>
  );
}

export default function SalesLeadsPage() {
  return <OwnerPage title="Leads" description="Enquiries from the website, forms and collab clinics, and who became a patient." filterBar={{ branch: false, compare: false }}>{(args) => <Leads {...args} />}</OwnerPage>;
}
