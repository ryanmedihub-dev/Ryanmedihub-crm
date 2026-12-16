"use client";

import KpiCard, { KpiGrid } from "@/components/owner/KpiCard";
import OwnerPage from "@/components/owner/OwnerPage";
import Updated from "@/components/owner/Updated";
import useOwnerData from "@/components/owner/useOwnerData";
import { ErrorState } from "@/components/ui";

const KPIS = [["revenue", "money"], ["cashCollected", "money"], ["transactions", "count"], ["patientsPaying", "count"]];

function SalesPreview({ filters }) {
  const { data, meta, error, isLoading, refreshing, refresh } = useOwnerData("/api/owner/sales/kpis", filters);
  return (
    <section aria-labelledby="sales-preview">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 id="sales-preview" className="text-sm font-semibold text-gray-900">Sales (preview)</h2>
        <Updated meta={meta} onRefresh={refresh} busy={refreshing} />
      </div>
      {error ? <ErrorState description={error.message} onRetry={refresh} /> : (
        <KpiGrid>
          {KPIS.map(([k, format]) => (
            <KpiCard key={k} definitionId={k} format={format} value={data?.[k]} previous={filters.compare ? data?.previous[k] : undefined} loading={isLoading} />
          ))}
        </KpiGrid>
      )}
    </section>
  );
}

export default function OwnerDashboard() {
  return (
    <OwnerPage title="Overview" description="How the business is doing." defaultPreset="today">
      {({ filters }) => <SalesPreview filters={filters} />}
    </OwnerPage>
  );
}
