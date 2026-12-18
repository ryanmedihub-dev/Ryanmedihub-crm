"use client";

import Link from "next/link";
import OwnerPage from "@/components/owner/OwnerPage";
import OwnerTable from "@/components/owner/OwnerTable";
import OwnerTabs from "@/components/owner/OwnerTabs";
import { FilterSearch, FilterSelect } from "@/components/owner/TableFilters";
import useOwnerData from "@/components/owner/useOwnerData";
import { Badge, ErrorState, Skeleton } from "@/components/ui";
import { formatCount, formatDate } from "@/lib/owner/format";

const STATUSES = ["Applied", "Interview Scheduled", "Selected", "Rejected", "On Hold"];
const STATUS_TONE = { Applied: "gray", "Interview Scheduled": "blue", Selected: "green", Rejected: "red", "On Hold": "amber", Joined: "teal" };
const VIEWS = [{ value: "", label: "Board" }, { value: "grid", label: "Grid" }];
const href = (id) => `/owner/people/hiring/${id}`;

const COLUMNS = [
  { key: "added", label: "Added", format: "date" },
  { key: "name", label: "Name", render: (r) => <span className="font-medium text-gray-900">{r.name}</span> },
  { key: "position", label: "Position" },
  { key: "status", label: "Status", render: (r) => <Badge tone={STATUS_TONE[r.hiredEmployeeId ? "Joined" : r.status]}>{r.hiredEmployeeId ? "Joined" : r.status}</Badge> },
  { key: "interviewDate", label: "Interview", format: "date" },
  { key: "score", label: "Score /10", render: (r) => (r.score === null ? "—" : r.score) },
  { key: "assignedHr", label: "HR person" },
  { key: "source", label: "Source", hidden: true },
  { key: "phone", label: "Phone", hidden: true },
  { key: "expectedSalary", label: "Expected salary", format: "money", hidden: true },
  { key: "finalSalary", label: "Final salary", format: "money", hidden: true },
];

// Read-only cards: a click opens the candidate.
function Board({ filters, q }) {
  const { data, error, isLoading, refresh } = useOwnerData("/api/owner/hr/pipeline", filters, { q });
  if (error) return <ErrorState description={error.message} onRetry={refresh} />;
  if (isLoading || !data) return <Skeleton className="h-96" />;
  return (
    <>
      <div className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-2">
        {data.columns.map((c) => (
          <section key={c.key} aria-label={c.label} className="flex w-64 shrink-0 flex-col rounded-xl bg-gray-50 p-2">
            <h2 className="flex items-center justify-between px-1.5 pb-2 pt-1 text-[13px] font-semibold text-gray-900"><span>{c.label}</span><Badge tone={STATUS_TONE[c.key]}>{formatCount(c.count)}</Badge></h2>
            <ol className="max-h-[32rem] space-y-2 overflow-y-auto">
              {c.cards.map((k) => (
                <li key={k.id}>
                  <Link href={href(k.id)} className="block rounded-lg border border-gray-200 bg-white px-3 py-2 text-[13px] hover:border-gray-300 hover:shadow-sm">
                    <span className="block truncate font-medium text-gray-900">{k.name || "No name"}</span>
                    <span className="block truncate text-xs text-gray-500">{k.position || "No position"}</span>
                    <span className="mt-1 flex justify-between text-xs text-gray-500"><span>{k.interviewDate ? `Interview ${formatDate(k.interviewDate)}` : `Added ${formatDate(k.added)}`}</span>{k.score !== null && <span className="tabular-nums">{k.score}/10</span>}</span>
                    {k.assignedHr && <span className="block truncate text-xs text-gray-400">{k.assignedHr}</span>}
                  </Link>
                </li>
              ))}
            </ol>
            {c.count > c.cards.length && <p className="px-1.5 pt-2 text-xs text-gray-500">Newest {c.cards.length} of {formatCount(c.count)}. The grid lists all.</p>}
          </section>
        ))}
      </div>
      {data.other > 0 && <p className="mt-2 text-xs text-gray-500">{formatCount(data.other)} candidates have another status and aren&apos;t on the board.</p>}
    </>
  );
}

function Hiring({ filters, setFilters, params }) {
  const own = { view: params.get("view") || "", status: params.get("status") || "", q: params.get("q") || "" };
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <OwnerTabs label="View" tabs={VIEWS} value={own.view === "grid" ? "grid" : ""} onChange={(view) => setFilters({ view })} />
        {own.view !== "grid" && <FilterSearch value={own.q} onChange={(q) => setFilters({ q })} placeholder="Candidate name" />}
      </div>
      <p className="mb-3 text-[13px] text-gray-500">Candidates added in the period, by their status today. Candidates have no branch.</p>
      {own.view === "grid" ? (
        <OwnerTable id="hr-candidates" views title="Candidates" description="Added in the period" path="/api/owner/hr/candidates" filters={filters}
          extra={{ status: own.status, q: own.q }} columns={COLUMNS} download={{ dataset: "hr.candidates", extra: { status: own.status } }} summary={(d) => `${formatCount(d.total)} candidates`} rowHref={(r) => href(r.id)}
          controls={<>
            <FilterSelect label="Status" allLabel="All statuses" value={own.status} options={STATUSES.map((s) => ({ value: s, label: s }))} onChange={(status) => setFilters({ status })} />
            <FilterSearch value={own.q} onChange={(q) => setFilters({ q })} placeholder="Name, position or phone" />
          </>} />
      ) : <Board filters={filters} q={own.q} />}
    </>
  );
}

export default function HiringPage() {
  return <OwnerPage title="Hiring" description="Candidates and where they are." filterBar={{ branch: false, compare: false }}>{(args) => <Hiring {...args} />}</OwnerPage>;
}
