"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { Check, X, Mail, Copy, Ban, UserPlus, ArrowRight, ArrowLeft, Pencil, CheckCircle2, XCircle } from "lucide-react";
import {
  Page, Panel, Button, Badge, Field, Input, Modal, Textarea, ErrorState, Spinner, FormSection, buttonClass,
} from "@/components/ui";
import SmartSelect from "@/components/ui/SmartSelect";
import { useToast } from "@/components/Toast";
import { ALL_BRANCHES } from "@/lib/branches";
import { EMPLOYEE_ROLE_OPTIONS } from "@/constants/employeeRoles";
import OnboardingDocumentsPanel from "./OnboardingDocumentsPanel";
import CandidateFormModal from "./CandidateFormModal";
import { ONBOARDING_STATUS, fmtDate, fmtDateTime, daysUntil, avgScore } from "./onboardingStatus";

const REQUIRED = [["email", "Email"], ["phone", "Phone"], ["employeeId", "Employee ID"], ["designation", "Designation"], ["branch", "Branch"]];
const DETAIL_KEYS = ["name", "email", "phone", "employeeId", "designation", "branch", "dateOfJoining", "reportingTo", "monthlySalary"];
const STEPS = ["Profile created", "Documents", "Employee created", "Offer letter"];
const RATINGS = [["communication", "Communication"], ["technicalKnowledge", "Technical"], ["personality", "Personality"], ["motivation", "Motivation"], ["stability", "Stability"]];
const MAIL_LABEL = { SELECTION: "Selection email", REMINDER: "Reminder", DOCS_RECEIVED_HR: "Documents received (HR)", OFFER_LETTER: "Offer letter", DOC_REJECTED: "Document rejected" };
const sel = "w-full h-9 px-3 text-sm text-gray-900 bg-white border border-gray-200 rounded-lg shadow-xs hover:border-gray-300";
const inr = (n) => (n ? `₹${Number(n).toLocaleString("en-IN")}` : "—");

async function call(url, init) {
  const res = await fetch(url, init);
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(json.message || "Something went wrong"), { json, status: res.status });
  return json;
}
const jsonInit = (method, body) => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

const toForm = (d = {}) => Object.fromEntries(DETAIL_KEYS.map((k) => [
  k,
  k === "dateOfJoining" ? (d[k] ? String(d[k]).slice(0, 10) : "") : d[k] === undefined || d[k] === null ? "" : String(d[k]),
]));

function currentStep(o) {
  if (o.status === "OFFER_ISSUED") return 4;
  if (o.status === "EMPLOYEE_CREATED") return 3;
  if (o.status === "DOCS_SUBMITTED") return 2;
  return 1;
}

function StepTracker({ onboarding }) {
  const step = currentStep(onboarding);
  return (
    <ol className="flex flex-wrap items-center gap-x-2 gap-y-2 text-[13px]">
      {STEPS.map((label, i) => {
        const done = i < step || (i === 3 && onboarding.status === "OFFER_ISSUED");
        const current = i === step && onboarding.status !== "CANCELLED";
        return (
          <li key={label} className="flex items-center gap-2">
            <span className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-full font-medium ${
              done ? "bg-indigo-600 text-white" : current ? "border border-indigo-600 text-indigo-700 bg-white" : "border border-gray-200 text-gray-500 bg-white"
            }`}>
              {done ? <Check className="w-3.5 h-3.5" aria-hidden /> : <span className="tabular-nums">{i + 1}</span>}
              {label}
            </span>
            {i < STEPS.length - 1 && <span className={`w-5 h-px ${done ? "bg-indigo-600" : "bg-gray-200"}`} aria-hidden />}
          </li>
        );
      })}
    </ol>
  );
}

function ReasonModal({ title, description, confirmLabel, onClose, onConfirm }) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const go = async () => {
    if (!reason.trim()) return setErr("A reason is required");
    setBusy(true);
    const e = await onConfirm(reason.trim());
    if (e) { setErr(e); setBusy(false); }
  };
  return (
    <Modal size="sm" title={title} description={description} onClose={onClose} busy={busy}
      footer={<><Button onClick={onClose} disabled={busy}>Keep</Button><Button variant="danger" loading={busy} onClick={go}>{confirmLabel}</Button></>}>
      <Field label="Reason" htmlFor="reason" required error={err}>
        <Textarea id="reason" rows={3} maxLength={300} value={reason} onChange={(e) => { setReason(e.target.value); setErr(""); }} />
      </Field>
    </Modal>
  );
}

function BasicDetails({ onboarding, locked, form, setForm, errors, saving, dirty, onSave }) {
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const f = (k, label, { required, type = "text", hint, ...rest } = {}) => (
    <Field label={label} htmlFor={`d-${k}`} required={required} error={errors[k]} hint={hint}>
      <Input id={`d-${k}`} type={type} value={form[k]} onChange={set(k)} invalid={!!errors[k]} disabled={locked} {...rest} />
    </Field>
  );
  return (
    <Panel flush title="Basic details" description={locked ? "The employee exists: edit these on the employee profile." : "Reviewed details become the employee record."}>
      <form onSubmit={(e) => { e.preventDefault(); onSave(); }}>
        <FormSection title="Contact" description="Email and phone are required to create the employee.">
          {f("name", "Full name", { required: true })}
          {f("email", "Email", { required: true, type: "email" })}
          {f("phone", "Phone", { required: true, type: "tel", inputMode: "tel" })}
          {f("employeeId", "Employee ID", { required: true, hint: "Required to create the employee", placeholder: "e.g. RYN-014" })}
        </FormSection>
        <FormSection title="Job" description="Salary here is only used on the offer letter and the first salary structure." last={locked}>
          <Field label="Designation" htmlFor="d-designation" required error={errors.designation} hint="Pick one or type your own">
            <Input id="d-designation" list="d-designations" value={form.designation} onChange={set("designation")} invalid={!!errors.designation} disabled={locked} />
            <datalist id="d-designations">{EMPLOYEE_ROLE_OPTIONS.map((r) => <option key={r} value={r} />)}</datalist>
          </Field>
          <Field label="Branch" htmlFor="d-branch" required error={errors.branch}>
            <SmartSelect id="d-branch" value={form.branch} onChange={set("branch")} className={sel} disabled={locked}>
              <option value="">Select branch</option>
              {ALL_BRANCHES.map((b) => <option key={b} value={b}>{b}</option>)}
            </SmartSelect>
          </Field>
          {f("dateOfJoining", "Date of joining", { type: "date" })}
          {f("reportingTo", "Reporting to")}
          {f("monthlySalary", "Monthly salary (₹)", { type: "number", min: "0", inputMode: "numeric" })}
        </FormSection>
        {!locked && (
          <div className="flex items-center justify-end gap-3 px-5 sm:px-6 py-3.5 border-t border-gray-200 bg-gray-50/70 rounded-b-xl">
            {dirty && <span className="text-xs text-amber-700">Unsaved changes</span>}
            <Button type="submit" variant="primary" loading={saving} disabled={!dirty}>Save</Button>
          </div>
        )}
      </form>
    </Panel>
  );
}

function PersonalPanel({ onboarding, onChange, disabled }) {
  const toast = useToast();
  const p = onboarding.personal || {};
  const [editing, setEditing] = useState(false);
  const [f, setF] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const start = () => {
    setF({
      dob: p.dob ? String(p.dob).slice(0, 10) : "", fatherName: p.fatherName || "", gender: p.gender || "", bloodGroup: p.bloodGroup || "",
      currentAddress: p.currentAddress || "", permanentAddress: p.permanentAddress || "",
      emergencyContact: { name: p.emergencyContact?.name || "", relation: p.emergencyContact?.relation || "", phone: p.emergencyContact?.phone || "" },
    });
    setErr("");
    setEditing(true);
  };
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const setEc = (k) => (e) => setF((x) => ({ ...x, emergencyContact: { ...x.emergencyContact, [k]: e.target.value } }));
  async function save() {
    setBusy(true);
    try {
      const json = await call(`/api/hr-admin/onboarding/${onboarding._id}`, jsonInit("PATCH", { personal: { ...f, dob: f.dob || null } }));
      onChange(json.onboarding);
      toast.success("Personal details saved");
      setEditing(false);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }
  const rows = [
    ["Date of birth", p.dob ? fmtDate(p.dob) : ""], ["Father's name", p.fatherName], ["Gender", p.gender], ["Blood group", p.bloodGroup],
    ["Current address", p.currentAddress], ["Permanent address", p.permanentAddress],
    ["Emergency contact", [p.emergencyContact?.name, p.emergencyContact?.relation, p.emergencyContact?.phone].filter(Boolean).join(" · ")],
  ];
  return (
    <Panel title="Personal details" description={p.submittedAt ? `Filled by the candidate on ${fmtDate(p.submittedAt)}` : "Not filled by the candidate yet"}
      actions={!disabled && <Button size="sm" icon={Pencil} onClick={start}>Edit</Button>}>
      <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-sm">
        {rows.map(([k, v]) => (
          <div key={k} className={k.includes("address") ? "sm:col-span-2" : ""}>
            <dt className="text-xs text-gray-500">{k}</dt>
            <dd className="text-gray-900 break-words">{v || <span className="text-gray-400">—</span>}</dd>
          </div>
        ))}
      </dl>
      {editing && (
        <Modal title="Personal details" onClose={() => setEditing(false)} busy={busy}
          footer={<><Button onClick={() => setEditing(false)} disabled={busy}>Cancel</Button><Button variant="primary" loading={busy} onClick={save}>Save</Button></>}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Date of birth" htmlFor="p-dob" error={err}><Input id="p-dob" type="date" value={f.dob} onChange={set("dob")} /></Field>
            <Field label="Father's name" htmlFor="p-fn"><Input id="p-fn" value={f.fatherName} onChange={set("fatherName")} /></Field>
            <Field label="Gender" htmlFor="p-g">
              <SmartSelect id="p-g" value={f.gender} onChange={set("gender")} className={sel}>
                <option value="">—</option><option>Male</option><option>Female</option><option>Other</option>
              </SmartSelect>
            </Field>
            <Field label="Blood group" htmlFor="p-b">
              <SmartSelect id="p-b" value={f.bloodGroup} onChange={set("bloodGroup")} className={sel}>
                <option value="">—</option>
                {["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"].map((b) => <option key={b}>{b}</option>)}
              </SmartSelect>
            </Field>
            <Field label="Current address" htmlFor="p-ca" className="sm:col-span-2"><Textarea id="p-ca" rows={2} maxLength={300} value={f.currentAddress} onChange={set("currentAddress")} /></Field>
            <Field label="Permanent address" htmlFor="p-pa" className="sm:col-span-2"><Textarea id="p-pa" rows={2} maxLength={300} value={f.permanentAddress} onChange={set("permanentAddress")} /></Field>
            <Field label="Emergency contact name" htmlFor="p-en"><Input id="p-en" value={f.emergencyContact.name} onChange={setEc("name")} /></Field>
            <Field label="Relation" htmlFor="p-er"><Input id="p-er" value={f.emergencyContact.relation} onChange={setEc("relation")} /></Field>
            <Field label="Emergency phone" htmlFor="p-ep"><Input id="p-ep" type="tel" value={f.emergencyContact.phone} onChange={setEc("phone")} /></Field>
          </div>
        </Modal>
      )}
    </Panel>
  );
}

function InterviewCard({ candidate, onOpen }) {
  if (!candidate || typeof candidate !== "object") return null;
  const score = avgScore(candidate);
  return (
    <Panel title="Interview summary" actions={<Button size="sm" variant="ghost" onClick={onOpen}>Full form</Button>}>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-sm">
        <div><dt className="text-xs text-gray-500">Position</dt><dd className="text-gray-900">{candidate.position || "—"}</dd></div>
        <div><dt className="text-xs text-gray-500">Source</dt><dd className="text-gray-900">{candidate.source === "qr" ? "Visited (QR)" : candidate.source === "direct" ? "Applied online" : candidate.source || "—"}</dd></div>
        <div><dt className="text-xs text-gray-500">Experience</dt><dd className="text-gray-900">{candidate.experienceType === "Experienced" ? `${candidate.yearsOfExperience || 0} yrs` : "Fresher"}</dd></div>
        <div><dt className="text-xs text-gray-500">Final salary</dt><dd className="text-gray-900 tabular-nums">{inr(candidate.finalSalary)}</dd></div>
      </dl>
      <div className="mt-4 space-y-1.5">
        {RATINGS.map(([k, label]) => (
          <div key={k} className="grid grid-cols-[6.5rem_1fr_2rem] items-center gap-2 text-xs">
            <span className="text-gray-600">{label}</span>
            <span className="h-1.5 rounded-full bg-gray-100 overflow-hidden"><span className="block h-full bg-indigo-500 rounded-full" style={{ width: `${(Number(candidate[k]) || 0) * 10}%` }} /></span>
            <span className="text-right tabular-nums text-gray-900">{candidate[k] || "—"}</span>
          </div>
        ))}
        {score && <p className="pt-1 text-xs text-gray-500">Average <span className="font-medium text-gray-900 tabular-nums">{score.toFixed(1)}/10</span></p>}
      </div>
      {candidate.hrComments && <p className="mt-3 text-sm text-gray-700 border-t border-gray-100 pt-3">{candidate.hrComments}</p>}
    </Panel>
  );
}

function CreateEmployeeCard({ onboarding, saved, dirty, onCreated }) {
  const toast = useToast();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dup, setDup] = useState(null);
  const [errs, setErrs] = useState(null);

  if (onboarding.employee) {
    const e = onboarding.employee;
    return (
      <Panel>
        <div className="flex items-start gap-3">
          <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" aria-hidden />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-gray-900">Employee created{e.employeeId ? ` · ${e.employeeId}` : ""}</p>
            <Link href={`/hr-admin/employees/${e._id}`} className="mt-1 inline-flex items-center gap-1 text-sm text-indigo-700 hover:underline">
              Open employee profile <ArrowRight className="w-3.5 h-3.5" aria-hidden />
            </Link>
          </div>
        </div>
      </Panel>
    );
  }

  const checks = REQUIRED.map(([k, label]) => [label, !!saved[k]]);
  const ready = checks.every(([, ok]) => ok) && !!saved.name && !dirty;
  const cancelled = onboarding.status === "CANCELLED";

  async function create(confirmDuplicate = false) {
    setBusy(true);
    setErrs(null);
    try {
      const json = await call(`/api/hr-admin/onboarding/${onboarding._id}/create-employee`, jsonInit("POST", { details: saved, confirmDuplicate }));
      toast.success(`${json.employee.name} is now an employee`);
      setConfirm(false);
      setDup(null);
      onCreated(json.onboarding);
    } catch (e) {
      if (e.json?.duplicate) setDup({ ...e.json.duplicate, message: e.json.message });
      else if (e.json?.errors) setErrs(e.json.errors);
      else toast.error(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel title="Create employee" description="Adds them to every employee list, picker and report.">
      <ul className="space-y-1.5 text-sm">
        {checks.map(([label, ok]) => (
          <li key={label} className="flex items-center gap-2">
            {ok ? <Check className="w-4 h-4 text-emerald-600" aria-hidden /> : <X className="w-4 h-4 text-rose-500" aria-hidden />}
            <span className={ok ? "text-gray-900" : "text-gray-500"}>{label}</span>
            <span className="sr-only">{ok ? "filled" : "missing"}</span>
          </li>
        ))}
      </ul>
      {dirty && <p className="mt-3 text-xs text-amber-700">Save the basic details first.</p>}
      <Button className="mt-4 w-full justify-center" variant="primary" icon={UserPlus} disabled={!ready || cancelled} onClick={() => setConfirm(true)}>
        Create employee
      </Button>
      <p className="mt-3 text-xs text-gray-500">Documents don&apos;t block employee creation. The offer letter needs all required documents.</p>

      {confirm && (
        <Modal
          size="sm"
          title="Create employee?"
          onClose={() => { setConfirm(false); setDup(null); setErrs(null); }}
          busy={busy}
          footer={dup ? (
            <>
              <Button href={`/hr-admin/employees/${dup._id}`}>Open existing</Button>
              <Button variant="primary" loading={busy} onClick={() => create(true)}>Create anyway</Button>
            </>
          ) : (
            <>
              <Button onClick={() => setConfirm(false)} disabled={busy}>Cancel</Button>
              <Button variant="primary" loading={busy} onClick={() => create(false)}>Create employee</Button>
            </>
          )}
        >
          {dup ? (
            <p className="text-sm text-gray-700">
              {dup.message}: <span className="font-medium text-gray-900">{dup.name}</span>{dup.employeeId ? ` (${dup.employeeId})` : ""}. Create a new employee anyway?
            </p>
          ) : (
            <>
              <dl className="grid grid-cols-[7rem_1fr] gap-y-1.5 text-sm">
                {[["Name", saved.name], ["Employee ID", saved.employeeId], ["Designation", saved.designation], ["Branch", saved.branch], ["Email", saved.email], ["Phone", saved.phone], ["Joining", saved.dateOfJoining ? fmtDate(saved.dateOfJoining) : "—"], ["Salary", inr(saved.monthlySalary)]].map(([k, v]) => (
                  <div key={k} className="contents"><dt className="text-gray-500">{k}</dt><dd className="text-gray-900 break-words">{v || "—"}</dd></div>
                ))}
              </dl>
              {errs && (
                <ul className="mt-3 rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-sm text-rose-800" role="alert">
                  {Object.values(errs).map((m) => <li key={m}>{m}</li>)}
                </ul>
              )}
            </>
          )}
        </Modal>
      )}
    </Panel>
  );
}

function EmailsCard({ mailLog = [] }) {
  return (
    <Panel title="Emails">
      {mailLog.length === 0 ? <p className="text-sm text-gray-500">No emails yet.</p> : (
        <ul className="space-y-2.5">
          {[...mailLog].reverse().map((m, i) => (
            <li key={i} className="flex items-start gap-2 text-sm">
              {m.ok ? <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" aria-label="Sent" /> : <XCircle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" aria-label="Failed" />}
              <div className="min-w-0">
                <p className="text-gray-900">{MAIL_LABEL[m.type] || m.type}</p>
                <p className="text-xs text-gray-500 truncate" title={m.to}>{m.to} · {fmtDateTime(m.sentAt)}</p>
                {!m.ok && m.error && <p className="text-xs text-rose-700 break-words">{m.error}</p>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function ActivityCard({ log = [] }) {
  return (
    <Panel title="Activity">
      <ol className="space-y-3">
        {[...log].reverse().map((l, i) => (
          <li key={i} className="text-sm">
            <p className="text-gray-900">{l.action}</p>
            {l.note && <p className="text-xs text-gray-600 break-words">{l.note}</p>}
            <p className="text-xs text-gray-500">{l.performedBy?.name || "System"} · {fmtDateTime(l.performedAt)}</p>
          </li>
        ))}
      </ol>
    </Panel>
  );
}

export default function OnboardingProfilePage({ id }) {
  const toast = useToast();
  const { data: session } = useSession();
  const [onboarding, setOnboarding] = useState(null);
  const [error, setError] = useState("");
  const [form, setForm] = useState(toForm());
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [link, setLink] = useState("");
  const [sending, setSending] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [interview, setInterview] = useState(false);

  const apply = useCallback((o) => {
    setOnboarding(o);
    setForm(toForm(o.details));
  }, []);

  const load = useCallback(async () => {
    setError("");
    try {
      apply((await call(`/api/hr-admin/onboarding/${id}`)).onboarding);
    } catch (e) {
      setError(e.message);
    }
  }, [id, apply]);

  useEffect(() => { load(); }, [load]);

  const saved = useMemo(() => toForm(onboarding?.details), [onboarding]);
  const dirty = DETAIL_KEYS.some((k) => form[k] !== saved[k]);

  // Documents/personal changes come back as a fresh onboarding; keep unsaved detail edits.
  const onDocsChange = useCallback((o) => setOnboarding(o), []);

  async function saveDetails() {
    setSaving(true);
    setErrors({});
    try {
      const json = await call(`/api/hr-admin/onboarding/${id}`, jsonInit("PATCH", { details: { ...form, monthlySalary: form.monthlySalary === "" ? null : Number(form.monthlySalary) } }));
      apply(json.onboarding);
      toast.success("Details saved");
    } catch (e) {
      setErrors(e.json?.errors || {});
      toast.error(e.message);
    } finally {
      setSaving(false);
    }
  }

  async function resend() {
    setSending(true);
    try {
      const json = await call(`/api/hr-admin/onboarding/${id}/resend-link`, { method: "POST" });
      setOnboarding(json.onboarding);
      setLink(json.mail?.link || "");
      if (json.mail?.ok) toast.success(`New link sent to ${json.mail.to}`);
      else toast.warning(json.mail?.error || "The email could not be sent", "New link created, email failed");
    } catch (e) {
      toast.error(e.message);
    } finally {
      setSending(false);
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link);
      toast.success("Upload link copied");
    } catch {
      window.prompt("Copy the upload link:", link);
    }
  }

  async function cancel(reason) {
    try {
      const json = await call(`/api/hr-admin/onboarding/${id}/cancel`, jsonInit("POST", { reason }));
      apply(json.onboarding);
      setCancelling(false);
      toast.success("Onboarding cancelled");
    } catch (e) {
      return e.message;
    }
  }

  if (error) return <Page><ErrorState description={error} onRetry={load} /></Page>;
  if (!onboarding) return <Page><Spinner /></Page>;

  const st = ONBOARDING_STATUS[onboarding.status] || { label: onboarding.status, tone: "gray" };
  const cancelled = onboarding.status === "CANCELLED";
  const hasEmployee = !!onboarding.employee;
  const days = daysUntil(onboarding.tokenExpiresAt);
  const candidate = typeof onboarding.candidate === "object" ? onboarding.candidate : null;

  return (
    <Page>
      <Link href="/hr-admin/onboarding" className="inline-flex items-center gap-1 mb-3 text-[13px] text-gray-500 hover:text-gray-900">
        <ArrowLeft className="w-3.5 h-3.5" aria-hidden />Onboarding
      </Link>

      <header className="mb-6 space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-semibold tracking-tight text-gray-900">{onboarding.details?.name || "Unnamed"}</h1>
              <Badge tone={st.tone}>{st.label}</Badge>
            </div>
            <p className="mt-1 text-sm text-gray-500">
              {[onboarding.details?.designation, onboarding.details?.branch].filter(Boolean).join(" · ") || "Designation and branch not set"}
              {!cancelled && onboarding.linkActive && days !== null && <> · Upload link {days <= 0 ? "expired" : `expires in ${days} day${days === 1 ? "" : "s"}`}</>}
              {!cancelled && !onboarding.linkActive && <> · <span className="text-rose-600">Upload link expired</span></>}
            </p>
            {cancelled && onboarding.cancelledReason && <p className="mt-1 text-sm text-gray-600">Cancelled: {onboarding.cancelledReason}</p>}
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!cancelled && <Button icon={Mail} loading={sending} onClick={resend}>Resend link</Button>}
            {link && <Button icon={Copy} onClick={copyLink}>Copy link</Button>}
            {!cancelled && !hasEmployee && <Button variant="danger-ghost" icon={Ban} onClick={() => setCancelling(true)}>Cancel onboarding</Button>}
            {hasEmployee && (
              <Link href={`/hr-admin/employees/${onboarding.employee._id}`} className={buttonClass("primary")}>
                Open employee <ArrowRight className="w-4 h-4" aria-hidden />
              </Link>
            )}
          </div>
        </div>
        {!cancelled && <StepTracker onboarding={onboarding} />}
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_380px] gap-6 items-start">
        <div className="space-y-6 min-w-0">
          <BasicDetails onboarding={onboarding} locked={hasEmployee || cancelled} form={form} setForm={setForm} errors={errors} saving={saving} dirty={dirty} onSave={saveDetails} />
          <OnboardingDocumentsPanel onboarding={onboarding} onChange={onDocsChange} isSuperAdmin={session?.user?.role === "super-admin"} />
          <PersonalPanel onboarding={onboarding} onChange={onDocsChange} disabled={cancelled} />
        </div>
        <aside className="space-y-6">
          {!cancelled && <CreateEmployeeCard onboarding={onboarding} saved={saved} dirty={dirty} onCreated={apply} />}
          <InterviewCard candidate={candidate} onOpen={() => setInterview(true)} />
          <EmailsCard mailLog={onboarding.mailLog} />
          <ActivityCard log={onboarding.log} />
        </aside>
      </div>

      {cancelling && (
        <ReasonModal
          title="Cancel onboarding?"
          description="The upload link stops working. Uploaded files are kept."
          confirmLabel="Cancel onboarding"
          onClose={() => setCancelling(false)}
          onConfirm={cancel}
        />
      )}
      {interview && candidate && (
        <CandidateFormModal candidate={candidate} onClose={() => setInterview(false)} onSaved={() => { setInterview(false); load(); }} />
      )}
    </Page>
  );
}
