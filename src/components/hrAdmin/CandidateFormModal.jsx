"use client";

import { useEffect, useState } from "react";
import { Modal, Button, Field, Input, Textarea } from "@/components/ui";
import SmartSelect from "@/components/ui/SmartSelect";
import { useToast } from "@/components/Toast";

export const STATUSES = ["Applied", "Interview Scheduled", "Selected", "Rejected", "On Hold"];
const RATINGS = [
  ["communication", "Communication"],
  ["technicalKnowledge", "Technical"],
  ["personality", "Personality"],
  ["motivation", "Motivation"],
  ["stability", "Stability"],
];
const sel = "w-full h-9 px-3 text-sm text-gray-900 bg-white border border-gray-200 rounded-lg shadow-xs hover:border-gray-300";

const EMPTY = {
  name: "", phone: "", email: "", address: "", position: "", source: "", reference: "",
  experienceType: "Fresher", yearsOfExperience: "", previousCompany: "", previousPosition: "",
  previousCompanyContact: "", reasonForLeaving: "", previousSalary: "", expectedSalary: "",
  interviewDate: "", communication: "", technicalKnowledge: "", personality: "", motivation: "", stability: "",
  hrComments: "", finalSalary: "", finalRemarks: "", assignedHr: "", status: "Applied",
};

function fromCandidate(c) {
  if (!c) return EMPTY;
  const out = { ...EMPTY };
  for (const k of Object.keys(EMPTY)) if (c[k] !== undefined && c[k] !== null) out[k] = String(c[k]);
  out.assignedHr = c.assignedHr?._id || c.assignedHr || "";
  out.interviewDate = c.interviewDate ? new Date(c.interviewDate).toISOString().slice(0, 10) : "";
  return out;
}

const NUMERIC = ["yearsOfExperience", "previousSalary", "expectedSalary", "finalSalary", ...RATINGS.map(([k]) => k)];

function Section({ title, children }) {
  return (
    <section className="py-5 first:pt-0 border-b border-gray-100 last:border-0">
      <h3 className="text-sm font-semibold text-gray-900 mb-3">{title}</h3>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">{children}</div>
    </section>
  );
}

/**
 * Interview form: add (no candidate) or view / edit (candidate). onSaved(candidate, prevStatus)
 * lets the page open the onboarding popup when the status became Selected.
 */
export default function CandidateFormModal({ candidate, onClose, onSaved, readOnly = false }) {
  const toast = useToast();
  const [form, setForm] = useState(() => fromCandidate(candidate));
  const [hrs, setHrs] = useState([]);
  const [busy, setBusy] = useState(false);
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    let live = true;
    fetch("/api/hr/employees").then((r) => r.json()).then((j) => live && setHrs(j.employees || [])).catch(() => {});
    return () => { live = false; };
  }, []);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const missing = { name: !form.name.trim(), position: !form.position.trim() };

  async function save() {
    setTouched(true);
    if (missing.name || missing.position) return;
    setBusy(true);
    try {
      const body = { ...form };
      for (const k of NUMERIC) body[k] = body[k] === "" ? null : Number(body[k]);
      const res = await fetch(candidate ? `/api/hr-admin/candidates/${candidate._id}` : "/api/hr-admin/candidates", {
        method: candidate ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.message || "Couldn't save the candidate");
      toast.success(candidate ? "Candidate updated" : "Candidate added");
      onSaved(json.candidate, candidate?.status);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  const num = (k, extra = {}) => <Input id={`c-${k}`} type="number" inputMode="numeric" min="0" value={form[k]} onChange={set(k)} {...extra} />;

  return (
    <Modal
      size="xl"
      title={candidate ? candidate.name : "Add candidate"}
      description={candidate ? "Interview form" : "Walk-in or phone interview"}
      onClose={onClose}
      busy={busy}
      footer={readOnly ? <Button onClick={onClose}>Close</Button> : (
        <>
          <Button onClick={onClose} disabled={busy}>Cancel</Button>
          <Button variant="primary" loading={busy} onClick={save}>{candidate ? "Save changes" : "Add candidate"}</Button>
        </>
      )}
    >
      <form onSubmit={(e) => { e.preventDefault(); if (!readOnly) save(); }}>
        <fieldset disabled={busy || readOnly}>
          <Section title="Candidate">
            <Field label="Name" htmlFor="c-name" required error={touched && missing.name ? "Name is required" : ""}>
              <Input id="c-name" value={form.name} onChange={set("name")} invalid={touched && missing.name} />
            </Field>
            <Field label="Position" htmlFor="c-position" required error={touched && missing.position ? "Position is required" : ""}>
              <Input id="c-position" value={form.position} onChange={set("position")} invalid={touched && missing.position} />
            </Field>
            <Field label="Phone" htmlFor="c-phone"><Input id="c-phone" type="tel" value={form.phone} onChange={set("phone")} /></Field>
            <Field label="Email" htmlFor="c-email"><Input id="c-email" type="email" value={form.email} onChange={set("email")} /></Field>
            <Field label="Address" htmlFor="c-address" className="sm:col-span-2"><Input id="c-address" value={form.address} onChange={set("address")} /></Field>
            <Field label="Source" htmlFor="c-source"><Input id="c-source" value={form.source} onChange={set("source")} placeholder="e.g. Walk-in, Naukri, Referral" /></Field>
            <Field label="Reference" htmlFor="c-reference"><Input id="c-reference" value={form.reference} onChange={set("reference")} /></Field>
          </Section>

          <Section title="Experience">
            <Field label="Experience" htmlFor="c-exp">
              <SmartSelect id="c-exp" value={form.experienceType} onChange={set("experienceType")} className={sel}>
                <option value="Fresher">Fresher</option>
                <option value="Experienced">Experienced</option>
              </SmartSelect>
            </Field>
            <Field label="Years of experience" htmlFor="c-yearsOfExperience">{num("yearsOfExperience", { step: "0.5" })}</Field>
            <Field label="Previous company" htmlFor="c-pc"><Input id="c-pc" value={form.previousCompany} onChange={set("previousCompany")} /></Field>
            <Field label="Previous position" htmlFor="c-pp"><Input id="c-pp" value={form.previousPosition} onChange={set("previousPosition")} /></Field>
            <Field label="Previous company contact" htmlFor="c-pcc"><Input id="c-pcc" value={form.previousCompanyContact} onChange={set("previousCompanyContact")} /></Field>
            <Field label="Reason for leaving" htmlFor="c-rfl"><Input id="c-rfl" value={form.reasonForLeaving} onChange={set("reasonForLeaving")} /></Field>
            <Field label="Previous salary (₹/month)" htmlFor="c-previousSalary">{num("previousSalary")}</Field>
            <Field label="Expected salary (₹/month)" htmlFor="c-expectedSalary">{num("expectedSalary")}</Field>
          </Section>

          <Section title="Interview">
            <Field label="Interview date" htmlFor="c-idate"><Input id="c-idate" type="date" value={form.interviewDate} onChange={set("interviewDate")} /></Field>
            <Field label="Assigned HR" htmlFor="c-hr">
              <SmartSelect id="c-hr" value={form.assignedHr} onChange={set("assignedHr")} className={sel}>
                <option value="">Not assigned</option>
                {hrs.map((h) => <option key={h._id} value={h._id}>{h.name}</option>)}
              </SmartSelect>
            </Field>
            <div className="sm:col-span-2 grid grid-cols-2 sm:grid-cols-5 gap-3">
              {RATINGS.map(([k, label]) => (
                <Field key={k} label={label} htmlFor={`c-${k}`} hint="1–10">{num(k, { min: "1", max: "10" })}</Field>
              ))}
            </div>
            <Field label="HR comments" htmlFor="c-hrc" className="sm:col-span-2"><Textarea id="c-hrc" rows={2} value={form.hrComments} onChange={set("hrComments")} /></Field>
            <Field label="Final salary (₹/month)" htmlFor="c-finalSalary">{num("finalSalary")}</Field>
            <Field label="Status" htmlFor="c-status">
              <SmartSelect id="c-status" value={form.status} onChange={set("status")} className={sel}>
                {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
              </SmartSelect>
            </Field>
            <Field label="Final remarks" htmlFor="c-fr" className="sm:col-span-2"><Textarea id="c-fr" rows={2} value={form.finalRemarks} onChange={set("finalRemarks")} /></Field>
          </Section>
        </fieldset>
      </form>
    </Modal>
  );
}
