"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Download, Upload } from "lucide-react";
import { useToast } from "@/components/Toast";
import { Button, ErrorState, Field, Input, Modal, Select, Skeleton, buttonClass, table } from "@/components/ui";
import { toISTDateKey } from "@/lib/dates";
import { formatCount } from "@/lib/owner/format";
import { METRIC_LABELS, MONEY_METRICS, SCOPE_LABELS, SCOPE_METRICS, TARGET_METRICS, TARGET_SCOPES } from "@/lib/owner/targetsMath";
import useCrmData from "@/lib/useCrmData";

const BOOKS = [{ value: "ALL", label: "Combined" }, { value: "RYAN", label: "Ryan" }, { value: "LADOLCE", label: "La Dolce" }];
const k = (scope, id, metric) => `${scope}|${id}|${metric}`;
const toMap = (targets) => new Map(targets.map((t) => [k(t.scope, t.scopeId, t.metric), String(t.value)]));
const thisMonth = () => toISTDateKey(new Date()).slice(0, 7);
const prevMonth = (ym) => { const [y, m] = ym.split("-").map(Number); return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`; };
const clean = (v) => (v === undefined || v === null ? "" : String(v).trim());

async function send(url, init) {
  const res = await fetch(url, { credentials: "include", ...init });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || `Request failed (${res.status})`);
  return json.data;
}

/* Settings → Targets: rows = who, columns = metrics; edits stay local until Save. */
export default function TargetsEditor() {
  const toast = useToast();
  const [ym, setYm] = useState(thisMonth);
  const [books, setBooks] = useState("ALL");
  const [year, month] = ym.split("-").map(Number);
  const url = `/api/owner/settings/targets?year=${year}&month=${month}&books=${books}`;
  const { data, error, isLoading, mutate } = useCrmData(url, { keepPreviousData: false });
  const d = data?.data;
  const saved = useMemo(() => toMap(d?.targets || []), [d]);
  const [values, setValues] = useState(new Map());
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState({ company: true, branch: true, tl: false, agent: false, counsellor: false });
  const [bulk, setBulk] = useState(null);
  const [preview, setPreview] = useState(null);
  const file = useRef(null);
  useEffect(() => setValues(new Map(saved)), [saved]);

  const changes = useMemo(() => {
    const keys = new Set([...saved.keys(), ...values.keys()]);
    return [...keys].filter((key) => clean(values.get(key)) !== clean(saved.get(key)));
  }, [saved, values]);
  const dirty = changes.length > 0;
  useEffect(() => {
    if (!dirty) return;
    const warn = (e) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  const leave = (fn) => () => (!dirty || window.confirm("Discard the unsaved target changes?")) && fn();

  const set = (key, v) => setValues((m) => new Map(m).set(key, v));
  const fill = (rows) => setValues((m) => { const n = new Map(m); for (const r of rows) n.set(k(r.scope, r.scopeId, r.metric), String(r.value)); return n; });

  const save = async () => {
    const bad = changes.find((key) => clean(values.get(key)) && !(Number(values.get(key)) >= 0));
    if (bad) return toast.error(`"${values.get(bad)}" isn't a number`);
    setBusy(true);
    try {
      const rows = changes.map((key) => { const [scope, scopeId, metric] = key.split("|"); const v = clean(values.get(key)); return { scope, scopeId, metric, value: v === "" ? null : Number(v) }; });
      const r = await send("/api/owner/settings/targets", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ year, month, books, rows }) });
      await mutate();
      toast.success(`${r.saved} saved${r.removed ? `, ${r.removed} removed` : ""}`, "Targets saved");
    } catch (e) { toast.error(e.message); }
    finally { setBusy(false); }
  };

  const copyLast = async () => {
    const [py, pm] = prevMonth(ym).split("-").map(Number);
    try {
      const prev = await send(`/api/owner/settings/targets?year=${py}&month=${pm}&books=${books}`);
      if (!prev.targets.length) return toast.error("No targets were set last month");
      fill(prev.targets);
      toast.success(`${prev.targets.length} targets copied. Check them, then Save.`);
    } catch (e) { toast.error(e.message); }
  };

  const upload = async (f) => {
    if (!f) return;
    const form = new FormData();
    form.append("file", f);
    try { setPreview(await send("/api/owner/settings/targets/import", { method: "POST", body: form })); }
    catch (e) { toast.error(e.message); }
    finally { if (file.current) file.current.value = ""; }
  };

  const text = q.trim().toLowerCase();
  const shown = (s) => (d?.items[s] || []).filter((i) => !text || i.name.toLowerCase().includes(text) || i.sub?.toLowerCase().includes(text));

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <Field label="Month" htmlFor="t-month"><Input id="t-month" type="month" value={ym} onChange={(e) => e.target.value && leave(() => setYm(e.target.value))()} className="w-40" /></Field>
        <Field label="Books" htmlFor="t-books">
          <Select id="t-books" value={books} onChange={(e) => { const v = e.target.value; leave(() => setBooks(v))(); }} searchable={false} className="w-36">
            {BOOKS.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}
          </Select>
        </Field>
        <Field label="Find" htmlFor="t-q"><Input id="t-q" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, branch or role" className="w-56" /></Field>
        <div className="ml-auto flex flex-wrap gap-2">
          <Button size="sm" onClick={copyLast} disabled={!d}>Copy from last month</Button>
          <Button size="sm" onClick={() => setBulk({ scope: "agent", branch: "", tl: "", metric: "converted", value: "" })} disabled={!d}>Set by rule</Button>
          <a href={`/api/owner/settings/targets/template?year=${year}&month=${month}&books=${books}`} className={buttonClass("secondary", "sm")}><Download className="h-4 w-4" aria-hidden />Excel</a>
          <label className={`${buttonClass("secondary", "sm")} cursor-pointer`}><Upload className="h-4 w-4" aria-hidden />Upload<input ref={file} type="file" accept=".xlsx,.xls" className="sr-only" onChange={(e) => upload(e.target.files?.[0])} /></label>
        </div>
      </div>

      {error ? <ErrorState description={error.message} onRetry={() => mutate()} /> : isLoading || !d ? <Skeleton className="h-64" /> : (
        <div className="space-y-3">
          {TARGET_SCOPES.map((s) => {
            const rows = shown(s);
            const set_ = (d.items[s] || []).filter((i) => SCOPE_METRICS[s].some((m) => clean(values.get(k(s, i.id, m))))).length;
            return (
              <section key={s} className="rounded-lg border border-gray-200 bg-white">
                <button type="button" onClick={() => setOpen((o) => ({ ...o, [s]: !o[s] }))} aria-expanded={open[s]} className="flex w-full items-center gap-2 px-4 py-2.5 text-left text-sm font-medium text-gray-900">
                  <ChevronDown className={`h-4 w-4 text-gray-500 transition-transform duration-150 ${open[s] ? "" : "-rotate-90"}`} aria-hidden />
                  {SCOPE_LABELS[s]}
                  <span className="font-normal text-gray-500">{formatCount(d.items[s].length)}{set_ ? ` · ${set_} with targets` : ""}</span>
                </button>
                {open[s] && (rows.length === 0 ? <p className="border-t border-gray-100 px-4 py-4 text-sm text-gray-500">{text ? "No match." : "Nobody here."}</p> : (
                  <div className={`${table.wrap} border-t border-gray-100 max-h-[32rem]`}>
                    <table className={table.table}>
                      <thead className={table.thead}>
                        <tr>
                          <th className={`${table.th} sticky left-0 bg-gray-50`}>{s === "company" ? "" : "Who"}</th>
                          {TARGET_METRICS.map((m) => <th key={m} className={table.thNum}>{METRIC_LABELS[m]}{MONEY_METRICS.includes(m) ? " (₹)" : ""}</th>)}
                        </tr>
                      </thead>
                      <tbody className={table.tbody}>
                        {rows.map((i) => (
                          <tr key={i.id || "company"}>
                            <td className="sticky left-0 bg-white px-4 py-1.5 text-sm">
                              <span className="block font-medium text-gray-900">{i.name}</span>
                              {i.sub && <span className="block text-xs text-gray-500">{i.sub}</span>}
                            </td>
                            {TARGET_METRICS.map((m) => {
                              const key = k(s, i.id, m);
                              if (!SCOPE_METRICS[s].includes(m)) return <td key={m} className="px-2 text-center text-gray-300" aria-hidden>—</td>;
                              const changed = clean(values.get(key)) !== clean(saved.get(key));
                              return (
                                <td key={m} className="px-2 py-1.5">
                                  <input type="number" min={0} step={MONEY_METRICS.includes(m) ? 1000 : 1} inputMode="numeric" value={values.get(key) ?? ""} onChange={(e) => set(key, e.target.value)}
                                    aria-label={`${i.name} ${METRIC_LABELS[m]} target`}
                                    className={`h-8 w-28 rounded-md border px-2 text-right text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500/30 ${changed ? "border-amber-400 bg-amber-50/50" : "border-gray-200 bg-white"}`} />
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ))}
              </section>
            );
          })}
        </div>
      )}

      {dirty && (
        <div className="sticky bottom-0 z-30 -mx-4 mt-4 border-t border-gray-200 bg-white/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-lg sm:border">
          <div className="flex items-center justify-end gap-3">
            <span className="mr-auto text-sm text-gray-700">{changes.length} unsaved {changes.length === 1 ? "change" : "changes"}</span>
            <Button size="sm" disabled={busy} onClick={() => setValues(new Map(saved))}>Discard</Button>
            <Button size="sm" variant="primary" loading={busy} onClick={save}>Save targets</Button>
          </div>
        </div>
      )}

      {bulk && d && <BulkFill bulk={bulk} setBulk={setBulk} items={d.items} onApply={(rows) => { fill(rows); setBulk(null); toast.success(`${rows.length} targets filled. Check them, then Save.`); }} />}
      {preview && (
        <Modal title="Uploaded targets" onClose={() => setPreview(null)} footer={<>
          <Button onClick={() => setPreview(null)}>Cancel</Button>
          <Button variant="primary" disabled={!preview.rows.length} onClick={() => { fill(preview.rows); setPreview(null); toast.success("Put in the grid. Check them, then Save."); }}>Put {preview.rows.length} in the grid</Button>
        </>}>
          <p className="text-sm text-gray-700">{formatCount(preview.rows.length)} targets read from the sheet. Nothing is saved until you press Save.</p>
          {preview.errorCount > 0 && (
            <div className="mt-3 rounded-md border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
              <p className="font-medium">{preview.errorCount} {preview.errorCount === 1 ? "row was" : "rows were"} skipped</p>
              <ul className="mt-1 list-disc pl-5">{preview.errors.map((e) => <li key={e}>{e}</li>)}</ul>
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}

// "Set by rule": one value for a metric for everyone in a section, optionally one branch or TL's team.
function BulkFill({ bulk, setBulk, items, onApply }) {
  const s = bulk.scope;
  const people = (items[s] || []).filter((i) => (!bulk.branch || i.branch === bulk.branch) && (!bulk.tl || i.tl === bulk.tl));
  const branches = [...new Set((items[s] || []).map((i) => i.branch).filter(Boolean))].sort();
  const metricOk = SCOPE_METRICS[s].includes(bulk.metric);
  const v = Number(bulk.value);
  const ok = metricOk && bulk.value !== "" && v >= 0 && people.length > 0;
  const up = (patch) => setBulk({ ...bulk, ...patch });
  return (
    <Modal title="Set by rule" description="Fill one target for everyone in a group. Nothing is saved until you press Save." onClose={() => setBulk(null)} footer={<>
      <Button onClick={() => setBulk(null)}>Cancel</Button>
      <Button variant="primary" disabled={!ok} onClick={() => onApply(people.map((i) => ({ scope: s, scopeId: i.id, metric: bulk.metric, value: v })))}>Fill {people.length}</Button>
    </>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Who" htmlFor="b-scope">
          <Select id="b-scope" value={s} searchable={false} onChange={(e) => up({ scope: e.target.value, branch: "", tl: "", metric: SCOPE_METRICS[e.target.value].includes(bulk.metric) ? bulk.metric : SCOPE_METRICS[e.target.value][0] })}>
            {["branch", "tl", "agent", "counsellor"].map((x) => <option key={x} value={x}>{SCOPE_LABELS[x]}</option>)}
          </Select>
        </Field>
        <Field label="Metric" htmlFor="b-metric">
          <Select id="b-metric" value={bulk.metric} searchable={false} onChange={(e) => up({ metric: e.target.value })}>
            {SCOPE_METRICS[s].map((m) => <option key={m} value={m}>{METRIC_LABELS[m]}</option>)}
          </Select>
        </Field>
        {(s === "agent" || s === "counsellor") && (
          <Field label="Branch" htmlFor="b-branch">
            <Select id="b-branch" value={bulk.branch} onChange={(e) => up({ branch: e.target.value })}>
              <option value="">Every branch</option>
              {branches.map((b) => <option key={b} value={b}>{b}</option>)}
            </Select>
          </Field>
        )}
        {s === "agent" && (
          <Field label="Team leader" htmlFor="b-tl">
            <Select id="b-tl" value={bulk.tl} onChange={(e) => up({ tl: e.target.value })}>
              <option value="">Any team</option>
              {(items.tl || []).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </Select>
          </Field>
        )}
        <Field label={`Target${MONEY_METRICS.includes(bulk.metric) ? " (₹)" : ""}`} htmlFor="b-value" hint={`For each of ${people.length}`}>
          <Input id="b-value" type="number" min={0} inputMode="numeric" value={bulk.value} onChange={(e) => up({ value: e.target.value })} />
        </Field>
      </div>
    </Modal>
  );
}
