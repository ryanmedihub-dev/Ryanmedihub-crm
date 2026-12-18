"use client";

import Link from "next/link";
import { use } from "react";
import { Sparkles } from "lucide-react";
import { useOpenAssistant, useRegisterRecord } from "@/components/owner/OwnerNav";
import Updated from "@/components/owner/Updated";
import useOwnerData from "@/components/owner/useOwnerData";
import { BackLink } from "@/components/owner/finance/financeUi";
import { Facts } from "@/components/owner/marketing/marketingUi";
import { MiniTable, linkClass } from "@/components/owner/sales/salesUi";
import { Badge, EmptyState, ErrorState, Page, Panel, Skeleton, buttonClass } from "@/components/ui";
import { formatDate, formatDateTime, formatMoney } from "@/lib/owner/format";

const STATUS_TONE = { Applied: "gray", "Interview Scheduled": "blue", Selected: "green", Rejected: "red", "On Hold": "amber" };
const DOC_TONE = { VERIFIED: "green", UPLOADED: "blue", PENDING: "amber", REJECTED: "red" };
const ONBOARDING = { DOCS_PENDING: "Documents pending", DOCS_SUBMITTED: "Documents submitted", EMPLOYEE_CREATED: "Employee created", OFFER_ISSUED: "Offer issued", CANCELLED: "Cancelled" };
const rupees = (v) => (v === null || v === undefined ? null : formatMoney(v));

export default function CandidatePage({ params }) {
  const { id } = use(params);
  const { data: c, meta, error, isLoading, refreshing, refresh } = useOwnerData(`/api/owner/hr/candidates/${id}`, {});
  const openAssistant = useOpenAssistant();
  useRegisterRecord(c && { type: "candidate", id, label: c.name });
  const back = <BackLink href="/owner/people/hiring">Hiring</BackLink>;
  if (error) return <Page>{back}{error.status === 404 ? <EmptyState title="Candidate not found" /> : <ErrorState description={error.message} onRetry={refresh} />}</Page>;
  if (isLoading || !c) return <Page>{back}<Skeleton className="mb-4 h-24" /><Skeleton className="h-96" /></Page>;
  const status = c.hired ? "Joined" : c.status;
  return (
    <Page>
      {back}
      <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex flex-wrap items-center gap-2 text-xl font-semibold tracking-tight text-gray-900">{c.name || "Candidate"}<Badge tone={c.hired ? "teal" : STATUS_TONE[c.status]}>{status}</Badge></h1>
          <p className="mt-1 text-sm text-gray-600">{[c.position, c.source, `added ${formatDate(c.added)}`].filter(Boolean).join(" · ")}</p>
        </div>
        <Updated meta={meta} onRefresh={refresh} busy={refreshing} />
      </header>
      <div className="grid items-start gap-4 lg:grid-cols-3">
        <div className="min-w-0 space-y-4 lg:col-span-2">
          <Panel title="Interview" description={c.interviewDate ? `On ${formatDate(c.interviewDate)}. One interview round is recorded per candidate.` : "No interview date recorded"}>
            <MiniTable keyOf={(r) => r.key} rows={c.scores} columns={[{ key: "label", label: "Score" }, { key: "value", label: "Out of 10", render: (r) => r.value ?? "—" }]} />
            <p className="mt-3 text-[13px] text-gray-700">Average: <b className="tabular-nums">{c.average ?? "—"}</b></p>
            <Facts items={[["HR comments", c.hrComments], ["Final reference", c.finalReference], ["Final remarks", c.finalRemarks]]} />
          </Panel>
          <Panel flush title="Onboarding documents" description={c.onboarding ? `${ONBOARDING[c.onboarding.status] || c.onboarding.status} · ${c.onboarding.progress.done} of ${c.onboarding.progress.required} required in · started ${formatDate(c.onboarding.started)}${c.onboarding.linkExpires ? ` · link expires ${formatDateTime(c.onboarding.linkExpires)}` : ""}` : "No onboarding started"}>
            {c.onboarding ? (
              <MiniTable keyOf={(r) => r.key} rows={c.onboarding.documents} columns={[
                { key: "label", label: "Document" }, { key: "required", label: "Required", render: (r) => (r.required ? "Yes" : "No") },
                { key: "status", label: "Status", render: (r) => <Badge tone={DOC_TONE[r.status]}>{r.status.charAt(0) + r.status.slice(1).toLowerCase()}{r.rejectReason ? `: ${r.rejectReason}` : ""}</Badge> },
                { key: "files", label: "Files", render: (r) => (r.files.length ? r.files.map((f, i) => <a key={i} href={f.url} target="_blank" rel="noreferrer" className="mr-2 text-blue-700 hover:underline">{f.name}</a>) : "—") },
              ]} />
            ) : <EmptyState title="Onboarding starts when HR selects the candidate" className="py-6" />}
          </Panel>
        </div>
        <aside className="space-y-4">
          <button type="button" onClick={openAssistant} className={buttonClass("secondary", undefined, "w-full justify-center")}><Sparkles className="h-4 w-4" aria-hidden />Ask AI about this candidate</button>
          {c.hired && (
            <Panel title="Employee">
              <Link href={`/owner/people/staff/${c.hired.id}`} className={linkClass}>{c.hired.name}{c.hired.employeeId ? ` (${c.hired.employeeId})` : ""}</Link>
              <p className="mt-1 text-[13px] text-gray-600">{[c.hired.role, c.hired.branch, c.hired.doj && `joined ${formatDate(c.hired.doj)}`, !c.hired.active && "inactive"].filter(Boolean).join(" · ")}</p>
            </Panel>
          )}
          <Panel title="Salary"><Facts items={[["Previous", rupees(c.salary.previous)], ["Expected", rupees(c.salary.expected)], ["Final", rupees(c.salary.final)]]} /></Panel>
          <Panel title="Profile"><Facts items={[["Phone", c.phone], ["Email", c.email], ["Address", c.address], ["HR person", c.assignedHr], ["Experience", [c.experience.type, c.experience.years !== null && `${c.experience.years} yr`].filter(Boolean).join(", ")],
            ["Previous company", c.experience.previousCompany], ["Previous position", c.experience.previousPosition], ["Reason for leaving", c.experience.reasonForLeaving], ["Reference", c.experience.reference]]} /></Panel>
        </aside>
      </div>
    </Page>
  );
}
