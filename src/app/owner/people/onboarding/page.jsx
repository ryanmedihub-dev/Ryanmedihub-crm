"use client";

import Link from "next/link";
import DownloadButton from "@/components/owner/DownloadButton";
import OwnerPage from "@/components/owner/OwnerPage";
import useOwnerData from "@/components/owner/useOwnerData";
import { Badge, EmptyState, ErrorState, Panel, Skeleton, table } from "@/components/ui";
import { formatCount, formatDate, formatDateTime } from "@/lib/owner/format";

const TONE = { DOCS_PENDING: "amber", DOCS_SUBMITTED: "blue", EMPLOYEE_CREATED: "teal", OFFER_ISSUED: "green", CANCELLED: "gray" };
const linkState = (o) => (!o.linkExpires ? (o.status === "DOCS_PENDING" ? "—" : "Done") : new Date(o.linkExpires) < new Date() ? <span className="text-rose-700">Expired {formatDateTime(o.linkExpires)}</span> : `Open till ${formatDateTime(o.linkExpires)}`);

function Onboarding({ filters, setFilters, params }) {
  const status = params.get("status") || "", stuck = params.get("stuck") === "1";
  const { data, error, isLoading, refresh } = useOwnerData("/api/owner/hr/onboarding", filters, { status, stuck: stuck || undefined });
  const chip = (on) => `rounded-lg border px-3 py-1.5 text-[13px] ${on ? "border-blue-300 bg-blue-50 text-blue-900" : "border-gray-200 bg-white hover:bg-gray-50"}`;
  return (
    <Panel title="Onboardings" description={stuck ? "Not finished 7+ days after they started" : "Now, newest change first"} flush actions={<DownloadButton dataset="hr.onboarding" filters={filters} extra={{ status }} />}>
      {error ? <ErrorState description={error.message} onRetry={refresh} /> : isLoading ? <Skeleton className="m-4 h-48" /> : (
        <>
          <div className="flex flex-wrap gap-2 px-4 py-3">
            <button type="button" onClick={() => setFilters({ stuck: stuck ? "" : "1", status: "" })} className={chip(stuck)}>Stuck 7+ days</button>
            {data.byStatus.filter((s) => s.count || s.key === status).map((s) => (
              <button key={s.key} type="button" onClick={() => setFilters({ status: s.key === status ? "" : s.key, stuck: "" })} className={chip(s.key === status && !stuck)}>
                {s.label} <span className="font-semibold tabular-nums">{formatCount(s.count)}</span>
              </button>
            ))}
          </div>
          {!data.rows.length ? <EmptyState title="No onboardings" className="py-8" /> : (
            <div className={table.wrap}>
              <table className={table.table}>
                <thead className={table.thead}><tr>{["Name", "Designation", "Branch", "Status", "Documents", "Link", "Offer letter", "Started"].map((h, i) => <th key={h} scope="col" className={i === 4 ? table.thNum : table.th}>{h}</th>)}</tr></thead>
                <tbody className={table.tbody}>
                  {data.rows.map((o) => {
                    const pct = o.docsRequired ? Math.round((o.docsDone / o.docsRequired) * 100) : 0;
                    const to = o.employeeId ? `/owner/people/staff/${o.employeeId}` : o.candidateId ? `/owner/people/hiring/${o.candidateId}` : null;
                    return (
                      <tr key={o.id} className={table.tr}>
                        <td className={table.td}>{to ? <Link href={to} className="font-medium text-gray-900 hover:underline">{o.name}</Link> : <span className="font-medium text-gray-900">{o.name}</span>}</td>
                        <td className={table.td}>{o.designation}</td>
                        <td className={table.td}>{o.branch}</td>
                        <td className={table.td}><Badge tone={TONE[o.status]}>{o.statusLabel}</Badge></td>
                        <td className={table.tdNum}>
                          <span className="inline-flex items-center gap-2">
                            <span className="h-1.5 w-16 rounded-full bg-gray-100" aria-hidden><span className="block h-1.5 rounded-full bg-blue-600" style={{ width: `${pct}%` }} /></span>
                            {o.docsDone} / {o.docsRequired}{o.docsRejected ? <span className="text-rose-700">({o.docsRejected} rejected)</span> : null}
                          </span>
                        </td>
                        <td className={table.td}>{linkState(o)}</td>
                        <td className={table.td}>{o.offerIssued ? <Badge tone="green">Issued</Badge> : o.status === "EMPLOYEE_CREATED" ? <Badge tone="amber">Not yet</Badge> : "—"}</td>
                        <td className={table.td}>{formatDate(o.started)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </Panel>
  );
}

export default function OnboardingPage() {
  return <OwnerPage title="Onboarding" description="Selected candidates handing in their documents." filterBar={{ period: false, branch: false, compare: false }}>{(args) => <Onboarding {...args} />}</OwnerPage>;
}
