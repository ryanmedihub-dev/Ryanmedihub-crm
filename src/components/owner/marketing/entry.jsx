"use client";

import { useMemo, useState } from "react";
import { useToast } from "@/components/Toast";
import Updated from "@/components/owner/Updated";
import useOwnerData from "@/components/owner/useOwnerData";
import { Badge, Button, buttonClass, ConfirmDialog, EmptyState, ErrorState, Field, Input, Modal, Panel, Select, Skeleton, Textarea, table } from "@/components/ui";
import { ALL_BRANCHES } from "@/lib/branches";
import { formatCount, formatDate, formatMoney } from "@/lib/owner/format";
import { LEAD_HEADERS } from "@/lib/owner/marketing";

// The Marketing data entry (part 07): campaign form, daily spend, lead uploads. Moved here unchanged in part 09.
export const PLATFORM_OPTIONS = [{ value: "Meta", label: "Meta" }, { value: "Google", label: "Google" }];
export const STATUS_TONE = { Active: "green", Paused: "amber", Ended: "gray" };
export const todayIst = () => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
export const roasText = (v) => (v === null || v === undefined ? null : `₹${v.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`);

export async function send(url, method, body) {
  const res = await fetch(url, { method, credentials: "include", headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || `Request failed (${res.status})`);
  return json.data;
}


const BLANK = { name: "", platform: "Meta", branch: "", status: "Active", dailyBudget: "", objective: "", targetLocations: "", targetAgeMin: "", targetAgeMax: "", targetGender: "All", startDate: "", endDate: "", platformCampaignId: "", notes: "" };
const formOf = (c) => (c ? Object.fromEntries(Object.keys(BLANK).map((k) => {
  const v = c[k];
  if (k === "targetLocations") return [k, (v || []).join(", ")];
  if (k === "startDate" || k === "endDate") return [k, v ? new Date(new Date(v).getTime() + 5.5 * 3_600_000).toISOString().slice(0, 10) : ""];
  return [k, v ?? ""];
})) : BLANK);

export function CampaignForm({ campaign, onClose, onSaved }) {
  const toast = useToast();
  const [f, setF] = useState(() => formOf(campaign));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const save = async (e) => {
    e.preventDefault();
    setBusy(true); setErr("");
    try {
      const res = campaign ? await send(`/api/owner/marketing/campaigns/${campaign.id}`, "PATCH", f) : await send("/api/owner/marketing/campaigns", "POST", f);
      toast.success(f.name, campaign ? "Campaign saved" : "Campaign added");
      onSaved(res);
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


// day / onDay: the page chooses the day (spend history). onSaved: after a save.
export function SpendEntry({ day, onDay, onSaved }) {
  const toast = useToast();
  const [own, setOwn] = useState(todayIst);
  const date = day || own, setDate = onDay || setOwn;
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
      setEdits({}); refresh(); onSaved?.();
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
// campaign: only its uploads, and no upload form (a campaign page).
export function UploadLeads({ campaign }) {
  const toast = useToast();
  const campaigns = useOwnerData("/api/owner/marketing/campaigns", {});
  const batches = useOwnerData("/api/owner/marketing/leads/batches", {}, { campaignId: campaign });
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
      {!campaign && (<>
      <Panel title="Upload campaign leads" description={`Excel or CSV from Meta / Google lead forms. Columns: ${LEAD_HEADERS.join(", ")}. Only Phone is required; any other column is kept with the lead.`}
        // eslint-disable-next-line @next/next/no-html-link-for-pages -- a file download, not a page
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

      </>)}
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

