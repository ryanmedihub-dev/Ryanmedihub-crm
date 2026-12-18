"use client";

import Link from "next/link";
import BreakdownBars from "@/components/owner/BreakdownBars";
import KpiCard, { KpiGrid } from "@/components/owner/KpiCard";
import OwnerTable from "@/components/owner/OwnerTable";
import StatusBadge from "@/components/owner/StatusBadge";
import { FilterSearch, FilterSelect } from "@/components/owner/TableFilters";
import useOwnerData from "@/components/owner/useOwnerData";
import { Badge, Panel } from "@/components/ui";
import { formatCount } from "@/lib/owner/format";
import { linkClass } from "./salesUi";

/*
 * CRM enquiries (website, forms, collab) and the patient of the same phone. One metric
 * (salesOrg.leads), two pages: Sales → Leads (lens "sales": the call-back view) and
 * Marketing → Website enquiries (lens "marketing": which source brings patients).
 */
const TAGS = [...["Google", "Meta", "Form", "Collab"].map((t) => ({ value: `${t} Leads`, label: t })), { value: "untagged", label: "Untagged" }];
const SOURCE = { key: "tag", label: "Source", render: (r) => r.tag.replace(/ Leads$/, "") };
const PATIENT = { key: "patient", label: "Patient", render: (r) => (r.patientId ? <><Link href={`/owner/clinic/patients/${r.patientId}`} className={linkClass}>{r.patient || "Open"}</Link>{!r.credited && <span className="ml-1.5 text-xs text-gray-500">{r.alreadyPatient ? "before the enquiry" : "from a later enquiry"}</span>}</> : "—") };
const STATUS = { key: "status", label: "Patient status", render: (r) => (r.status ? <StatusBadge status={r.status} /> : "—") };
const COLUMNS = {
  sales: [
    { key: "name", label: "Name" }, { key: "phone", label: "Phone" }, { key: "createdAt", label: "Received", format: "date" }, SOURCE, PATIENT, STATUS,
    { key: "location", label: "Location" }, { key: "visitPlan", label: "Visit plan" }, { key: "visitDate", label: "Visit date", format: "date" }, { key: "remarks", label: "Remarks" },
  ],
  marketing: [
    { key: "name", label: "Name" }, SOURCE, { key: "createdAt", label: "Received", format: "date" }, PATIENT,
    { key: "converted", label: "Converted", render: (r) => (r.converted ? <Badge tone="green">Converted</Badge> : r.came ? <Badge tone="blue">Came</Badge> : "—") }, STATUS,
    { key: "phone", label: "Phone", hidden: true }, { key: "location", label: "Location", hidden: true }, { key: "remarks", label: "Remarks", hidden: true },
  ],
};

export default function Enquiries({ filters, setFilters, params, lens = "sales" }) {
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
        <KpiCard label="Converted" info="Of those who became patients after the enquiry, how many booked, booked surgery or closed, up to today." value={c?.converted} loading={isLoading} />
      </KpiGrid>
      {lens === "marketing" && data && (
        <Panel title="By source" description="Enquiries, and the share that converted. Click one to list it." className="mb-5">
          <BreakdownBars format="count" rows={data.sources.map((s) => ({ key: s.key, label: s.label, value: s.leads, note: `${formatCount(s.becamePatients)} became patients · ${formatCount(s.converted)} converted (${s.rate ?? 0}%)` }))} onSelect={(tag) => setFilters({ tag: tag === "Untagged" ? "untagged" : tag })} emptyText="No enquiries in this period" />
        </Panel>
      )}
      <OwnerTable id={lens === "sales" ? "sales-leads" : "mkt-enquiries"} title="Enquiries" description="Newest first, with the patient of the same phone number" path="/api/owner/sales-dept/leads" filters={F} extra={extra} columns={COLUMNS[lens]} download={{ dataset: "salesDept.leads" }} summary={(d) => `${formatCount(d.total)} enquiries`}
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
