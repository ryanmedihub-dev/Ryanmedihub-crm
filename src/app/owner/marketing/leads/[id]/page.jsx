"use client";

import Link from "next/link";
import { use } from "react";
import { ArrowLeft, Sparkles } from "lucide-react";
import { useOpenAssistant, useRegisterRecord } from "@/components/owner/OwnerNav";
import StatusBadge from "@/components/owner/StatusBadge";
import Updated from "@/components/owner/Updated";
import RecordAlerts from "@/components/owner/alerts/RecordAlerts";
import useOwnerData from "@/components/owner/useOwnerData";
import { Contact } from "@/components/owner/clinic/clinicUi";
import { CampaignName, Facts, Journey, OutcomeBadge, PlatformPill, money } from "@/components/owner/marketing/marketingUi";
import { MiniTable, linkClass } from "@/components/owner/sales/salesUi";
import { EmptyState, ErrorState, Page, Panel, Skeleton, buttonClass } from "@/components/ui";
import { formatDate, formatDateTime } from "@/lib/owner/format";

export default function LeadPage({ params }) {
  const { id } = use(params);
  const { data: d, meta, error, isLoading, refreshing, refresh } = useOwnerData(`/api/owner/marketing/leads/${id}`);
  const openAssistant = useOpenAssistant();
  useRegisterRecord(d?.lead && { type: "lead", id, label: d.lead.name || d.lead.phone });
  const back = <Link href="/owner/marketing/leads" className="mb-4 inline-flex items-center gap-1.5 text-[13px] text-gray-500 hover:text-gray-900"><ArrowLeft className="h-4 w-4" aria-hidden />Campaign leads</Link>;
  if (error) return <Page>{back}{error.status === 404 ? <EmptyState title="Lead not found" description="It doesn't exist, or its upload was reverted." /> : <ErrorState description={error.message} onRetry={refresh} />}</Page>;
  if (isLoading) return <Page>{back}<Skeleton className="mb-4 h-24" /><Skeleton className="h-96" /></Page>;
  const l = d.lead, p = d.patient;
  return (
    <Page>
      {back}
      <header className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2"><h1 className="text-xl font-semibold tracking-tight text-gray-900">{l.name || "Unnamed lead"}</h1><OutcomeBadge outcome={l.outcome} /></div>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-gray-600"><Contact phone={l.phone} /><CampaignName id={l.campaignId} name={l.campaign} /><PlatformPill platform={l.platform} /><span>{l.branch}</span><span>Lead {formatDate(l.leadDate)}</span></p>
        </div>
        <Updated meta={meta} onRefresh={refresh} busy={refreshing} />
      </header>
      <div className="grid items-start gap-4 lg:grid-cols-3">
        <div className="min-w-0 space-y-4 lg:col-span-2">
          <Panel title="Journey" description={p ? "From the lead to today, from the patient with this phone" : "No patient has this phone number yet"}><Journey items={d.timeline} /></Panel>
          {p && (
            <Panel title="Patient" actions={<Link href={`/owner/clinic/patients/${p.id}`} className="text-[13px] font-medium text-indigo-700 hover:underline">Open the patient file</Link>}>
              <Facts items={[
                ["Name", p.name], ["Status", <StatusBadge key="s" status={p.status} />], ["Branch", p.branch], ["Agent", p.agent], ["Counsellor", p.counsellor], ["Package", money(p.package)], ["Received", money(p.received)], ["Pending", money(p.pending)],
                ["Earned since this lead", money(l.revenue)], ["Credit", l.credited ? "This lead brought the patient" : l.outcome === "Already a patient" ? "Already a patient when this lead came" : "Another lead brought the patient"],
              ]} />
            </Panel>
          )}
          <Panel flush title="Other campaigns with this phone" description="Any date">
            <MiniTable rows={d.others} empty="This phone came from no other campaign" columns={[{ key: "campaign", label: "Campaign", render: (r) => <CampaignName id={r.campaignId} name={r.campaign} /> }, { key: "platform", label: "Platform" }, { key: "leadDate", label: "Lead date", format: "date" }, { key: "outcome", label: "Outcome", render: (r) => <Link href={`/owner/marketing/leads/${r.id}`} className={linkClass}>{r.outcome}</Link> }]} />
          </Panel>
          <p className="text-[13px] text-gray-500">Calls to this lead will show here once the calling system is connected.</p>
        </div>
        <aside className="space-y-4">
          <RecordAlerts id={id} />
          <button type="button" onClick={openAssistant} className={buttonClass("secondary", undefined, "w-full justify-center")}><Sparkles className="h-4 w-4" aria-hidden />Ask AI about this lead</button>
          <Panel title="From the upload">
            <Facts items={[["Email", l.email], ["City", l.city], ["Lead id on the platform", l.platformLeadId], ...l.extra.map((x) => [x.label, x.value]), ["Uploaded", `${formatDateTime(l.uploadedAt)}${l.uploadedBy ? ` by ${l.uploadedBy}` : ""}`], ["Upload", l.batchNo ? `#${l.batchNo}${l.fileName ? ` · ${l.fileName}` : ""}` : ""]]} />
          </Panel>
        </aside>
      </div>
    </Page>
  );
}
