"use client";

import Link from "next/link";
import { Info } from "lucide-react";
import BreakdownBars from "@/components/owner/BreakdownBars";
import KpiCard, { KpiGrid } from "@/components/owner/KpiCard";
import OwnerPage from "@/components/owner/OwnerPage";
import Updated from "@/components/owner/Updated";
import useOwnerData, { ownerUrl } from "@/components/owner/useOwnerData";
import { clinicHref, netText, NET_INFO, RESTART_NOTE } from "@/components/owner/collab/collabUi";
import { ErrorState, Panel, Skeleton } from "@/components/ui";
import { COLLAB_BRANCHES } from "@/lib/branches";
import { formatMoney } from "@/lib/owner/format";

const more = "text-sm font-medium text-blue-700 hover:underline";

function Collab({ filters }) {
  const { data: k, meta, error, isLoading, refreshing, refresh } = useOwnerData("/api/owner/collab/overview", filters);
  const prev = k?.previous || {};
  const net = k?.net ?? 0;
  return (
    <>
      <p className="mb-4 flex items-start gap-2 rounded-lg bg-blue-50 px-4 py-2.5 text-[13px] text-blue-900"><Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /><span>{RESTART_NOTE}</span></p>
      <div className="mb-3 flex justify-end"><Updated meta={meta} onRefresh={refresh} busy={refreshing} /></div>
      {error && <ErrorState className="mb-4" description={error.message} onRetry={refresh} />}
      <KpiGrid className="mb-4 xl:grid-cols-6">
        <KpiCard label="Patients" info="Appointments in the collab cities: patients with a visit date in the period." value={k?.appointments} previous={prev.appointments} loading={isLoading} note={k ? `${k.consulted} came` : undefined} />
        <KpiCard label="Converted" info="Of those patients, the ones now booked, surgery booked or closed." value={k?.converted} previous={prev.converted} loading={isLoading} />
        <KpiCard label="Money earned" info="Payments received in the period at the collab cities (same as Sales & Revenue for these cities), including money the clinic collected." format="money" value={k?.revenue} previous={prev.revenue} loading={isLoading} />
        <KpiCard label="Open cases" info="Collab cases open now, whatever the period." value={k?.openCases} loading={isLoading} href={ownerUrl("/owner/collab/cases", filters)} />
        <KpiCard label="Balance with clinics" info={NET_INFO} format="money" value={k ? Math.abs(net) : undefined} loading={isLoading}
          note={k ? <span className={net > 0 ? "text-emerald-700" : net < 0 ? "text-rose-700" : undefined}>{netText(net)}</span> : undefined} href={ownerUrl("/owner/collab/clinics", filters)} />
        <KpiCard label="Settled in period" info="Settlements dated in the period: what the clinics paid us and what we paid them." format="money" value={k ? k.settlements.theyPaid + k.settlements.wePaid : undefined} loading={isLoading}
          note={k ? `${formatMoney(k.settlements.theyPaid)} in · ${formatMoney(k.settlements.wePaid)} out` : undefined} href={ownerUrl("/owner/collab/settlements", filters)} />
      </KpiGrid>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Panel title="Money earned by city" description="In the period" actions={<Link href={ownerUrl("/owner/collab/clinics", filters)} className={more}>All {COLLAB_BRANCHES.length} cities →</Link>}>
          {!k ? <Skeleton className="h-64" /> : <BreakdownBars top={14} rows={k.cities.filter((c) => c.revenue).map((c) => ({ key: c.key, label: c.label, value: c.revenue, note: `${c.converted} converted`, href: ownerUrl(clinicHref(c.key), filters) }))} emptyText="Nothing earned in this period" />}
        </Panel>
        <Panel title="Balance with each clinic" description="Now. + they owe us, − we owe them">
          {!k ? <Skeleton className="h-64" /> : (
            <ul className="divide-y divide-gray-100">
              {[...k.cities].filter((c) => c.net).sort((a, b) => Math.abs(b.net) - Math.abs(a.net)).map((c) => (
                <li key={c.key}>
                  <Link href={ownerUrl(clinicHref(c.key), filters, { tab: "statement" })} className="flex items-baseline justify-between gap-3 py-2 text-[13px] hover:bg-gray-50">
                    <span className="text-gray-700">{c.label}<span className="ml-2 text-xs text-gray-400">{c.openCases} open</span></span>
                    <span className={`tabular-nums font-medium ${c.net > 0 ? "text-emerald-700" : "text-rose-700"}`}>{c.net > 0 ? "+" : "−"}{formatMoney(Math.round(Math.abs(c.net)))}</span>
                  </Link>
                </li>
              ))}
              {!k.cities.some((c) => c.net) && <li className="py-6 text-center text-[13px] text-gray-500">Settled up with every clinic</li>}
            </ul>
          )}
        </Panel>
      </div>
    </>
  );
}

export default function CollabPage() {
  return <OwnerPage title="Collab Clinics" description={`${COLLAB_BRANCHES.length} partner cities: patients, money and settlements.`} filterBar={{ branch: false }}>{(args) => <Collab {...args} />}</OwnerPage>;
}
