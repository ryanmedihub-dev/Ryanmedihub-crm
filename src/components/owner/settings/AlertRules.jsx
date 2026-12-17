"use client";

import { useState } from "react";
import { DEPARTMENT_LABEL, SEVERITY, alertRequest, timeAgo } from "@/components/owner/alerts/alertUi";
import { useToast } from "@/components/Toast";
import { Button, ErrorState, Field, Input, Modal, Select, Skeleton, table } from "@/components/ui";
import useCrmData from "@/lib/useCrmData";

// "minAmount" → "Min amount"; units from the name.
const labelOf = (k) => k.replace(/([A-Z])/g, " $1").toLowerCase().replace(/^./, (c) => c.toUpperCase()).replace(" percent", " %") + (/amount/i.test(k) ? " (₹)" : "");
const summary = (settings) => Object.entries(settings).map(([k, v]) => `${labelOf(k)} ${typeof v === "number" ? v.toLocaleString("en-IN") : v}`).join(" · ");
const Pill = ({ s, faded }) => <span className={`inline-flex h-5 items-center rounded-full px-2 text-xs font-medium ${SEVERITY[s].pill} ${faded ? "opacity-50" : ""}`}>{SEVERITY[s].label}</span>;

/* Settings → Alert rules: mute, severity and limits per rule (OwnerSetting "alerts:rules"). */
export default function AlertRules() {
  const toast = useToast();
  const { data, error, isLoading, mutate } = useCrmData("/api/owner/alerts/rules");
  const [edit, setEdit] = useState(null);
  const [busy, setBusy] = useState(null);
  const d = data?.data;

  const patch = async (id, body, done) => {
    setBusy(id);
    try { await alertRequest(`/api/owner/alerts/rules/${encodeURIComponent(id)}`, body); await mutate(); toast.success(done); return true; }
    catch (e) { toast.error(e.message); return false; }
    finally { setBusy(null); }
  };

  if (error) return <ErrorState description={error.message} onRetry={() => mutate()} />;
  if (isLoading || !d) return <Skeleton className="h-64" />;
  return (
    <div>
      <p className="mb-3 text-sm text-gray-500">Alerts are checked every morning and when the panel is opened. {d.lastRunAt ? `Last check ${timeAgo(d.lastRunAt)}.` : "Not checked yet."} A change re-checks that rule.</p>
      <div className={`${table.wrap} rounded-lg border border-gray-200 bg-white`}>
        <table className={table.table}>
          <thead className={table.thead}>
            <tr><th className={table.th}>Rule</th><th className={table.th}>Department</th><th className={table.th}>Severity</th><th className={table.th}>Limits</th><th className={table.thNum}>Found last check</th><th className={table.th}>On</th></tr>
          </thead>
          <tbody className={table.tbody}>
            {d.rules.map((r) => (
              <tr key={r.id} className={`${table.tr} cursor-pointer ${r.muted ? "text-gray-400" : ""}`} onClick={() => setEdit(r)}>
                <td className="px-4 py-2.5 max-w-md">
                  <button type="button" className="text-left font-medium text-gray-900 hover:underline" onClick={(e) => { e.stopPropagation(); setEdit(r); }}>{r.title}</button>
                  <span className="block text-xs text-gray-500 whitespace-normal">{r.description}</span>
                </td>
                <td className={table.td}>{DEPARTMENT_LABEL[r.department] || r.department}</td>
                <td className={table.td}><Pill s={r.severity || r.defaultSeverity} faded={r.muted} />{r.severity && <span className="ml-1 text-xs text-gray-500">changed</span>}</td>
                <td className="px-4 py-2.5 text-xs text-gray-600 max-w-xs whitespace-normal">{summary(r.settings) || "—"}{Object.keys(r.overridden).length > 0 && <span className="text-amber-700"> · changed</span>}</td>
                <td className={table.tdNum}>{r.lastRun ? (r.lastRun.ok ? r.lastRun.findings : <span className="text-rose-700" title={r.lastRun.error}>failed</span>) : "—"}</td>
                <td className={table.td} onClick={(e) => e.stopPropagation()}>
                  <label className="inline-flex cursor-pointer items-center">
                    <input type="checkbox" className="peer sr-only" checked={!r.muted} disabled={busy === r.id} onChange={() => patch(r.id, { muted: !r.muted }, r.muted ? `${r.title} is on` : `${r.title} is muted`)} />
                    <span className="relative h-5 w-9 rounded-full bg-gray-300 transition-colors peer-checked:bg-indigo-600 peer-focus-visible:ring-2 peer-focus-visible:ring-indigo-500/40 after:absolute after:left-0.5 after:top-0.5 after:h-4 after:w-4 after:rounded-full after:bg-white after:transition-transform peer-checked:after:translate-x-4" />
                    <span className="sr-only">{r.title} on</span>
                  </label>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {edit && <RuleEditor rule={edit} busy={busy === edit.id} onClose={() => setEdit(null)} onSave={async (body, done) => (await patch(edit.id, body, done)) && setEdit(null)} />}
    </div>
  );
}

function RuleEditor({ rule, busy, onClose, onSave }) {
  const [values, setValues] = useState(Object.fromEntries(Object.entries(rule.settings).map(([k, v]) => [k, String(v)])));
  const [severity, setSeverity] = useState(rule.severity || "");
  const bad = Object.values(values).some((v) => v === "" || !(Number(v) >= 0));
  const settings = Object.fromEntries(Object.entries(values).map(([k, v]) => [k, Number(v) === rule.defaults[k] ? null : Number(v)]));
  return (
    <Modal title={rule.title} description={rule.description} onClose={onClose} busy={busy} footer={<>
      <Button className="mr-auto" disabled={busy} onClick={() => onSave({ severity: null, settings: Object.fromEntries(Object.keys(rule.defaults).map((k) => [k, null])) }, "Back to the defaults")}>Reset to default</Button>
      <Button onClick={onClose} disabled={busy}>Cancel</Button>
      <Button variant="primary" loading={busy} disabled={bad} onClick={() => onSave({ severity: severity || null, settings }, "Rule saved; checking again")}>Save</Button>
    </>}>
      <div className="grid gap-3 sm:grid-cols-2">
        {Object.keys(rule.defaults).map((k) => (
          <Field key={k} label={labelOf(k)} htmlFor={`r-${k}`} hint={`Default ${rule.defaults[k].toLocaleString("en-IN")}`} error={values[k] === "" || !(Number(values[k]) >= 0) ? "Enter a number ≥ 0" : undefined}>
            <Input id={`r-${k}`} type="number" min={0} inputMode="decimal" value={values[k]} onChange={(e) => setValues((v) => ({ ...v, [k]: e.target.value }))} />
          </Field>
        ))}
        <Field label="Severity" htmlFor="r-sev" hint={`Default ${SEVERITY[rule.defaultSeverity].label.toLowerCase()}`}>
          <Select id="r-sev" value={severity} searchable={false} onChange={(e) => setSeverity(e.target.value)}>
            <option value="">Default ({SEVERITY[rule.defaultSeverity].label})</option>
            {Object.entries(SEVERITY).map(([s, v]) => <option key={s} value={s}>{v.label}</option>)}
          </Select>
        </Field>
      </div>
      {Object.keys(rule.defaults).length === 0 && <p className="mt-3 text-sm text-gray-500">This rule has no limits to change.</p>}
    </Modal>
  );
}
