"use client";

import OwnerPage from "@/components/owner/OwnerPage";
import OwnerTable from "@/components/owner/OwnerTable";
import { FilterChip, FilterSearch, FilterSelect } from "@/components/owner/TableFilters";
import TrendChart from "@/components/owner/TrendChart";
import Updated from "@/components/owner/Updated";
import useOwnerData from "@/components/owner/useOwnerData";
import { Badge, ErrorState, Panel, Skeleton } from "@/components/ui";
import { formatCount } from "@/lib/owner/format";

const COLUMNS = [
  { key: "at", label: "Asked at", format: "datetime" },
  { key: "channel", label: "Channel", render: (r) => <Badge tone={r.channel === "whatsapp" ? "green" : "blue"}>{r.channel === "whatsapp" ? "WhatsApp" : "Web"}</Badge> },
  { key: "question", label: "Question", render: (r) => <span className="line-clamp-2 max-w-md text-gray-900" title={r.answer}>{r.question}</span> },
  { key: "tools", label: "Tools used", render: (r) => <span className="text-xs text-gray-500">{r.tools || "None"}</span> },
  { key: "tokens", label: "Tokens", format: "count" },
  { key: "seconds", label: "Seconds", render: (r) => (r.seconds != null ? `${r.seconds}s` : "") },
  { key: "feedback", label: "Feedback", render: (r) => (r.feedback === "up" ? "👍" : r.feedback === "down" ? "👎" : "") },
  { key: "error", label: "Error", render: (r) => (r.error ? <span className="text-xs text-red-600">{r.error}</span> : "") },
  { key: "userKey", label: "Asked by", hidden: true },
];

function Activity({ filters, setFilters, params }) {
  const own = { channel: params.get("channel") || "", feedback: params.get("feedback") || "", q: params.get("q") || "", failed: params.get("failed") || "" };
  const extra = { channel: own.channel, feedback: own.feedback, q: own.q, failed: own.failed };
  const { data, meta, error, isLoading, refreshing, refresh } = useOwnerData("/api/owner/assistant/logs", filters, { ...extra, pageSize: 1 });
  const days = data?.days || [];
  const tokens = days.reduce((s, d) => s + d.web + d.whatsapp, 0);

  return (
    <>
      <Panel title="Tokens used per day" description={data ? `${formatCount(tokens)} tokens · ${formatCount(data.total)} questions in the period` : "Web and WhatsApp, IST days."}
        actions={<Updated meta={meta} onRefresh={refresh} busy={refreshing} />} className="mb-4">
        {error ? <ErrorState description={error.message} onRetry={refresh} /> : isLoading ? <Skeleton className="h-56" />
          : <TrendChart data={days} format="count" label="Tokens per day" height={220}
            series={[{ key: "web", label: "Web", stack: "t", format: "count" }, { key: "whatsapp", label: "WhatsApp", stack: "t", format: "count" }]} />}
      </Panel>
      <OwnerTable id="ai-activity" title="Questions" description="Every question asked to the assistant. Hover a question for the answer." path="/api/owner/assistant/logs"
        filters={filters} extra={extra} columns={COLUMNS} download={{ dataset: "ai.logs", extra }} summary={(d) => `${formatCount(d.total)} questions`}
        controls={<>
          <FilterSelect label="Channel" allLabel="All channels" value={own.channel} options={[{ value: "web", label: "Web" }, { value: "whatsapp", label: "WhatsApp" }]} onChange={(channel) => setFilters({ channel })} />
          <FilterSelect label="Feedback" allLabel="Any feedback" value={own.feedback} options={[{ value: "up", label: "👍 Good" }, { value: "down", label: "👎 Bad" }, { value: "none", label: "No feedback" }]} onChange={(feedback) => setFilters({ feedback })} />
          <FilterSearch value={own.q} onChange={(q) => setFilters({ q })} placeholder="Words in the question" />
          {own.failed ? <FilterChip onClear={() => setFilters({ failed: "" })}>Failed only</FilterChip>
            : <button type="button" onClick={() => setFilters({ failed: "1" })} className="text-xs font-medium text-blue-700 hover:underline">Failed only</button>}
        </>} />
    </>
  );
}

export default function ActivityPage() {
  return (
    <OwnerPage title="Assistant activity" description="What was asked, which data the assistant used, tokens and feedback." filterBar={{ compare: false, branch: false }}>
      {(args) => <Activity {...args} />}
    </OwnerPage>
  );
}
