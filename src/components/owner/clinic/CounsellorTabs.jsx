"use client";

import KpiCard, { KpiGrid } from "@/components/owner/KpiCard";
import OwnerTable from "@/components/owner/OwnerTable";
import TrendChart from "@/components/owner/TrendChart";
import { Ready } from "@/components/owner/sales/AgentTabs";
import { Funnel, MiniTable } from "@/components/owner/sales/salesUi";
import { Panel } from "@/components/ui";
import { formatCount, formatMoney, formatPercent } from "@/lib/owner/format";
import { CONSULTATIONS } from "./clinicUi";

// The counselling lens of a staff file (StaffProfile): agent = useOwnerData of /api/owner/clinic/counsellors/<id>.
const SPLIT = [{ key: "consulted", label: "Came", format: "count" }, { key: "converted", label: "Converted", format: "count" }, { key: "conversionRate", label: "Conversion", format: "percent" }];

export function CounsellorTiles({ agent }) {
  const f = agent.data?.figures, loading = agent.isLoading;
  return (
    <KpiGrid>
      <KpiCard label="Counselled" info="Patients with a visit date in the period who came and were counselled by them." value={f?.counselled} loading={loading} />
      <KpiCard label="Converted" info="Of those, how many have paid something." value={f?.converted} loading={loading} note={f && `${formatPercent(f.conversionRate)} of those counselled`} />
      <KpiCard label="Package value sold" info="Final package of the patients they counselled who converted." format="money" value={f?.packageValue} loading={loading} note={f?.avgPackage ? `${formatMoney(Math.round(f.avgPackage))} on average` : undefined} />
      <KpiCard definitionId="byCounsellor" label="Paid by their patients" format="money" value={f?.revenue} loading={loading} />
    </KpiGrid>
  );
}

export default function CounsellorTab({ tab, id, agent, filters }) {
  const F = { ...filters, branch: "All" };
  if (tab === "consultations") return (
    <OwnerTable id="counsellor-consultations" title="Patients they counselled" description="Visit date in the period" path="/api/owner/clinic/consultations" filters={F} extra={{ counsellorId: id }} defaultSort={{ key: "visitDate", dir: "desc" }}
      columns={CONSULTATIONS.filter((c) => c.key !== "counsellor")} download={{ dataset: "clinic.consultations" }} summary={(d) => `${formatCount(d.total)} patients`} />
  );
  return (
    <Ready agent={agent}>
      {(d) => {
        if (tab === "conversion") return (
          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="Patient journey" description="Patients with a visit date in the period, where they are today" className="lg:col-span-2"><Funnel f={d.funnel} /></Panel>
            <Panel flush title="By technique suggested"><MiniTable rows={d.byTechnique} columns={[{ key: "label", label: "Technique" }, ...SPLIT]} /></Panel>
            <Panel flush title="By who brought the patient"><MiniTable rows={d.byAgent} columns={[{ key: "label", label: "Agent" }, ...SPLIT]} /></Panel>
          </div>
        );
        if (tab === "packages") {
          const k = d.packages;
          return (
            <div className="space-y-4">
              <KpiGrid>
                <KpiCard label="Average package quoted" info="Only patients with both a quoted package and a final package recorded." format="money" value={k.avgQuoted} note={`${formatCount(k.withBoth)} patients with both recorded`} />
                <KpiCard label="Average final package" info="The same patients as the quoted average." format="money" value={k.avgFinal} />
                <KpiCard label="Discounts given" info="Discount recorded on the patients they counselled in the period." format="money" value={k.discount} goodWhen="down" note={`${formatCount(k.discounted)} patients`} />
                <KpiCard label="Received so far" info="Money received from these patients to date, as recorded on each patient." format="money" value={k.received} />
              </KpiGrid>
              <OwnerTable id="counsellor-packages" title="Packages" description="Largest final package first" path="/api/owner/clinic/consultations" filters={F} extra={{ counsellorId: id }} defaultSort={{ key: "finalPackage", dir: "desc" }} download={{ dataset: "clinic.consultations" }}
                columns={[...["name", "techniqueSuggested", "quoted", "finalPackage"].map((x) => CONSULTATIONS.find((c) => c.key === x)), { key: "discount", label: "Discount", format: "money" }, ...["received", "status"].map((x) => CONSULTATIONS.find((c) => c.key === x))]} />
            </div>
          );
        }
        return (
          <div className="space-y-4">
            <Panel title="Patients per month" description="Last 12 months, by visit date">
              <TrendChart label="Patients per month" group="month" format="count" data={d.months.map((m) => ({ bucket: m.key, consulted: m.consulted, converted: m.converted }))} series={[{ key: "consulted", label: "Counselled", color: "#93c5fd" }, { key: "converted", label: "Converted", color: "#2563eb" }]} />
            </Panel>
            <Panel title="Package value sold and money paid, per month" description="Sold: by visit month. Paid: in the month, by all patients they counselled">
              <TrendChart label="Package value sold and money paid per month" group="month" data={d.months.map((m) => ({ bucket: m.key, packageValue: m.packageValue, revenue: m.revenue }))} series={[{ key: "packageValue", label: "Package value sold", color: "#93c5fd" }, { key: "revenue", label: "Paid by their patients", color: "#2563eb" }]} />
            </Panel>
          </div>
        );
      }}
    </Ready>
  );
}
