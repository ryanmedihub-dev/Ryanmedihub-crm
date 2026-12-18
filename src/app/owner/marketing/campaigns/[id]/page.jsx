"use client";

import Link from "next/link";
import { use, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Sparkles } from "lucide-react";
import { useToast } from "@/components/Toast";
import KpiCard, { KpiGrid } from "@/components/owner/KpiCard";
import OwnerFilterBar from "@/components/owner/OwnerFilterBar";
import { useOpenAssistant, useRegisterRecord } from "@/components/owner/OwnerNav";
import OwnerTable from "@/components/owner/OwnerTable";
import OwnerTabs from "@/components/owner/OwnerTabs";
import { FilterSearch, FilterSelect } from "@/components/owner/TableFilters";
import TrendChart from "@/components/owner/TrendChart";
import Updated from "@/components/owner/Updated";
import RecordAlerts from "@/components/owner/alerts/RecordAlerts";
import useOwnerData from "@/components/owner/useOwnerData";
import useOwnerFilters from "@/components/owner/useOwnerFilters";
import { CampaignForm, SpendEntry, UploadLeads, roasText, send } from "@/components/owner/marketing/entry";
import { Facts, LEAD_COLUMNS, OUTCOMES, PlatformPill, StatusPill, money } from "@/components/owner/marketing/marketingUi";
import { MiniTable } from "@/components/owner/sales/salesUi";
import { Button, ConfirmDialog, EmptyState, ErrorState, Modal, Page, Panel, Skeleton, buttonClass } from "@/components/ui";
import { formatCount, formatDate, formatMoney, formatPercent } from "@/lib/owner/format";

const TABS = [{ value: "performance", label: "Performance" }, { value: "leads", label: "Leads" }, { value: "spend", label: "Spend log" }, { value: "uploads", label: "Uploads" }, { value: "patients", label: "Patients" }];
const STEPS = [["leads", "Leads"], ["patients", "Became patients"], ["came", "Came"], ["converted", "Converted"]];

function Funnel({ f }) {
  if (!f.leads) return <EmptyState title="No leads in this period" className="py-8" />;
  return (
    <ol className="space-y-2">
      {STEPS.map(([k, label]) => (
        <li key={k} className="text-[13px]">
          <span className="flex justify-between gap-3"><span className="text-gray-700">{label}</span><span className="font-medium tabular-nums text-gray-900">{formatCount(f[k])}<span className="ml-2 inline-block w-12 text-right text-xs font-normal text-gray-500">{formatPercent(Math.round((f[k] / f.leads) * 1000) / 10)}</span></span></span>
          <span className="mt-1 block h-2 rounded-full bg-gray-100" aria-hidden><span className="block h-full rounded-full bg-indigo-500" style={{ width: `${(f[k] / f.leads) * 100}%` }} /></span>
        </li>
      ))}
    </ol>
  );
}

function Performance({ d, compare }) {
  const f = d.figures, was = (k) => (compare ? f.previous[k] : undefined);
  return (
    <div className="space-y-4">
      <KpiGrid>
        <KpiCard label="Spend" format="money" value={f.spend} previous={was("spend")} goodWhen="down" note={f.clicks ? `${formatCount(f.clicks)} clicks` : undefined} />
        <KpiCard label="Leads" value={f.leads} previous={was("leads")} note={f.cpl !== null ? `${formatMoney(f.cpl)} per lead` : undefined} />
        <KpiCard label="Converted" value={f.converted} previous={was("converted")} note={f.convRate !== null ? `${f.convRate}% of leads` : undefined} />
        <KpiCard label="₹ earned per ₹1" format="text" value={roasText(f.roas) || "—"} note={`${formatMoney(f.revenue)} earned`} />
      </KpiGrid>
      <Panel title="Spend and leads" description={`Per ${d.group}`}>
        <TrendChart label="Spend and leads" group={d.group} data={d.trend.map((r) => ({ bucket: r.key, spend: r.spend, leads: r.leads }))} series={[{ key: "spend", label: "Spend", format: "money" }, { key: "leads", label: "Leads", type: "line", right: true, format: "count" }]} />
      </Panel>
      <Panel title="What the leads did" description="Leads of the period, up to today"><Funnel f={f} /></Panel>
    </div>
  );
}

function SpendLog({ d }) {
  const [day, setDay] = useState(null);
  return (
    <Panel flush title="Spend log" description="Each day's spend in the period. Click a day to change it.">
      <MiniTable keyOf={(r) => r.key} rows={d.spendLog} empty="No spend entered in this period" columns={[
        { key: "day", label: "Date", render: (r) => <button type="button" onClick={() => setDay(r.day)} className="font-medium text-indigo-700 hover:underline">{formatDate(`${r.day}T12:00:00+05:30`)}</button> },
        { key: "amount", label: "Spend", format: "money" }, { key: "clicks", label: "Clicks", format: "count" }, { key: "leads", label: "Leads that day", format: "count" }, { key: "cpl", label: "Cost / lead", format: "money" }, { key: "enteredBy", label: "Entered by" },
      ]} />
      {day && <Modal size="lg" title="Change the spend of a day" description="Every active campaign of that day" onClose={() => setDay(null)}><SpendEntry day={day} onDay={setDay} /></Modal>}
    </Panel>
  );
}

function Leads({ id, filters, outcome, q, setFilters, patients }) {
  return (
    <OwnerTable id={patients ? "campaign-patients" : "campaign-leads"} title={patients ? "Patients from this campaign" : "Leads"} description="Received in the period; outcome up to today" path="/api/owner/marketing/campaign-leads"
      filters={{ ...filters, branch: "All" }} extra={{ campaignId: id, outcome: patients ? "patient" : outcome, q }} columns={LEAD_COLUMNS} defaultSort={{ key: "leadDate", dir: "desc" }}
      download={{ dataset: "marketing.campaignLeads" }} summary={(x) => `${formatCount(x.total)} ${patients ? "patients" : "leads"}`} emptyTitle={patients ? "No lead of this period became a patient" : "No leads match"}
      controls={<><FilterSearch value={q} onChange={(v) => setFilters({ q: v })} />{!patients && <FilterSelect label="Outcome" allLabel="All leads" value={outcome} options={OUTCOMES} onChange={(v) => setFilters({ outcome: v })} />}</>} />
  );
}

function Actions({ c, deletable, onChanged }) {
  const toast = useToast(), router = useRouter();
  const [open, setOpen] = useState(""), [busy, setBusy] = useState(false);
  const run = async (method, body, done) => {
    setBusy(true);
    try { await send(`/api/owner/marketing/campaigns/${c.id}`, method, body); done(); } catch (e) { toast.error(e.message); } finally { setBusy(false); setOpen(""); }
  };
  return (
    <div className="flex flex-wrap gap-2">
      <Button size="sm" onClick={() => setOpen("edit")}>Edit</Button>
      {c.status !== "Ended" && <Button size="sm" onClick={() => setOpen("end")}>End campaign</Button>}
      {deletable && <Button size="sm" variant="danger-ghost" onClick={() => setOpen("delete")}>Delete</Button>}
      {open === "edit" && <CampaignForm campaign={c} onClose={() => setOpen("")} onSaved={() => { setOpen(""); onChanged(); }} />}
      {open === "end" && <ConfirmDialog title="End this campaign?" message="It stops appearing on the spend entry and upload lists. Its spend and leads stay." confirmLabel="End campaign" busy={busy} onConfirm={() => run("PATCH", { status: "Ended" }, () => { toast.success(c.name, "Campaign ended"); onChanged(); })} onClose={() => setOpen("")} />}
      {open === "delete" && <ConfirmDialog title="Delete this campaign?" message="It has no spend and no leads, so it can be deleted." confirmLabel="Delete" busy={busy} onConfirm={() => run("DELETE", undefined, () => router.push("/owner/marketing/campaigns"))} onClose={() => setOpen("")} />}
    </div>
  );
}

export default function CampaignPage({ params }) {
  const { id } = use(params);
  const [filters, setFilters, { ready, params: q }] = useOwnerFilters("thisMonth");
  const { data: d, meta, error, isLoading, refreshing, refresh } = useOwnerData(ready ? `/api/owner/marketing/campaigns/${id}/detail` : null, filters);
  const openAssistant = useOpenAssistant();
  useRegisterRecord(d?.campaign && { type: "campaign", id, label: d.campaign.name });
  const back = <Link href="/owner/marketing/campaigns" className="mb-4 inline-flex items-center gap-1.5 text-[13px] text-gray-500 hover:text-gray-900"><ArrowLeft className="h-4 w-4" aria-hidden />Campaigns</Link>;
  if (error) return <Page>{back}{error.status === 404 ? <EmptyState title="Campaign not found" description="It doesn't exist or was deleted." /> : <ErrorState description={error.message} onRetry={refresh} />}</Page>;
  if (!d || isLoading) return <Page>{back}<Skeleton className="mb-4 h-24" /><Skeleton className="h-96" /></Page>;
  const c = d.campaign, tab = TABS.some((t) => t.value === q.get("tab")) ? q.get("tab") : "performance";
  const dates = [c.startDate && `from ${formatDate(c.startDate)}`, c.endDate && `to ${formatDate(c.endDate)}`].filter(Boolean).join(" ");
  const own = { outcome: q.get("outcome") || "", q: q.get("q") || "" };
  return (
    <Page>
      {back}
      <header className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2"><h1 className="text-xl font-semibold tracking-tight text-gray-900">{c.name}</h1><PlatformPill platform={c.platform} /><StatusPill status={c.status} /></div>
          <p className="mt-1 flex flex-wrap gap-x-3 text-sm text-gray-600">
            <span>{c.branch}</span>{c.dailyBudget > 0 && <span>Budget {formatMoney(c.dailyBudget)} a day</span>}{dates && <span>Runs {dates}</span>}<span>Last spend {d.lastSpend ? formatDate(d.lastSpend) : "never entered"}</span>
          </p>
        </div>
        <div className="flex flex-col items-start gap-2 sm:items-end"><Actions c={c} deletable={d.deletable} onChanged={refresh} /><Updated meta={meta} onRefresh={refresh} busy={refreshing} /></div>
      </header>
      <OwnerFilterBar filters={filters} setFilters={setFilters} branch={false} />
      <OwnerTabs label="Section" tabs={TABS} value={tab} onChange={(t) => setFilters({ tab: t === "performance" ? "" : t })} className="mb-4" />
      <div className="grid items-start gap-4 lg:grid-cols-3">
        <div className="min-w-0 lg:col-span-2">
          {tab === "performance" && <Performance d={d} compare={filters.compare} />}
          {(tab === "leads" || tab === "patients") && <Leads id={id} filters={filters} setFilters={setFilters} patients={tab === "patients"} {...own} />}
          {tab === "spend" && <SpendLog d={d} />}
          {tab === "uploads" && <UploadLeads campaign={id} />}
        </div>
        <aside className="space-y-4">
          <RecordAlerts id={id} />
          <button type="button" onClick={openAssistant} className={buttonClass("secondary", undefined, "w-full justify-center")}><Sparkles className="h-4 w-4" aria-hidden />Ask AI about this campaign</button>
          <Panel title="Settings">
            <Facts items={[
              ["Objective", c.objective], ["Daily budget", money(c.dailyBudget)], ["Start", c.startDate && formatDate(c.startDate)], ["End", c.endDate && formatDate(c.endDate)], ["Locations", c.targetLocations.join(", ")],
              ["Age", c.targetAgeMin || c.targetAgeMax ? `${c.targetAgeMin ?? "any"} to ${c.targetAgeMax ?? "any"}` : ""], ["Gender", c.targetGender !== "All" ? c.targetGender : ""], ["Id on the platform", c.platformCampaignId],
              ["Added", c.createdAt && `${formatDate(c.createdAt)}${c.createdBy ? ` by ${c.createdBy}` : ""}`], ["Notes", c.notes],
            ]} />
          </Panel>
        </aside>
      </div>
    </Page>
  );
}
