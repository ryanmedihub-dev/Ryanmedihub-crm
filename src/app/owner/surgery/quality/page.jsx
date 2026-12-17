"use client";

import { Star } from "lucide-react";
import BreakdownBars from "@/components/owner/BreakdownBars";
import KpiCard, { KpiGrid } from "@/components/owner/KpiCard";
import OwnerPage from "@/components/owner/OwnerPage";
import OwnerTable from "@/components/owner/OwnerTable";
import { FilterSearch, FilterSelect } from "@/components/owner/TableFilters";
import Updated from "@/components/owner/Updated";
import useOwnerData from "@/components/owner/useOwnerData";
import { patientHref } from "@/components/owner/clinic/clinicUi";
import { MiniTable } from "@/components/owner/sales/salesUi";
import { EmptyState, ErrorState, Panel, Skeleton } from "@/components/ui";
import { formatCount } from "@/lib/owner/format";

const Stars = ({ n }) => <span className="inline-flex items-center gap-1 tabular-nums"><Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" aria-hidden />{n} <span className="text-gray-500">of 5</span></span>;
const rating = { key: "rating", label: "Rating", sort: true, render: (r) => <Stars n={r.rating} /> };
const COLUMNS = [
  { key: "name", label: "Patient", sort: true }, rating, { key: "verdict", label: "Verdict" }, { key: "issueText", label: "Issues", render: (r) => r.issueText || "None" }, { key: "branch", label: "Branch" }, { key: "doctor", label: "Doctor", render: (r) => r.doctor || "—" },
  { key: "seniorTech", label: "Senior technician", hidden: true, render: (r) => r.seniorTech || "—" }, { key: "date", label: "Surgery date", format: "date", sort: true }, { key: "reviewedAt", label: "Reviewed", format: "date", sort: true }, { key: "confidence", label: "AI confidence", hidden: true },
];

function Quality({ filters, setFilters, params }) {
  const extra = { rating: params.get("rating") || "", q: params.get("q") || "" };
  const { data: d, meta, error, isLoading, refreshing, refresh } = useOwnerData("/api/owner/surgery-dept/quality", filters, { pageSize: 1 });
  if (error) return <ErrorState description={error.message} onRetry={refresh} />;
  const state = d && [d.running && `${formatCount(d.running)} reviews are in progress`, d.failed && `${formatCount(d.failed)} failed`].filter(Boolean).join(", ");
  const people = (rows) => <MiniTable rows={rows} empty="No names recorded on the reviewed surgeries" columns={[{ key: "label", label: "Name" }, { key: "reviews", label: "Reviews", format: "count" }, rating]} />;
  return (
    <>
      <div className="mb-3 flex items-center justify-between gap-3 text-xs text-gray-500"><span>AI opinions of closed cases&apos; photos, for surgeries from 1 Dec 2026. By review date.{state && ` All periods: ${state}.`}</span><Updated meta={meta} onRefresh={refresh} busy={refreshing} /></div>
      {isLoading ? <Skeleton className="h-96" /> : !d.reviews ? <Panel><EmptyState title="No photo reviews in this period" description="Reviews appear here when the AI finishes them." /></Panel> : (
        <>
          <KpiGrid className="mb-5">
            <KpiCard label="Reviews" value={d.reviews} />
            <KpiCard label="Average rating" info="Out of 5." value={d.average} note={d.reviews < 10 ? `out of 5 · only ${formatCount(d.reviews)} ${d.reviews === 1 ? "review" : "reviews"}` : "out of 5"} />
          </KpiGrid>
          <div className="mb-5 grid gap-4 md:grid-cols-2">
            <Panel title="Ratings" description="Click one to filter the list"><BreakdownBars format="count" rows={d.ratings.map((r) => ({ key: String(r.rating), label: `${r.rating} of 5`, value: r.count }))} onSelect={(v) => setFilters({ rating: v })} /></Panel>
            <Panel title="Common issues" description="In the AI's own words, so similar issues can appear twice"><BreakdownBars format="count" rows={d.issues.map((x) => ({ key: x.key, label: x.label, value: x.count, note: x.major ? `${formatCount(x.major)} major` : undefined }))} emptyText="No issues named" /></Panel>
            <Panel flush title="By doctor" description="A case counts for every doctor on it">{people(d.byDoctor)}</Panel>
            <Panel flush title="By technician" description="Senior technicians and implanters">{people(d.byTechnician)}</Panel>
          </div>
          <OwnerTable id="surgery-quality" title="Reviewed patients" path="/api/owner/surgery-dept/quality" filters={filters} extra={extra} columns={COLUMNS} defaultSort={{ key: "reviewedAt", dir: "desc" }} rowHref={(r) => `${patientHref(r.id)}?tab=review`} download={{ dataset: "surgery.quality" }} emptyTitle="No reviews match these filters" summary={(x) => `${formatCount(x.total)} reviews`}
            controls={<><FilterSearch value={extra.q} onChange={(q) => setFilters({ q })} /><FilterSelect label="Rating" value={extra.rating} options={[5, 4, 3, 2, 1].map((n) => ({ value: String(n), label: `${n} of 5` }))} onChange={(v) => setFilters({ rating: v })} /></>} />
        </>
      )}
    </>
  );
}

export default function QualityPage() {
  return <OwnerPage title="Photo quality" description="AI review of before and after photos." filterBar={{ compare: false }}>{(args) => <Quality {...args} />}</OwnerPage>;
}
