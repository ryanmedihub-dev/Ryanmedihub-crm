"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { ArrowLeft, Pencil, FilePlus2, Link2, FileSignature } from "lucide-react";
import { Page, Panel, Button, Badge, Field, Input, Textarea, Modal, EmptyState, ErrorState, Spinner } from "@/components/ui";
import SmartSelect from "@/components/ui/SmartSelect";
import { useToast } from "@/components/Toast";
import { ALL_BRANCHES } from "@/lib/branches";
import { EMPLOYEE_ROLE_OPTIONS } from "@/constants/employeeRoles";
import OnboardingDocumentsPanel from "./OnboardingDocumentsPanel";
import OfferLetterPanel from "./OfferLetterPanel";
import RequestDocumentsModal from "./RequestDocumentsModal";
import CandidateFormModal from "./CandidateFormModal";
import { InterviewCard, MAIL_LABEL } from "./ProfileCards";
import { ONBOARDING_STATUS, progressTone, fmtDate, fmtDateTime, initials } from "./statusStyles";

const TABS = [["overview", "Overview"], ["documents", "Documents"], ["offer", "Offer letter"], ["interview", "Interview"], ["activity", "Activity"]];
const sel = "w-full h-9 px-3 text-sm text-gray-900 bg-white border border-gray-200 rounded-lg shadow-xs hover:border-gray-300";
const day = (d) => (d ? String(d).slice(0, 10) : "");

async function call(url, init) {
  const res = await fetch(url, init);
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(json.message || "Something went wrong"), { json });
  return json;
}
const patch = (id, body) => call(`/api/hr-admin/employees/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

function Facts({ rows }) {
  return (
    <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-sm">
      {rows.map(([k, v, wide]) => (
        <div key={k} className={wide ? "sm:col-span-2" : ""}>
          <dt className="text-xs text-gray-500">{k}</dt>
          <dd className="text-gray-900 break-words">{v || <span className="text-gray-400">—</span>}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Edit modal for one Overview panel: renders `fields` and PATCHes what they produce. */
function EditModal({ title, employee, initial, fields, toBody, onClose, onSaved }) {
  const toast = useToast();
  const [f, setF] = useState(initial);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    setErrors({});
    try {
      const json = await patch(employee._id, toBody(f));
      toast.success("Saved");
      onSaved(json);
    } catch (e) {
      setErrors(e.json?.errors || {});
      if (!e.json?.errors) toast.error(e.message);
      setBusy(false);
    }
  }
  return (
    <Modal title={title} onClose={onClose} busy={busy}
      footer={<><Button onClick={onClose} disabled={busy}>Cancel</Button><Button variant="primary" loading={busy} onClick={save}>Save</Button></>}>
      <form onSubmit={(e) => { e.preventDefault(); save(); }} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <fieldset disabled={busy} className="contents">{fields(f, setF, errors)}</fieldset>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

function OverviewTab({ employee, onSaved }) {
  const [editing, setEditing] = useState(null);
  const p = employee.profile || {};
  const ec = p.emergencyContact || {};
  const input = (f, setF, errors, k, label, opts = {}) => {
    const { required, type = "text", wide, ...rest } = opts;
    return (
      <Field key={k} label={label} htmlFor={`e-${k}`} required={required} error={errors[k]} className={wide ? "sm:col-span-2" : ""}>
        <Input id={`e-${k}`} type={type} value={f[k] ?? ""} invalid={!!errors[k]} onChange={(e) => setF((x) => ({ ...x, [k]: e.target.value }))} {...rest} />
      </Field>
    );
  };

  const panels = {
    job: {
      title: "Job details",
      initial: { designation: employee.role || "", branch: employee.branch || "", employeeId: employee.employeeId || "", dateOfJoining: day(employee.dateOfJoining), reportingTo: employee.reportingTo || "", isactive: employee.isactive ? "1" : "0" },
      toBody: ({ isactive, ...f }) => ({ ...f, isactive: isactive === "1" }),
      fields: (f, setF, errors) => (
        <>
          <Field label="Designation" htmlFor="e-designation" required error={errors.designation} hint="Pick one or type your own">
            <Input id="e-designation" list="e-designations" value={f.designation} invalid={!!errors.designation} onChange={(e) => setF((x) => ({ ...x, designation: e.target.value }))} />
            <datalist id="e-designations">{EMPLOYEE_ROLE_OPTIONS.map((r) => <option key={r} value={r} />)}</datalist>
          </Field>
          <Field label="Branch" htmlFor="e-branch" required error={errors.branch}>
            <SmartSelect id="e-branch" value={f.branch} onChange={(e) => setF((x) => ({ ...x, branch: e.target.value }))} className={sel}>
              {ALL_BRANCHES.map((b) => <option key={b} value={b}>{b}</option>)}
            </SmartSelect>
          </Field>
          {input(f, setF, errors, "employeeId", "Employee ID", { placeholder: "e.g. RYN-014" })}
          {input(f, setF, errors, "dateOfJoining", "Date of joining", { type: "date" })}
          {input(f, setF, errors, "reportingTo", "Reporting to")}
          <Field label="Status" htmlFor="e-active">
            <SmartSelect id="e-active" value={f.isactive} onChange={(e) => setF((x) => ({ ...x, isactive: e.target.value }))} className={sel}>
              <option value="1">Active</option>
              <option value="0">Inactive</option>
            </SmartSelect>
          </Field>
        </>
      ),
    },
    contact: {
      title: "Contact",
      initial: { name: employee.name || "", phone: employee.phone || "", email: employee.email || "" },
      toBody: (f) => f,
      fields: (f, setF, errors) => (
        <>
          {input(f, setF, errors, "name", "Full name", { required: true, wide: true })}
          {input(f, setF, errors, "phone", "Phone", { type: "tel", inputMode: "tel" })}
          {input(f, setF, errors, "email", "Email", { type: "email" })}
        </>
      ),
    },
    personal: {
      title: "Personal details",
      initial: {
        dob: day(p.dob), fatherName: p.fatherName || "", gender: p.gender || "", bloodGroup: p.bloodGroup || "",
        currentAddress: p.currentAddress || "", permanentAddress: p.permanentAddress || "",
        ecName: ec.name || "", ecRelation: ec.relation || "", ecPhone: ec.phone || "",
      },
      toBody: ({ ecName, ecRelation, ecPhone, ...f }) => ({ profile: { ...f, dob: f.dob || null, emergencyContact: { name: ecName, relation: ecRelation, phone: ecPhone } } }),
      fields: (f, setF, errors) => {
        const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
        return (
          <>
            <Field label="Date of birth" htmlFor="e-dob" error={errors.dob}><Input id="e-dob" type="date" value={f.dob} invalid={!!errors.dob} onChange={set("dob")} /></Field>
            {input(f, setF, errors, "fatherName", "Father's name")}
            <Field label="Gender" htmlFor="e-g">
              <SmartSelect id="e-g" value={f.gender} onChange={set("gender")} className={sel}>
                <option value="">—</option><option>Male</option><option>Female</option><option>Other</option>
              </SmartSelect>
            </Field>
            <Field label="Blood group" htmlFor="e-bg">
              <SmartSelect id="e-bg" value={f.bloodGroup} onChange={set("bloodGroup")} className={sel}>
                <option value="">—</option>
                {["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"].map((b) => <option key={b}>{b}</option>)}
              </SmartSelect>
            </Field>
            <Field label="Current address" htmlFor="e-ca" className="sm:col-span-2"><Textarea id="e-ca" rows={2} maxLength={300} value={f.currentAddress} onChange={set("currentAddress")} /></Field>
            <Field label="Permanent address" htmlFor="e-pa" className="sm:col-span-2"><Textarea id="e-pa" rows={2} maxLength={300} value={f.permanentAddress} onChange={set("permanentAddress")} /></Field>
            {input(f, setF, errors, "ecName", "Emergency contact name")}
            {input(f, setF, errors, "ecRelation", "Relation")}
            {input(f, setF, errors, "ecPhone", "Emergency phone", { type: "tel", inputMode: "tel" })}
          </>
        );
      },
    },
  };

  const edit = (key) => <Button size="sm" icon={Pencil} onClick={() => setEditing(key)} aria-label={`Edit ${panels[key].title.toLowerCase()}`}>Edit</Button>;
  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
      <Panel title="Job details" actions={edit("job")}>
        <Facts rows={[
          ["Designation", employee.role], ["Branch", employee.branch], ["Employee ID", employee.employeeId],
          ["Date of joining", employee.dateOfJoining && fmtDate(employee.dateOfJoining)], ["Reporting to", employee.reportingTo],
          ["Status", employee.isactive ? "Active" : "Inactive"],
        ]} />
        <p className="mt-4 text-xs text-gray-500">Salary and incentives are managed by admin in the employee record.</p>
      </Panel>
      <Panel title="Contact" actions={edit("contact")}>
        <Facts rows={[["Name", employee.name, true], ["Phone", employee.phone], ["Email", employee.email]]} />
      </Panel>
      <Panel title="Personal details" actions={edit("personal")}>
        <Facts rows={[
          ["Date of birth", p.dob && fmtDate(p.dob)], ["Father's name", p.fatherName], ["Gender", p.gender], ["Blood group", p.bloodGroup],
          ["Current address", p.currentAddress, true], ["Permanent address", p.permanentAddress, true],
        ]} />
      </Panel>
      <Panel title="Emergency contact" actions={edit("personal")}>
        <Facts rows={[["Name", ec.name], ["Relation", ec.relation], ["Phone", ec.phone]]} />
      </Panel>
      {editing && (
        <EditModal
          {...panels[editing]}
          employee={employee}
          onClose={() => setEditing(null)}
          onSaved={(json) => { setEditing(null); onSaved(json); }}
        />
      )}
    </div>
  );
}

function ActivityTab({ onboarding, letters }) {
  const items = useMemo(() => {
    const out = [];
    for (const l of onboarding?.log || []) out.push({ at: l.performedAt, title: l.action, note: l.note, by: l.performedBy?.name || "Candidate" });
    for (const m of onboarding?.mailLog || []) {
      out.push({ at: m.sentAt, title: `${MAIL_LABEL[m.type] || m.type} ${m.ok ? "sent" : "failed"}`, note: m.ok ? m.to : m.error, by: m.sentBy?.name || "System", failed: !m.ok });
    }
    for (const l of letters || []) {
      out.push({ at: l.issuedAt, title: `Offer letter v${l.version} issued${l.override ? " (override)" : ""}`, note: l.overrideReason, by: l.issuedBy?.name || "" });
    }
    return out.filter((i) => i.at).sort((a, b) => new Date(b.at) - new Date(a.at));
  }, [onboarding, letters]);

  if (!items.length) return <Panel><EmptyState title="No activity yet" /></Panel>;
  return (
    <Panel>
      <ol className="space-y-4">
        {items.map((i, n) => (
          <li key={n} className="grid grid-cols-[9rem_1fr] gap-4 text-sm">
            <span className="text-xs text-gray-500 tabular-nums pt-0.5">{fmtDateTime(i.at)}</span>
            <div className="min-w-0">
              <p className={i.failed ? "text-rose-700" : "text-gray-900"}>{i.title}</p>
              {i.note && <p className="text-xs text-gray-600 break-words">{i.note}</p>}
              {i.by && <p className="text-xs text-gray-500">{i.by}</p>}
            </div>
          </li>
        ))}
      </ol>
    </Panel>
  );
}

export default function EmployeeProfilePage({ id }) {
  const toast = useToast();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { data: session } = useSession();
  const tab = TABS.some(([k]) => k === searchParams.get("tab")) ? searchParams.get("tab") : "overview";
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [requesting, setRequesting] = useState(false);
  const [copying, setCopying] = useState(false);
  const [interview, setInterview] = useState(false);

  const load = useCallback(async () => {
    setError("");
    try {
      setData(await call(`/api/hr-admin/employees/${id}`));
    } catch (e) {
      setError(e.message);
    }
  }, [id]);
  useEffect(() => { load(); }, [load]);

  const go = (k) => router.replace(`${pathname}${k === "overview" ? "" : `?tab=${k}`}`, { scroll: false });

  async function copyLink() {
    setCopying(true);
    try {
      const json = await call(`/api/hr-admin/onboarding/${data.onboarding._id}/resend-link`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ send: false }),
      });
      try {
        await navigator.clipboard.writeText(json.mail.link);
        toast.success("New upload link copied. The previous link no longer works.");
      } catch {
        window.prompt("Copy the upload link:", json.mail.link);
      }
      load();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setCopying(false);
    }
  }

  if (error) return <Page><ErrorState description={error} onRetry={load} /></Page>;
  if (!data) return <Page><Spinner /></Page>;

  const { employee, onboarding, candidate, letters } = data;
  const ob = onboarding && ONBOARDING_STATUS[onboarding.status];
  const docsOpen = onboarding && onboarding.status !== "CANCELLED" && onboarding.progress?.done < onboarding.progress?.required;

  return (
    <Page>
      <Link href="/hr-admin/employees" className="inline-flex items-center gap-1 mb-3 text-[13px] text-gray-500 hover:text-gray-900">
        <ArrowLeft className="w-3.5 h-3.5" aria-hidden />Employees
      </Link>

      <header className="mb-5 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex items-start gap-4 min-w-0">
          <span className="size-12 shrink-0 grid place-items-center rounded-full bg-indigo-50 text-indigo-700 text-base font-semibold" aria-hidden>{initials(employee.name)}</span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-semibold tracking-tight text-gray-900">{employee.name}</h1>
              <Badge tone={employee.isactive ? "green" : "gray"}>{employee.isactive ? "Active" : "Inactive"}</Badge>
              {ob && <Badge tone={ob.tone}>{ob.label}</Badge>}
            </div>
            <p className="mt-1 text-sm text-gray-500">
              {[employee.role, employee.branch, employee.employeeId].filter(Boolean).join(" · ")}
              {employee.dateOfJoining && <> · Joined {fmtDate(employee.dateOfJoining)}</>}
            </p>
            {onboarding?.progress?.required > 0 && (
              <p className="mt-1.5 text-sm">
                <Badge tone={progressTone(onboarding.progress)}>Documents {onboarding.progress.done}/{onboarding.progress.required}</Badge>
              </p>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!onboarding && <Button icon={FilePlus2} disabled={!employee.email} title={employee.email ? undefined : "Add an email first"} onClick={() => setRequesting(true)}>Request documents</Button>}
          {docsOpen && <Button icon={Link2} loading={copying} onClick={copyLink}>Copy upload link</Button>}
          <Button variant="primary" icon={FileSignature} onClick={() => go("offer")}>Issue offer letter</Button>
        </div>
      </header>

      <div role="tablist" aria-label="Employee sections" className="mb-5 flex gap-1 overflow-x-auto border-b border-gray-200">
        {TABS.map(([k, label]) => (
          <button key={k} type="button" role="tab" id={`tab-${k}`} aria-controls="employee-tabpanel" aria-selected={tab === k} tabIndex={tab === k ? 0 : -1}
            onClick={() => go(k)}
            onKeyDown={(ev) => {
              const i = TABS.findIndex(([t]) => t === tab);
              const n = ev.key === "ArrowRight" ? i + 1 : ev.key === "ArrowLeft" ? i - 1 : null;
              if (n === null) return;
              const next = TABS[(n + TABS.length) % TABS.length][0];
              go(next);
              document.getElementById(`tab-${next}`)?.focus();
            }}
            className={`h-10 px-3 -mb-px whitespace-nowrap text-sm font-medium border-b-2 transition-colors ${tab === k ? "border-indigo-600 text-indigo-700" : "border-transparent text-gray-600 hover:text-gray-900"}`}>
            {label}
          </button>
        ))}
      </div>

      <div role="tabpanel" id="employee-tabpanel" aria-labelledby={`tab-${tab}`}>
        {tab === "overview" && <OverviewTab employee={employee} onSaved={setData} />}
        {tab === "documents" && (onboarding ? (
          <OnboardingDocumentsPanel onboarding={onboarding} isSuperAdmin={session?.user?.role === "super-admin"} onChange={() => load()} />
        ) : (
          <Panel>
            <EmptyState
              title="No documents requested"
              description={employee.email ? "Send an upload link so they can add their documents." : "Add an email address on the Overview tab first."}
              action={<Button variant="primary" icon={FilePlus2} disabled={!employee.email} onClick={() => setRequesting(true)}>Request documents</Button>}
            />
          </Panel>
        ))}
        {tab === "offer" && <OfferLetterPanel employee={employee} onChange={load} />}
        {tab === "interview" && (candidate ? (
          <div className="max-w-xl">
            <InterviewCard candidate={candidate} onOpen={() => setInterview(true)} />
          </div>
        ) : (
          <Panel><EmptyState title="No interview on record" description="This employee wasn't hired through the candidates list." /></Panel>
        ))}
        {tab === "activity" && <ActivityTab onboarding={onboarding} letters={letters} />}
      </div>

      {requesting && <RequestDocumentsModal employee={employee} onClose={() => setRequesting(false)} onDone={() => { setRequesting(false); load(); }} />}
      {interview && candidate && <CandidateFormModal readOnly candidate={candidate} onClose={() => setInterview(false)} />}
    </Page>
  );
}
