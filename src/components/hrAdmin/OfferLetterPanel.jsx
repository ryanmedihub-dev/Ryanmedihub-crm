"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { FileSignature, Mail, ExternalLink, AlertTriangle, CheckCircle2, XCircle } from "lucide-react";
import { Panel, Button, Badge, Modal, Field, Input, Textarea, ErrorState, Skeleton } from "@/components/ui";
import SmartSelect from "@/components/ui/SmartSelect";
import { useToast } from "@/components/Toast";
import { ALL_BRANCHES } from "@/lib/branches";
import { EMPLOYEE_ROLE_OPTIONS } from "@/constants/employeeRoles";
import RequestDocumentsModal from "./RequestDocumentsModal";
import { fmtDate } from "./onboardingStatus";

const sel = "w-full h-9 px-3 text-sm text-gray-900 bg-white border border-gray-200 rounded-lg shadow-xs hover:border-gray-300";
const day = (d) => (d ? String(d).slice(0, 10) : "");
const inr = (n) => `₹${Math.round(Number(n) || 0).toLocaleString("en-IN")}`;
const LETTER_TONE = { ISSUED: "green", SUPERSEDED: "gray", REVOKED: "red" };

function IssueModal({ employeeId, defaults, eligibility, isSuperAdmin, onClose, onIssued }) {
  const toast = useToast();
  const override = eligibility.needsOverride;
  const [f, setF] = useState(() => ({
    designation: defaults.designation || "",
    branch: defaults.branch || "",
    dateOfJoining: day(defaults.dateOfJoining),
    reportingTo: defaults.reportingTo || "",
    monthlySalary: defaults.monthlySalary ? String(defaults.monthlySalary) : "",
    probationMonths: String(defaults.probationMonths ?? 3),
    noticePeriodDays: String(defaults.noticePeriodDays ?? 30),
    workingHours: defaults.workingHours || "",
    acceptBy: day(defaults.acceptBy),
    additionalTerms: defaults.additionalTerms || "",
  }));
  const [overrideReason, setOverrideReason] = useState("");
  const [sendEmail, setSendEmail] = useState(true);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [pdfUrl, setPdfUrl] = useState("");
  const [previewing, setPreviewing] = useState(true);
  const urlRef = useRef("");
  const set = (k) => (e) => { setF((x) => ({ ...x, [k]: e.target.value })); setErrors((x) => ({ ...x, [k]: undefined })); };
  const annual = (Number(f.monthlySalary) || 0) * 12;

  // Live preview, debounced 600ms after edits.
  useEffect(() => {
    const ctrl = new AbortController();
    setPreviewing(true);
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/hr-admin/employees/${employeeId}/offer-letter/preview`, {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(f), signal: ctrl.signal,
        });
        if (!res.ok) throw new Error();
        const url = URL.createObjectURL(await res.blob());
        if (urlRef.current) URL.revokeObjectURL(urlRef.current);
        urlRef.current = url;
        setPdfUrl(url);
      } catch {
        /* aborted or failed: keep the last preview */
      } finally {
        if (!ctrl.signal.aborted) setPreviewing(false);
      }
    }, 600);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [f, employeeId]);
  useEffect(() => () => urlRef.current && URL.revokeObjectURL(urlRef.current), []);

  async function issue() {
    if (override && overrideReason.trim().length < 10) {
      setErrors((x) => ({ ...x, overrideReason: "Give a reason of at least 10 characters" }));
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/hr-admin/employees/${employeeId}/offer-letter`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...f, sendEmail, overrideReason: override ? overrideReason.trim() : undefined }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrors(json.errors || {});
        throw new Error(json.message || "Couldn't issue the offer letter");
      }
      const v = json.letter.version;
      if (!sendEmail) toast.success(`Offer letter v${v} issued (not emailed)`);
      else if (json.mail?.ok) toast.success(`Offer letter v${v} emailed to ${json.mail.to}`);
      else toast.warning(json.mail?.error || "The email could not be sent", `Offer letter v${v} issued, email failed`);
      onIssued();
    } catch (e) {
      toast.error(e.message);
      setBusy(false);
    }
  }

  const field = (k, label, props = {}) => (
    <Field label={label} htmlFor={`ol-${k}`} error={errors[k]} required={props.required}>
      <Input id={`ol-${k}`} value={f[k]} onChange={set(k)} invalid={!!errors[k]} {...props} />
    </Field>
  );

  return (
    <Modal
      size="xl"
      title={override ? "Issue offer letter without documents" : "Issue offer letter"}
      description={`${defaults.name}${defaults.employeeId ? ` · ${defaults.employeeId}` : ""}`}
      onClose={onClose}
      busy={busy}
      bodyClassName="p-0"
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>Cancel</Button>
          <Button variant="primary" loading={busy} icon={FileSignature} onClick={issue}>
            {sendEmail ? "Issue & email offer letter" : "Issue offer letter"}
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div className="px-5 py-4 space-y-4 lg:max-h-[70dvh] lg:overflow-y-auto">
          {override && isSuperAdmin && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-3">
              <p className="flex items-center gap-2 text-sm font-medium text-amber-900"><AlertTriangle className="w-4 h-4" aria-hidden />Documents are not complete</p>
              <p className="mt-0.5 text-xs text-amber-800">{eligibility.reasons.join(" ")} The letter will be marked as an override.</p>
              <Field label="Reason for issuing now" htmlFor="ol-override" required error={errors.overrideReason} className="mt-3">
                <Textarea id="ol-override" rows={2} value={overrideReason} onChange={(e) => { setOverrideReason(e.target.value); setErrors((x) => ({ ...x, overrideReason: undefined })); }} invalid={!!errors.overrideReason} />
              </Field>
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Designation" htmlFor="ol-designation" required error={errors.designation}>
              <Input id="ol-designation" list="ol-designations" value={f.designation} onChange={set("designation")} invalid={!!errors.designation} />
              <datalist id="ol-designations">{EMPLOYEE_ROLE_OPTIONS.map((r) => <option key={r} value={r} />)}</datalist>
            </Field>
            <Field label="Branch" htmlFor="ol-branch" required error={errors.branch}>
              <SmartSelect id="ol-branch" value={f.branch} onChange={set("branch")} className={sel}>
                <option value="">Select branch</option>
                {ALL_BRANCHES.map((b) => <option key={b} value={b}>{b}</option>)}
              </SmartSelect>
            </Field>
            {field("dateOfJoining", "Date of joining", { type: "date", required: true })}
            {field("reportingTo", "Reporting to")}
            <Field label="Monthly salary (₹)" htmlFor="ol-monthlySalary" required error={errors.monthlySalary} hint={annual ? `Annual CTC ${inr(annual)}` : undefined}>
              <Input id="ol-monthlySalary" type="number" min="0" inputMode="numeric" value={f.monthlySalary} onChange={set("monthlySalary")} invalid={!!errors.monthlySalary} />
            </Field>
            {field("acceptBy", "Accept by", { type: "date", required: true })}
            {field("probationMonths", "Probation (months)", { type: "number", min: "0", max: "24" })}
            {field("noticePeriodDays", "Notice period (days)", { type: "number", min: "0", max: "180" })}
            <div className="sm:col-span-2">{field("workingHours", "Working hours")}</div>
            <Field label="Additional terms" htmlFor="ol-terms" className="sm:col-span-2" hint="Optional. Printed as the last numbered clause.">
              <Textarea id="ol-terms" rows={4} maxLength={3000} value={f.additionalTerms} onChange={set("additionalTerms")} />
            </Field>
          </div>
          <label className="flex items-center gap-2.5 text-sm text-gray-900 cursor-pointer">
            <input type="checkbox" className="size-4 accent-indigo-600" checked={sendEmail} onChange={(e) => setSendEmail(e.target.checked)} />
            Email it to {defaults.email}
          </label>
        </div>
        <div className="relative border-t lg:border-t-0 lg:border-l border-gray-100 bg-gray-100 min-h-[60dvh]">
          {pdfUrl && <iframe src={`${pdfUrl}#toolbar=0&view=FitH`} title="Offer letter preview" className="absolute inset-0 w-full h-full border-0" />}
          {previewing && (
            <div className="absolute inset-x-0 top-0 h-0.5 overflow-hidden" aria-hidden>
              <div className="h-full w-1/3 bg-indigo-500 animate-pulse" />
            </div>
          )}
          {!pdfUrl && <Skeleton className="absolute inset-6" />}
        </div>
      </div>
    </Modal>
  );
}

/** Offer letter status, issue button (rules mirrored from the server) and version history. */
export default function OfferLetterPanel({ employee, onChange }) {
  const toast = useToast();
  const { data: session } = useSession();
  const isSuperAdmin = session?.user?.role === "super-admin";
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [issuing, setIssuing] = useState(false);
  const [requesting, setRequesting] = useState(false);
  const [resending, setResending] = useState(null);

  const load = useCallback(async () => {
    setError("");
    try {
      const res = await fetch(`/api/hr-admin/employees/${employee._id}/offer-letter`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.message || "Couldn't load offer letters");
      setData(json);
    } catch (e) {
      setError(e.message);
    }
  }, [employee._id]);
  useEffect(() => { load(); }, [load]);

  async function resend(letter) {
    setResending(letter._id);
    try {
      const res = await fetch(`/api/hr-admin/employees/${employee._id}/offer-letter/${letter._id}/resend`, { method: "POST" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.message || "Couldn't resend");
      if (json.mail?.ok) toast.success(`Offer letter sent to ${json.mail.to}`);
      else toast.warning(json.mail?.error || "The email could not be sent", "Resend failed");
      load();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setResending(null);
    }
  }

  if (error) return <Panel title="Offer letter"><ErrorState description={error} onRetry={load} className="py-6" /></Panel>;
  if (!data) return <Panel title="Offer letter"><Skeleton className="h-16" /></Panel>;

  const { eligibility: el, letters, onboardingId } = data;
  const current = letters.find((l) => l.status === "ISSUED");
  const noEmail = !employee.email && !data.defaults.email;
  const blocked = !el.canIssue;
  const overrideMode = el.canIssue && el.needsOverride;

  return (
    <Panel
      title="Offer letter"
      actions={
        <span title={blocked ? el.reasons.join(" ") : undefined}>
          <Button
            variant={overrideMode ? "secondary" : "primary"}
            className={overrideMode ? "border-amber-400 text-amber-800 hover:bg-amber-50" : undefined}
            icon={FileSignature}
            disabled={blocked}
            onClick={() => setIssuing(true)}
          >
            {overrideMode ? "Issue without documents" : current ? "Re-issue offer letter" : "Issue offer letter"}
          </Button>
        </span>
      }
    >
      {current ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
          <span className="text-gray-900">
            Issued v{current.version} on {fmtDate(current.issuedAt)} by {current.issuedBy?.name || "HR"}
            {current.mail?.sentAt && (current.mail.ok
              ? <span className="text-emerald-700"> · emailed <CheckCircle2 className="inline w-3.5 h-3.5 -mt-0.5" aria-label="sent" /></span>
              : <span className="text-rose-700" title={current.mail.error}> · email failed</span>)}
          </span>
          {current.override && <Badge tone="amber">Override</Badge>}
          <a href={current.pdf?.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-indigo-700 hover:underline">
            View PDF <ExternalLink className="w-3.5 h-3.5" aria-hidden />
          </a>
          <Button size="sm" variant="ghost" icon={Mail} loading={resending === current._id} onClick={() => resend(current)}>Resend</Button>
        </div>
      ) : (
        <p className="text-sm text-gray-500">Not issued yet.</p>
      )}

      {blocked && (
        <div className="mt-3 rounded-lg bg-gray-50 border border-gray-200 px-3 py-2.5 text-sm text-gray-700">
          {noEmail ? "Add an email to the employee first." : el.reasons.join(" ")}
          {!noEmail && el.needsOverride && (
            <span className="ml-2 inline-flex gap-3">
              {onboardingId
                ? <Link href={`/hr-admin/onboarding/${onboardingId}`} className="text-indigo-700 hover:underline">Go to documents</Link>
                : <button type="button" className="text-indigo-700 hover:underline" onClick={() => setRequesting(true)}>Request documents</button>}
            </span>
          )}
        </div>
      )}

      {letters.length > 0 && (
        <div className="mt-4 border-t border-gray-100 pt-3">
          <h3 className="text-xs font-medium uppercase tracking-wide text-gray-500 mb-2">History</h3>
          <ul className="divide-y divide-gray-100">
            {letters.map((l) => (
              <li key={l._id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
                <span className="font-medium text-gray-900 tabular-nums">v{l.version}</span>
                <span className="text-gray-600">{fmtDate(l.issuedAt)} · {l.issuedBy?.name || "HR"}</span>
                <Badge tone={LETTER_TONE[l.status]}>{l.status.charAt(0) + l.status.slice(1).toLowerCase()}</Badge>
                {l.override && <span title={l.overrideReason}><Badge tone="amber">Override</Badge></span>}
                {l.mail?.sentAt && (l.mail.ok
                  ? <CheckCircle2 className="w-4 h-4 text-emerald-600" aria-label="Emailed" />
                  : <span title={l.mail.error}><XCircle className="w-4 h-4 text-rose-500" aria-label="Email failed" /></span>)}
                <span className="text-gray-500">{inr(l.snapshot?.monthlySalary)}/month</span>
                <a href={l.pdf?.url} target="_blank" rel="noopener noreferrer" className="ml-auto text-indigo-700 hover:underline">View</a>
              </li>
            ))}
          </ul>
        </div>
      )}

      {issuing && (
        <IssueModal
          employeeId={employee._id}
          defaults={data.defaults}
          eligibility={el}
          isSuperAdmin={isSuperAdmin}
          onClose={() => setIssuing(false)}
          onIssued={() => { setIssuing(false); load(); onChange?.(); }}
        />
      )}
      {requesting && (
        <RequestDocumentsModal
          employee={{ _id: employee._id, name: data.defaults.name, email: data.defaults.email }}
          onClose={() => setRequesting(false)}
          onDone={() => { setRequesting(false); load(); onChange?.(); }}
        />
      )}
    </Panel>
  );
}
