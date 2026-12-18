"use client";

import { useEffect, useRef, useState } from "react";
import DownloadButton from "@/components/owner/DownloadButton";
import OwnerPage from "@/components/owner/OwnerPage";
import Updated from "@/components/owner/Updated";
import useOwnerData from "@/components/owner/useOwnerData";
import { EmptyState, ErrorState, Field, Input, Panel, Select, Skeleton, table } from "@/components/ui";
import { COLLAB_BRANCHES } from "@/lib/branches";
import { branchLabel } from "@/lib/owner/filters";
import { formatCount, formatDateTime } from "@/lib/owner/format";

// In the nav order; each holds the dataset departments that belong to it.
const DEPARTMENTS = [["sales", "Sales", ["sales"]], ["clinic", "Clinic & Counselling", ["clinic", "patients"]], ["surgery", "Surgery", ["surgery"]], ["marketing", "Marketing", ["marketing"]], ["finance", "Finance", ["finance"]], ["collab", "Collab", ["collab"]], ["people", "HR & People", ["hr", "team"]], ["inventory", "Inventory", ["inventory"]], ["tools", "Tools", ["tools"]]];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
// The dataset filters this page can offer (others, like one person's id, are set from the department pages).
const CHOICES = {
  platform: ["Meta", "Google"], outcome: ["patient", "came", "converted", "notPatient", "alreadyPatient"], scope: ["period", "open"], clinic: COLLAB_BRANCHES,
  role: ["agent", "counsellor"], category: ["TRANSPLANT", "SERVICE", "MEDICINE"], active: ["active", "inactive", "all"], dateField: ["visitDate", "createdAt", "surgeryDate"],
  month: MONTHS.map((m, i) => [String(i + 1), m]), as: ["agent", "counsellor"],
};
const TEXT = { q: "Search", status: "Status", position: "Position", procedure: "Procedure", technique: "Technique", head: "Expense head", subType: "Sub-type", method: "Payment method", account: "Account", purpose: "Purpose", type: "Type", location: "Location", year: "Year", minPending: "Owes more than (₹)", roleGroup: "Role group" };
const keyOf = (f) => f.split(/[:( ]/)[0];
const offered = (d) => d.filters.map(keyOf).filter((k) => CHOICES[k] || TEXT[k]);
const ruleText = (d) => {
  const period = d.filters.find((f) => f.startsWith("period"));
  return [period ? `Period${period.includes(":") ? ` (${period.split(":")[1]})` : ""}` : "As of now", d.filters.some((f) => f.startsWith("branch")) && "branch"].filter(Boolean).join(" · ");
};

// "~N rows", asked only once the card is on screen.
function RowCount({ dataset, filters, extra }) {
  const ref = useRef(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || seen) return;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setSeen(true));
    io.observe(el);
    return () => io.disconnect();
  }, [seen]);
  const { data, error } = useOwnerData(seen ? "/api/owner/export/count" : null, filters, { dataset, ...extra });
  return <span ref={ref} className="text-xs tabular-nums text-gray-500">{error ? "Count not available" : data ? `~${formatCount(data.count)}${data.capped ? "+" : ""} rows` : seen ? "Counting…" : " "}</span>;
}

function Card({ d, filters, on, onPick }) {
  return (
    <button type="button" onClick={() => onPick(d.id)} aria-pressed={on}
      className={`flex flex-col items-start gap-1 rounded-xl border px-4 py-3 text-left transition-colors ${on ? "border-blue-400 bg-blue-50/60 ring-1 ring-blue-400" : "border-gray-200 bg-white hover:border-gray-300 hover:bg-gray-50/50"}`}>
      <span className="text-sm font-medium text-gray-900">{d.title}</span>
      <span className="line-clamp-2 text-xs text-gray-600">{d.description}</span>
      <span className="mt-auto flex w-full items-center justify-between gap-2 pt-1 text-xs text-gray-500"><span>{ruleText(d)}</span><RowCount dataset={d.id} filters={filters} /></span>
    </button>
  );
}

function Chosen({ d, filters }) {
  const [own, setOwn] = useState({});
  const [cols, setCols] = useState(() => new Set(d.columns.map((c) => c.key)));
  const extra = { ...Object.fromEntries(Object.entries(own).filter(([, v]) => v !== "")), ...(cols.size < d.columns.length && { columns: d.columns.filter((c) => cols.has(c.key)).map((c) => c.key).join(",") }) };
  const toggle = (k) => setCols((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  return (
    <Panel title={d.title} description={d.description} className="lg:sticky lg:top-4"
      actions={cols.size ? <DownloadButton dataset={d.id} filters={filters} extra={extra} label="Download" size="md" /> : null}>
      <dl className="mb-4 space-y-1 text-[13px]">
        <div className="flex gap-2"><dt className="w-16 shrink-0 text-gray-500">Period</dt><dd>{d.filters.some((f) => f.startsWith("period")) ? `${filters.from} to ${filters.to} (set at the top)` : "As of now"}</dd></div>
        {d.filters.some((f) => f.startsWith("branch")) && <div className="flex gap-2"><dt className="w-16 shrink-0 text-gray-500">Branch</dt><dd>{branchLabel(filters.branch)} (set at the top)</dd></div>}
        <div className="flex gap-2"><dt className="w-16 shrink-0 text-gray-500">Rows</dt><dd><RowCount dataset={d.id} filters={filters} extra={own} /></dd></div>
      </dl>
      {offered(d).length > 0 && (
        <div className="mb-4 grid gap-3 sm:grid-cols-2">
          {offered(d).map((k) => (
            <Field key={k} label={TEXT[k] || k.charAt(0).toUpperCase() + k.slice(1)} htmlFor={`f-${k}`}>
              {CHOICES[k] ? (
                <Select id={`f-${k}`} value={own[k] || ""} onChange={(e) => setOwn((o) => ({ ...o, [k]: e.target.value }))}>
                  <option value="">Any</option>
                  {CHOICES[k].map((c) => (Array.isArray(c) ? <option key={c[0]} value={c[0]}>{c[1]}</option> : <option key={c}>{c}</option>))}
                </Select>
              ) : <Input id={`f-${k}`} value={own[k] || ""} onChange={(e) => setOwn((o) => ({ ...o, [k]: e.target.value }))} placeholder="Any" />}
            </Field>
          ))}
        </div>
      )}
      <fieldset>
        <legend className="mb-2 flex w-full items-center justify-between text-sm font-medium text-gray-700">
          Columns ({cols.size} of {d.columns.length})
          <span className="space-x-3 text-xs font-normal">
            <button type="button" className="text-blue-700 hover:underline" onClick={() => setCols(new Set(d.columns.map((c) => c.key)))}>All</button>
            <button type="button" className="text-blue-700 hover:underline" onClick={() => setCols(new Set())}>None</button>
          </span>
        </legend>
        <div className="grid max-h-72 gap-x-4 gap-y-1 overflow-y-auto pr-1 sm:grid-cols-2">
          {d.columns.map((c) => (
            <label key={c.key} className="flex items-center gap-2 text-[13px] text-gray-700">
              <input type="checkbox" checked={cols.has(c.key)} onChange={() => toggle(c.key)} className="rounded border-gray-300" />{c.label}
            </label>
          ))}
        </div>
      </fieldset>
      {cols.size === 0 && <p className="mt-2 text-xs text-rose-700">Pick at least one column.</p>}
      <p className="mt-3 text-xs text-gray-500">Excel up to 50,000 rows (bigger files come as CSV); at most 100,000 rows. Choose a shorter period for more.</p>
    </Panel>
  );
}

function Recent() {
  const { data, meta, error, isLoading, refreshing, refresh } = useOwnerData("/api/owner/export/recent", {});
  const summary = (f) => [f.from && f.to ? `${f.from} to ${f.to}` : "", f.branch && f.branch !== "All" ? branchLabel(f.branch) : "", ...Object.entries(f).filter(([k, v]) => !["from", "to", "preset", "branch", "compare", "columns"].includes(k) && v !== "" && v !== undefined).map(([k, v]) => `${k}: ${v}`), f.columns ? "some columns" : ""].filter(Boolean).join(" · ");
  return (
    <Panel title="Recent downloads" flush actions={<Updated meta={meta} onRefresh={refresh} busy={refreshing} />}>
      {error ? <ErrorState description={error.message} onRetry={refresh} /> : isLoading ? <Skeleton className="m-4 h-32" /> : !data.length ? <EmptyState title="No downloads yet" /> : (
        <div className={table.wrap}>
          <table className={table.table}>
            <thead className={table.thead}><tr>{["Download", "Filters", "Rows", "By", "When", ""].map((h, i) => <th key={i} scope="col" className={i === 2 ? table.thNum : table.th}>{h || <span className="sr-only">Again</span>}</th>)}</tr></thead>
            <tbody className={table.tbody}>
              {data.map((l) => {
                const { from, to, branch, preset: _p, compare: _c, ...own } = l.filters;
                return (
                  <tr key={l.id} className={table.tr}>
                    <td className={table.td}><span className="font-medium text-gray-900">{l.title}</span> <span className="text-xs uppercase text-gray-400">{l.format}</span></td>
                    <td className={`${table.td} max-w-xs truncate text-gray-600`} title={summary(l.filters)}>{summary(l.filters) || "—"}</td>
                    <td className={table.tdNum}>{formatCount(l.rows)}{l.truncated ? "+" : ""}</td>
                    <td className={table.td}>{l.by}</td>
                    <td className={table.td}>{formatDateTime(l.at)}</td>
                    <td className={`${table.td} text-right`}><DownloadButton dataset={l.dataset} filters={{ preset: "custom", from, to, branch }} extra={own} label="Again" /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

function Downloads({ filters }) {
  const { data, error, isLoading, refresh } = useOwnerData("/api/owner/export/datasets", {});
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState(null);
  const text = q.trim().toLowerCase();
  const match = (d) => !text || `${d.title} ${d.description}`.toLowerCase().includes(text);
  const list = (data || []).filter(match);
  const chosen = (data || []).find((d) => d.id === picked);
  const grid = (items) => <div className="grid gap-3 sm:grid-cols-2">{items.map((d) => <Card key={d.id} d={d} filters={filters} on={d.id === picked} onPick={setPicked} />)}</div>;

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
        <div className="space-y-6">
          <div className="max-w-md">
            <label htmlFor="dl-search" className="sr-only">Find a download</label>
            <Input id="dl-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a download, e.g. payables, candidates" />
          </div>
          {error ? <ErrorState description={error.message} onRetry={refresh} /> : isLoading ? <Skeleton className="h-64" /> : (
            <>
              {DEPARTMENTS.map(([dept, label, of]) => {
                const items = list.filter((d) => !d.raw && of.includes(d.department));
                return items.length ? <section key={dept} aria-labelledby={`dl-${dept}`}><h2 id={`dl-${dept}`} className="mb-2 text-sm font-semibold text-gray-900">{label}</h2>{grid(items)}</section> : null;
              })}
              {list.some((d) => d.raw) && (
                <details className="group rounded-xl border border-gray-200 bg-white" open={!!text}>
                  <summary className="cursor-pointer px-4 py-3 text-sm font-semibold text-gray-900">All raw data <span className="font-normal text-gray-500">— every record and field of a collection</span></summary>
                  <div className="border-t border-gray-100 p-4">{grid(list.filter((d) => d.raw))}</div>
                </details>
              )}
              {!list.length && <EmptyState title="No download matches" description="Try another word." />}
            </>
          )}
        </div>
        <div>{chosen ? <Chosen key={chosen.id} d={chosen} filters={filters} /> : <Panel title="Pick a download"><p className="text-sm text-gray-600">Choose what you need on the left. You can then pick its columns and download it as Excel or CSV for the period and branch set at the top.</p></Panel>}</div>
      </div>
      <Recent />
    </div>
  );
}

export default function DownloadsPage() {
  return (
    <OwnerPage title="Downloads" description="Download any data as Excel. Pick what you need, set the period, download." filterBar={{ compare: false }}>
      {({ filters }) => <Downloads filters={filters} />}
    </OwnerPage>
  );
}
