"use client";

import { useMemo, useState } from "react";
import { useToast } from "@/components/Toast";
import BreakdownBars from "@/components/owner/BreakdownBars";
import DownloadButton from "@/components/owner/DownloadButton";
import KpiCard, { KpiGrid } from "@/components/owner/KpiCard";
import OwnerPage from "@/components/owner/OwnerPage";
import OwnerTable from "@/components/owner/OwnerTable";
import OwnerTabs from "@/components/owner/OwnerTabs";
import { FilterChip, FilterSelect } from "@/components/owner/TableFilters";
import TrendChart from "@/components/owner/TrendChart";
import Updated from "@/components/owner/Updated";
import useOwnerData from "@/components/owner/useOwnerData";
import { Badge, Button, buttonClass, ConfirmDialog, EmptyState, ErrorState, Field, Input, Modal, Panel, Select, Skeleton, Textarea, table } from "@/components/ui";
import { ALL_BRANCHES } from "@/lib/branches";
import { formatCount, formatDate, formatMoney } from "@/lib/owner/format";
import { LEAD_HEADERS } from "@/lib/owner/marketing";

const TABS = [{ value: "", label: "Performance" }, { value: "campaigns", label: "Campaigns" }, { value: "spend", label: "Enter spend" }, { value: "upload", label: "Upload leads" }];
const PLATFORM_OPTIONS = [{ value: "Meta", label: "Meta" }, { value: "Google", label: "Google" }];
const STATUS_TONE = { Active: "green", Paused: "amber", Ended: "gray" };
const OUTCOME_TONE = { Converted: "green", Came: "blue", "Became patient": "indigo" };
const OUTCOMES = [{ value: "patient", label: "Became patients" }, { value: "came", label: "Came" }, { value: "converted", label: "Converted" }, { value: "notPatient", label: "Not a patient yet" }, { value: "alreadyPatient", label: "Already a patient" }];
const todayIst = () => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
const roasText = (v) => (v === null || v === undefined ? null : `₹${v.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`);
const scrollTo = (id) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });

async function send(url, method, body) {
  const res = await fetch(url, { method, credentials: "include", headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || `Request failed (${res.status})`);
  return json.data;
}

const CAMPAIGN_COLUMNS = [
  { key: "name", label: "Campaign", sort: true, render: (r) => <span className="font-medium text-gray-900">{r.name}</span> },
  { key: "spend", label: "Spend", format: "money", sort: true },
  { key: "leads", label: "Leads", format: "count", sort: true },
  { key: "converted", label: "Converted", format: "count", sort: true },
  { key: "cpl", label: "Cost / lead", format: "money", sort: true },
  { key: "roas", label: "₹ per ₹1", sort: true, render: (r) => roasText(r.roas) || "—" },
  { key: "platform", label: "Platform", hidden: true },
  { key: "branch", label: "Branch", hidden: true },
  { key: "status", label: "Status", hidden: true, render: (r) => <Badge tone={STATUS_TONE[r.status]}>{r.status}</Badge> },
  { key: "clicks", label: "Clicks", format: "count", hidden: true },
  { key: "patients", label: "Patients", format: "count", sort: true, hidden: true },
  { key: "came", label: "Came", format: "count", sort: true, hidden: true },
  { key: "convRate", label: "Conv. %", format: "percent", sort: true, hidden: true },
  { key: "revenue", label: "Earned", format: "money", sort: true, hidden: true },
  { key: "costPerConverted", label: "Cost / converted", format: "money", sort: true, hidden: true },
];
const LEAD_COLUMNS = [
  { key: "leadDate", label: "Lead date", format: "date" },
  { key: "name", label: "Name", render: (r) => <span className="font-medium text-gray-900">{r.name || r.phone}</span> },
  { key: "outcome", label: "Outcome", render: (r) => <Badge tone={OUTCOME_TONE[r.outcome] || "gray"}>{r.outcome}</Badge> },
  { key: "campaign", label: "Campaign" },
  { key: "statusLabel", label: "Patient status" },
  { key: "revenue", label: "Earned", format: "money" },
  { key: "phone", label: "Phone", hidden: true },
  { key: "city", label: "City", hidden: true },
  { key: "branch", label: "Branch", hidden: true },
];

function Performance({ filters, own, setFilters }) {
  const extra = { platform: own.platform };
  const { data: k, meta, error, isLoading, refreshing, refresh } = useOwnerData("/api/owner/marketing/kpis", filters, extra);
  const group = filters.from.slice(0, 7) === filters.to.slice(0, 7) ? "day" : "week";
  const trend = useOwnerData("/api/owner/marketing/by-group", filters, { ...extra, groupBy: group });
  const byBranch = useOwnerData("/api/owner/marketing/by-group", filters, { ...extra, groupBy: "branch" });
  const crm = useOwnerData("/api/owner/marketing/crm-leads", filters);
  const prev = k?.previous || {};
  const toLeads = (outcome) => { setFilters({ outcome }); scrollTo("leads"); };
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <FilterSelect label="Platform" allLabel="All platforms" value={own.platform} options={PLATFORM_OPTIONS} onChange={(platform) => setFilters({ platform })} />
        <Updated meta={meta} onRefresh={refresh} busy={refreshing} />
      </div>
      {error && <ErrorState className="mb-4" description={error.message} onRetry={refresh} />}
      {k && !k.spend && !k.leads && (
        <div className="mb-4 rounded-lg bg-blue-50 px-4 py-2.5 text-[13px] text-blue-900">
          No ad spend or campaign leads are entered for this period. Add campaigns, then{" "}
          <button type="button" className="font-medium underline" onClick={() => setFilters({ tab: "spend" })}>enter daily spend</button> and{" "}
          <button type="button" className="font-medium underline" onClick={() => setFilters({ tab: "upload" })}>upload leads</button>.
          Ad payments and website enquiries come from the books and the CRM, so they show already.
        </div>
      )}
      <KpiGrid className="mb-4">
        <KpiCard label="Ad spend" info="Daily spend entered on the Enter spend tab, for days in the period." format="money" value={k?.spend} previous={prev.spend} goodWhen="down" loading={isLoading} />
        <KpiCard label="Ad payments (books)" info="Money paid for marketing in the books: expenses under the head Marketing (ads, tools, agencies). With a platform picked: only Meta ads / Google ads." format="money" value={k?.adPayments} previous={prev.adPayments} goodWhen="down" loading={isLoading} href="/owner/finance?tab=expenses" />
        <KpiCard label="Leads" info="Campaign leads uploaded with a lead date in the period." value={k?.leads} previous={prev.leads} loading={isLoading} href="#leads" />
        <KpiCard label="Cost per lead" info="Ad spend ÷ leads." format="money" value={k?.cpl} previous={prev.cpl} goodWhen="down" loading={isLoading} />
        <KpiCard label="Became patients" info="Leads whose phone matches a patient created on or after the lead date. When one phone came from several campaigns, the latest lead before the patient was created gets the credit." value={k?.patients} previous={prev.patients} loading={isLoading}
          note={k?.alreadyPatients ? `${formatCount(k.alreadyPatients)} were already patients` : undefined} />
        <KpiCard label="Converted" info="Credited patients now booked, surgery booked or closed. Counted up to today for the leads received in the period." value={k?.converted} previous={prev.converted} loading={isLoading}
          note={k && k.convRate !== null ? `${k.convRate}% of leads` : undefined} />
        <KpiCard label="Earned from leads" info="Payments received from credited patients since their lead date, up to today." format="money" value={k?.revenue} previous={prev.revenue} loading={isLoading} />
        <KpiCard label="₹ earned per ₹1" info="Earned from leads ÷ ad spend (ROAS)." format="text" value={k ? roasText(k.roas) : undefined} loading={isLoading}
          note={k?.costPerConverted ? `${formatMoney(Math.round(k.costPerConverted))} per converted patient` : undefined} />
      </KpiGrid>

      {k?.leads > 0 && (
        <div className="mb-4 flex flex-wrap gap-2 text-[13px]">
          {[["Leads", "", k.leads], ["Became patients", "patient", k.patients], ["Came", "came", k.came], ["Converted", "converted", k.converted]].map(([label, o, n], i) => (
            <button key={label} type="button" onClick={() => toLeads(o)} className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 hover:bg-gray-50">
              {i > 0 && <span className="mr-1 text-gray-400" aria-hidden>→</span>}{label} <span className="font-semibold tabular-nums">{formatCount(n)}</span>
            </button>
          ))}
        </div>
      )}

      <div className="mb-4 grid gap-4 lg:grid-cols-3">
        <Panel title="Spend and leads" description={`Per ${group}`} className="lg:col-span-2">
          {trend.error ? <ErrorState description={trend.error.message} onRetry={trend.refresh} /> : trend.isLoading ? <Skeleton className="h-64" />
            : <TrendChart data={trend.data.rows.map((r) => ({ bucket: r.key, spend: r.spend, leads: r.leads }))} group={group} label="Spend and leads"
              series={[{ key: "spend", label: "Ad spend", type: "bar", format: "money" }, { key: "leads", label: "Leads", type: "line", right: true, format: "count" }]} />}
        </Panel>
        <Panel title="Website and form enquiries" description="Saved in the CRM, by source. Not split by branch." actions={<DownloadButton dataset="marketing.crmLeads" filters={filters} />}>
          {crm.error ? <ErrorState description={crm.error.message} onRetry={crm.refresh} /> : crm.isLoading ? <Skeleton className="h-40" />
            : <BreakdownBars format="count" total={crm.data.total} rows={crm.data.rows.map((r) => ({ key: r.key, label: r.label, value: r.count }))} emptyText="No enquiries in this period" />}
        </Panel>
      </div>

      <div className="mb-4 grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <OwnerTable id="mkt-campaigns" title="Campaigns" description="Click a campaign for its leads" path="/api/owner/marketing/campaign-table" filters={filters} extra={extra}
            defaultSort={{ key: "spend", dir: "desc" }} columns={CAMPAIGN_COLUMNS} download={{ dataset: "marketing.campaigns" }} summary={(d) => `${formatCount(d.total)} campaigns`}
            emptyTitle="No campaigns with spend or leads" onRow={(r) => { setFilters({ campaignId: r.id }); scrollTo("leads"); }} />
        </div>
        <Panel title="Spend by branch">
          {byBranch.error ? <ErrorState description={byBranch.error.message} onRetry={byBranch.refresh} /> : byBranch.isLoading ? <Skeleton className="h-40" />
            : <BreakdownBars format="money" rows={byBranch.data.rows.map((r) => ({ key: r.key, label: r.label, value: r.spend, note: `${formatCount(r.leads)} leads · ${formatCount(r.converted)} converted` }))} emptyText="No spend in this period" />}
        </Panel>
      </div>

      <div id="leads" className="scroll-mt-20">
        <OwnerTable id="mkt-leads" title="Campaign leads" description="Received in the period; outcome up to today. Click one that became a patient to open the patient." path="/api/owner/marketing/campaign-leads"
          filters={filters} extra={{ ...extra, campaignId: own.campaignId, outcome: own.outcome || "all" }} columns={LEAD_COLUMNS}
          download={{ dataset: "marketing.campaignLeads", extra: { campaignId: own.campaignId, outcome: own.outcome } }} summary={(d) => `${formatCount(d.total)} leads`}
          onRow={(r) => r.patientId && window.open(`/owner/patients/${r.patientId}`, "_self")}
          controls={<>
            <FilterSelect label="Outcome" allLabel="All leads" value={own.outcome} options={OUTCOMES} onChange={(outcome) => setFilters({ outcome })} />
            {own.campaignId && <FilterChip onClear={() => setFilters({ campaignId: "" })}>One campaign</FilterChip>}
          </>} />
      </div>
    </>
  );
}

const BLANK = { name: "", platform: "Meta", branch: "", status: "Active", dailyBudget: "", objective: "", targetLocations: "", targetAgeMin: "", targetAgeMax: "", targetGender: "All", startDate: "", endDate: "", platformCampaignId: "", notes: "" };
const formOf = (c) => (c ? Object.fromEntries(Object.keys(BLANK).map((k) => {
  const v = c[k];
  if (k === "targetLocations") return [k, (v || []).join(", ")];
  if (k === "startDate" || k === "endDate") return [k, v ? new Date(new Date(v).getTime() + 5.5 * 3_600_000).toISOString().slice(0, 10) : ""];
  return [k, v ?? ""];
})) : BLANK);

function CampaignForm({ campaign, onClose, onSaved }) {
  const toast = useToast();
  const [f, setF] = useState(() => formOf(campaign));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const save = async (e) => {
    e.preventDefault();
    setBusy(true); setErr("");
    try {
      if (campaign) await send(`/api/owner/marketing/campaigns/${campaign.id}`, "PATCH", f);
      else await send("/api/owner/marketing/campaigns", "POST", f);
      toast.success(f.name, campaign ? "Campaign saved" : "Campaign added");
      onSaved();
    } catch (e2) { setErr(e2.message); } finally { setBusy(false); }
  };
  return (
    <Modal title={campaign ? "Edit campaign" : "Add campaign"} onClose={onClose} busy={busy} size="lg"
      footer={<><Button onClick={onClose} disabled={busy}>Cancel</Button><Button variant="primary" type="submit" form="campaign-form" loading={busy}>Save</Button></>}>
      <form id="campaign-form" onSubmit={save} className="grid gap-3 sm:grid-cols-2">
        {err && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 sm:col-span-2" role="alert">{err}</p>}
        <Field label="Name" htmlFor="c-name" required className="sm:col-span-2"><Input id="c-name" value={f.name} onChange={set("name")} required maxLength={150} /></Field>
        <Field label="Platform" htmlFor="c-platform" required><Select id="c-platform" value={f.platform} onChange={set("platform")}>{PLATFORM_OPTIONS.map((o) => <option key={o.value}>{o.value}</option>)}</Select></Field>
        <Field label="Branch" htmlFor="c-branch" required><Select id="c-branch" value={f.branch} onChange={set("branch")} required><option value="">Pick a branch</option>{ALL_BRANCHES.map((b) => <option key={b}>{b}</option>)}</Select></Field>
        <Field label="Status" htmlFor="c-status"><Select id="c-status" value={f.status} onChange={set("status")}>{["Active", "Paused", "Ended"].map((s) => <option key={s}>{s}</option>)}</Select></Field>
        <Field label="Daily budget (₹)" htmlFor="c-budget"><Input id="c-budget" type="number" min="0" step="any" value={f.dailyBudget} onChange={set("dailyBudget")} /></Field>
        <Field label="Start date" htmlFor="c-start"><Input id="c-start" type="date" value={f.startDate} onChange={set("startDate")} /></Field>
        <Field label="End date" htmlFor="c-end"><Input id="c-end" type="date" value={f.endDate} onChange={set("endDate")} /></Field>
        <Field label="Objective" htmlFor="c-obj"><Input id="c-obj" value={f.objective} onChange={set("objective")} placeholder="e.g. Lead generation" /></Field>
        <Field label="Campaign id on Meta / Google" htmlFor="c-pid"><Input id="c-pid" value={f.platformCampaignId} onChange={set("platformCampaignId")} /></Field>
        <Field label="Target locations" htmlFor="c-loc" hint="Comma separated" className="sm:col-span-2"><Input id="c-loc" value={f.targetLocations} onChange={set("targetLocations")} /></Field>
        <Field label="Age from" htmlFor="c-amin"><Input id="c-amin" type="number" min="0" value={f.targetAgeMin} onChange={set("targetAgeMin")} /></Field>
        <Field label="Age to" htmlFor="c-amax"><Input id="c-amax" type="number" min="0" value={f.targetAgeMax} onChange={set("targetAgeMax")} /></Field>
        <Field label="Gender" htmlFor="c-gender"><Select id="c-gender" value={f.targetGender} onChange={set("targetGender")}>{["All", "Male", "Female"].map((s) => <option key={s}>{s}</option>)}</Select></Field>
        <Field label="Notes" htmlFor="c-notes" className="sm:col-span-2"><Textarea id="c-notes" rows={2} value={f.notes} onChange={set("notes")} /></Field>
      </form>
    </Modal>
  );
}

function Campaigns() {
  const toast = useToast();
  const { data, meta, error, isLoading, refreshing, refresh } = useOwnerData("/api/owner/marketing/campaigns", {});
  const [edit, setEdit] = useState(null); // null | "new" | campaign
  const [del, setDel] = useState(null);
  const [busy, setBusy] = useState(false);
  const remove = async () => {
    setBusy(true);
    try { await send(`/api/owner/marketing/campaigns/${del.id}`, "DELETE"); toast.success(del.name, "Campaign deleted"); setDel(null); refresh(); }
    catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  return (
    <Panel title="Campaigns" description="Add each Meta / Google campaign once. Its daily spend and leads are entered against it." flush
      actions={<div className="flex items-center gap-2"><Updated meta={meta} onRefresh={refresh} busy={refreshing} /><Button variant="primary" size="sm" onClick={() => setEdit("new")}>Add campaign</Button></div>}>
      {error ? <ErrorState description={error.message} onRetry={refresh} /> : isLoading ? <Skeleton className="m-4 h-40" />
        : !data.length ? <EmptyState title="No campaigns yet" description="Add your first campaign to start entering spend and leads." /> : (
          <div className={table.wrap}>
            <table className={table.table}>
              <thead className={table.thead}><tr>{["Campaign", "Platform", "Branch", "Status", "Daily budget", "Spend so far", "Leads", ""].map((h, i) => <th key={i} scope="col" className={[4, 5, 6].includes(i) ? table.thNum : table.th}>{h || <span className="sr-only">Actions</span>}</th>)}</tr></thead>
              <tbody className={table.tbody}>
                {data.map((c) => (
                  <tr key={c.id} className={table.tr}>
                    <td className={table.td}><span className="font-medium text-gray-900">{c.name}</span>{c.objective && <p className="text-xs text-gray-500">{c.objective}</p>}</td>
                    <td className={table.td}>{c.platform}</td>
                    <td className={table.td}>{c.branch}</td>
                    <td className={table.td}><Badge tone={STATUS_TONE[c.status]}>{c.status}</Badge></td>
                    <td className={table.tdNum}>{c.dailyBudget ? formatMoney(c.dailyBudget) : "—"}</td>
                    <td className={table.tdNum}>{formatMoney(c.totalSpend)}<p className="text-xs text-gray-500">{formatCount(c.spendDays)} days</p></td>
                    <td className={table.tdNum}>{formatCount(c.totalLeads)}</td>
                    <td className={`${table.td} whitespace-nowrap text-right`}>
                      <Button size="sm" onClick={() => setEdit(c)}>Edit</Button>
                      {!c.totalSpend && !c.totalLeads && <Button size="sm" variant="danger-ghost" className="ml-1" onClick={() => setDel(c)}>Delete</Button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      {edit && <CampaignForm campaign={edit === "new" ? null : edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); refresh(); }} />}
      {del && <ConfirmDialog title="Delete campaign?" message={`${del.name} has no spend or leads, so it can be deleted. Campaigns with spend or leads can only be ended.`} confirmLabel="Delete" busy={busy} onConfirm={remove} onClose={() => setDel(null)} />}
    </Panel>
  );
}

function SpendEntry() {
  const toast = useToast();
  const [date, setDate] = useState(todayIst);
  const { data, meta, error, isLoading, refreshing, refresh } = useOwnerData("/api/owner/marketing/spend", {}, { date });
  const [edits, setEdits] = useState({});
  const [busy, setBusy] = useState(false);
  const rows = useMemo(() => (data?.rows || []).map((r) => ({ ...r, ...edits[r.campaignId] })), [data, edits]);
  const total = rows.reduce((s, r) => s + (Number(r.amount) || 0), 0);
  const dirty = Object.keys(edits).length > 0;
  const set = (id, k, v) => setEdits((e) => ({ ...e, [id]: { ...e[id], [k]: v } }));
  const save = async () => {
    setBusy(true);
    try {
      const entries = rows.filter((r) => edits[r.campaignId]).map((r) => ({ campaignId: r.campaignId, amount: r.amount ?? "", clicks: r.clicks ?? "" }));
      const res = await send("/api/owner/marketing/spend", "PUT", { date, entries });
      toast.success(`${res.saved} saved${res.removed ? `, ${res.removed} cleared` : ""}`, `Spend for ${formatDate(`${date}T12:00:00+05:30`)}`);
      setEdits({}); refresh();
    } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  return (
    <Panel title="Enter daily ad spend" flush
      description="One amount per campaign per day, as shown in Meta / Google ads manager. Saving a day again replaces it; clear an amount to remove it."
      actions={<div className="flex flex-wrap items-center gap-2">
        <Updated meta={meta} onRefresh={refresh} busy={refreshing} />
        <label className="sr-only" htmlFor="spend-day">Day</label>
        <Input id="spend-day" type="date" value={date} max={todayIst()} className="w-40" onChange={(e) => { if (e.target.value) { setDate(e.target.value); setEdits({}); } }} />
      </div>}>
      {error ? <ErrorState description={error.message} onRetry={refresh} /> : isLoading ? <Skeleton className="m-4 h-40" />
        : !rows.length ? <EmptyState title="No active campaigns" description="Add a campaign on the Campaigns tab first." /> : (
          <>
            <div className={table.wrap}>
              <table className={table.table}>
                <thead className={table.thead}><tr><th scope="col" className={table.th}>Campaign</th><th scope="col" className={table.th}>Branch</th><th scope="col" className={table.thNum}>Daily budget</th><th scope="col" className={table.thNum}>Spend (₹)</th><th scope="col" className={table.thNum}>Clicks</th></tr></thead>
                <tbody className={table.tbody}>
                  {rows.map((r) => (
                    <tr key={r.campaignId} className={table.tr}>
                      <td className={table.td}><span className="font-medium text-gray-900">{r.name}</span> <span className="text-xs text-gray-500">{r.platform}{r.status !== "Active" ? ` · ${r.status}` : ""}</span></td>
                      <td className={table.td}>{r.branch}</td>
                      <td className={table.tdNum}>{r.dailyBudget ? formatMoney(r.dailyBudget) : "—"}</td>
                      <td className={table.tdNum}><Input aria-label={`Spend for ${r.name}`} type="number" min="0" step="any" inputMode="decimal" className="ml-auto w-32 text-right" value={r.amount ?? ""} onChange={(e) => set(r.campaignId, "amount", e.target.value)} /></td>
                      <td className={table.tdNum}><Input aria-label={`Clicks for ${r.name}`} type="number" min="0" step="1" inputMode="numeric" className="ml-auto w-24 text-right" value={r.clicks ?? ""} onChange={(e) => set(r.campaignId, "clicks", e.target.value)} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-100 px-4 py-3">
              <p className="text-sm text-gray-600">Total for the day: <span className="font-semibold text-gray-900 tabular-nums">{formatMoney(total)}</span></p>
              <div className="flex gap-2">
                {dirty && <Button onClick={() => setEdits({})} disabled={busy}>Undo changes</Button>}
                <Button variant="primary" onClick={save} loading={busy} disabled={!dirty}>Save</Button>
              </div>
            </div>
          </>
        )}
    </Panel>
  );
}

const CHUNK = 2000;
const PROBLEM = { exists: "Already uploaded for this campaign", duplicateInFile: "Same phone earlier in the file" };
function UploadLeads() {
  const toast = useToast();
  const campaigns = useOwnerData("/api/owner/marketing/campaigns", {});
  const batches = useOwnerData("/api/owner/marketing/leads/batches", {});
  const [campaignId, setCampaignId] = useState("");
  const [file, setFile] = useState(null); // { name, rows }
  const [check, setCheck] = useState(null);
  const [busy, setBusy] = useState("");
  const [revert, setRevert] = useState(null);
  const [failedOf, setFailedOf] = useState(null);

  const read = async (f) => {
    setCheck(null); setFile(null);
    if (!f) return;
    try {
      const XLSX = await import("xlsx");
      const wb = XLSX.read(await f.arrayBuffer(), { cellDates: true });
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: "", raw: false, dateNF: "dd/mm/yyyy", blankrows: false });
      if (!rows.length) throw new Error("The file has no rows");
      if (!Object.keys(rows[0]).some((k) => k.trim().toLowerCase() === "phone")) throw new Error("No Phone column found. Use the template.");
      setFile({ name: f.name, rows });
    } catch (e) { toast.error(e.message, "Couldn't read the file"); }
  };
  const validate = async () => {
    setBusy("validate");
    try { setCheck(await send("/api/owner/marketing/leads/validate", "POST", { campaignId, rows: file.rows })); }
    catch (e) { toast.error(e.message); } finally { setBusy(""); }
  };
  const commit = async () => {
    setBusy("commit");
    let batchId, created = 0, failed = 0;
    try {
      for (let i = 0; i < file.rows.length; i += CHUNK) {
        const res = await send("/api/owner/marketing/leads/commit", "POST", { campaignId, rows: file.rows.slice(i, i + CHUNK), fileName: file.name, batchId, offset: i, final: i + CHUNK >= file.rows.length });
        batchId = res.batchId; created += res.created; failed += res.failed;
      }
      toast.success(`${formatCount(created)} leads added${failed ? `, ${formatCount(failed)} skipped` : ""}`, "Upload done");
      setFile(null); setCheck(null);
    } catch (e) {
      toast.error(created ? `${e.message}. ${formatCount(created)} leads were added before this; revert the upload below and try again.` : e.message, "Upload stopped");
    } finally { setBusy(""); batches.refresh(); campaigns.refresh(); }
  };
  const doRevert = async () => {
    setBusy("revert");
    try { const r = await send(`/api/owner/marketing/leads/batches/${revert.id}/revert`, "POST"); toast.success(`${formatCount(r.removed)} leads removed`, "Upload reverted"); setRevert(null); batches.refresh(); campaigns.refresh(); }
    catch (e) { toast.error(e.message); } finally { setBusy(""); }
  };
  const s = check?.summary;
  return (
    <div className="space-y-4">
      <Panel title="Upload campaign leads" description={`Excel or CSV from Meta / Google lead forms. Columns: ${LEAD_HEADERS.join(", ")}. Only Phone is required; any other column is kept with the lead.`}
        actions={<a href="/api/owner/marketing/leads/template" className={buttonClass("secondary", "sm")}>Download template</a>}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Campaign" htmlFor="u-campaign" required>
            <Select id="u-campaign" value={campaignId} onChange={(e) => { setCampaignId(e.target.value); setCheck(null); }}>
              <option value="">Pick a campaign</option>
              {(campaigns.data || []).filter((c) => c.status !== "Ended").map((c) => <option key={c.id} value={c.id}>{c.name} ({c.platform}, {c.branch})</option>)}
            </Select>
          </Field>
          <Field label="File" htmlFor="u-file" hint={file ? `${formatCount(file.rows.length)} rows read from ${file.name}` : undefined}>
            <Input id="u-file" type="file" accept=".xlsx,.xls,.csv" onChange={(e) => read(e.target.files?.[0])} />
          </Field>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button onClick={validate} loading={busy === "validate"} disabled={!campaignId || !file || !!busy}>Check file</Button>
          <Button variant="primary" onClick={commit} loading={busy === "commit"} disabled={!s?.new || !!busy}>{s?.new ? `Add ${formatCount(s.new)} leads` : "Add leads"}</Button>
        </div>
        {s && (
          <div className="mt-4 space-y-3">
            <div className="flex flex-wrap gap-2 text-[13px]">
              <Badge tone="green">{formatCount(s.new)} new</Badge>
              {s.exists > 0 && <Badge>{formatCount(s.exists)} already uploaded</Badge>}
              {s.duplicateInFile > 0 && <Badge>{formatCount(s.duplicateInFile)} repeated in the file</Badge>}
              {s.invalid > 0 && <Badge tone="red">{formatCount(s.invalid)} with errors (skipped)</Badge>}
              {s.warnings > 0 && <Badge tone="amber">{formatCount(s.warnings)} with warnings</Badge>}
            </div>
            {check.problems.length > 0 && (
              <div className={`${table.wrap} max-h-72 overflow-y-auto`}>
                <table className={table.table}>
                  <thead className={table.thead}><tr><th scope="col" className={table.th}>Row</th><th scope="col" className={table.th}>Phone</th><th scope="col" className={table.th}>Problem</th></tr></thead>
                  <tbody className={table.tbody}>
                    {check.problems.map((p) => (
                      <tr key={p.rowNumber} className={table.tr}>
                        <td className={table.td}>{p.rowNumber}</td>
                        <td className={table.td}>{p.phone || "—"}</td>
                        <td className={table.td}>{[...p.errors, ...p.warnings, PROBLEM[p.status]].filter(Boolean).join(" · ")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </Panel>

      <Panel title="Past uploads" flush actions={<Updated meta={batches.meta} onRefresh={batches.refresh} busy={batches.refreshing} />}>
        {batches.error ? <ErrorState description={batches.error.message} onRetry={batches.refresh} /> : batches.isLoading ? <Skeleton className="m-4 h-32" />
          : !batches.data.length ? <EmptyState title="No uploads yet" /> : (
            <div className={table.wrap}>
              <table className={table.table}>
                <thead className={table.thead}><tr>{["#", "Campaign", "File", "Added", "Skipped", "Phones that are patients", "By", "When", ""].map((h, i) => <th key={i} scope="col" className={[3, 4, 5].includes(i) ? table.thNum : table.th}>{h || <span className="sr-only">Actions</span>}</th>)}</tr></thead>
                <tbody className={table.tbody}>
                  {batches.data.map((b) => (
                    <tr key={b.id} className={table.tr}>
                      <td className={table.td}>{b.batchNo}</td>
                      <td className={table.td}>{b.campaign}</td>
                      <td className={table.td}>{b.fileName}</td>
                      <td className={table.tdNum}>{b.status === "reverted" ? <Badge>Reverted</Badge> : formatCount(b.created)}</td>
                      <td className={table.tdNum}>{b.failed ? <button type="button" className="text-blue-700 hover:underline" onClick={() => setFailedOf(b)}>{formatCount(b.failed)}</button> : 0}</td>
                      <td className={table.tdNum}>{b.matchedPatients ?? "—"}</td>
                      <td className={table.td}>{b.by}</td>
                      <td className={table.td}>{formatDate(b.at)}</td>
                      <td className={`${table.td} text-right`}>{!["reverted", "processing"].includes(b.status) && <Button size="sm" variant="danger-ghost" onClick={() => setRevert(b)}>Revert</Button>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
      </Panel>
      {revert && <ConfirmDialog title="Revert this upload?" message={`The ${formatCount(revert.created)} leads it added to ${revert.campaign} will be removed. Patients are not touched.`} confirmLabel="Revert" busy={busy === "revert"} onConfirm={doRevert} onClose={() => setRevert(null)} />}
      {failedOf && (
        <Modal title={`Skipped rows, upload #${failedOf.batchNo}`} onClose={() => setFailedOf(null)}>
          <ul className="max-h-96 space-y-1 overflow-y-auto text-[13px]">{failedOf.failedRows.map((r, i) => <li key={i}><span className="font-medium">Row {r.rowNumber}:</span> {r.error}</li>)}</ul>
          {failedOf.failed > failedOf.failedRows.length && <p className="mt-2 text-xs text-gray-500">First {failedOf.failedRows.length} shown.</p>}
        </Modal>
      )}
    </div>
  );
}

function Marketing({ filters, setFilters, params }) {
  const tab = params.get("tab") || "";
  const own = { platform: params.get("platform") || "", campaignId: params.get("campaignId") || "", outcome: params.get("outcome") || "" };
  return (
    <>
      <OwnerTabs label="Section" tabs={TABS} value={TABS.some((t) => t.value === tab) ? tab : ""} onChange={(t) => setFilters({ tab: t })} className="mb-4 max-w-full overflow-x-auto" />
      {tab === "campaigns" ? <Campaigns /> : tab === "spend" ? <SpendEntry /> : tab === "upload" ? <UploadLeads />
        : <Performance filters={filters} own={own} setFilters={setFilters} />}
    </>
  );
}

export default function MarketingPage() {
  return (
    <OwnerPage title="Marketing" description="Ad spend, campaign leads and what they became.">
      {(args) => <Marketing {...args} />}
    </OwnerPage>
  );
}
