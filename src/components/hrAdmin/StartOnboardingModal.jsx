"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Mail, AlertTriangle } from "lucide-react";
import { Modal, Button, Field, Input } from "@/components/ui";
import SmartSelect from "@/components/ui/SmartSelect";
import { useToast } from "@/components/Toast";
import { ALL_BRANCHES } from "@/lib/branches";
import { EMPLOYEE_ROLE_OPTIONS } from "@/constants/employeeRoles";
import { HR_DOCUMENTS, HR_DOCUMENT_GROUPS, defaultChecklistFor } from "@/constants/hrDocuments";
import { HR_COMPANY } from "@/constants/hrCompany";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * "Create profile & request documents". Opens when a candidate becomes Selected
 * in hr-admin, or from "Start onboarding". Cancelling leaves the candidate Selected.
 */
export default function StartOnboardingModal({ candidate, onClose, onCreated }) {
  const router = useRouter();
  const toast = useToast();
  const [form, setForm] = useState({
    email: candidate.email || "",
    phone: candidate.phone || "",
    designation: candidate.position || "",
    branch: "",
    dateOfJoining: "",
    monthlySalary: candidate.finalSalary > 0 ? String(candidate.finalSalary) : "",
  });
  const [keys, setKeys] = useState(() => new Set(defaultChecklistFor(candidate)));
  const [sendEmail, setSendEmail] = useState(true);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(null); // { message, onboardingId?, mailFailed? }

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const emailError = !form.email.trim()
    ? "Email is required: the upload link is sent here"
    : !EMAIL_RE.test(form.email.trim()) ? "Enter a valid email address" : "";

  const byGroup = useMemo(
    () => HR_DOCUMENT_GROUPS.map((g) => [g, HR_DOCUMENTS.filter((d) => d.group === g)]),
    [],
  );
  const toggle = (key) => setKeys((s) => { const n = new Set(s); n.has(key) ? n.delete(key) : n.add(key); return n; });
  const toggleGroup = (docs, on) => setKeys((s) => { const n = new Set(s); docs.forEach((d) => (on ? n.add(d.key) : n.delete(d.key))); return n; });

  const goToProfile = (id) => {
    onClose();
    router.push(`/hr-admin/onboarding/${id}`);
  };

  async function submit() {
    setTouched(true);
    if (emailError || keys.size === 0) return;
    setBusy(true);
    setFailure(null);
    try {
      const res = await fetch("/api/hr-admin/onboarding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          candidateId: candidate._id,
          documents: [...keys],
          details: {
            name: candidate.name,
            email: form.email.trim(),
            phone: form.phone.trim(),
            designation: form.designation.trim(),
            branch: form.branch || undefined,
            dateOfJoining: form.dateOfJoining || null,
            monthlySalary: Number(form.monthlySalary) || 0,
          },
          sendEmail,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.status === 409) {
        setFailure({ message: json.message, onboardingId: json.onboardingId });
        return;
      }
      if (!res.ok) throw new Error(json.message || "Couldn't create the profile");

      const id = json.onboarding._id;
      onCreated?.(json.onboarding);
      if (!sendEmail) {
        toast.success("Profile created. No email was sent.");
        goToProfile(id);
      } else if (json.mail?.ok) {
        toast.success(`Profile created — email sent to ${json.mail.to}`);
        goToProfile(id);
      } else {
        // Profile exists; keep the dialog open so HR can resend or move on.
        setFailure({ message: json.mail?.error || "The email could not be sent", onboardingId: id, mailFailed: true });
      }
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    setBusy(true);
    try {
      const res = await fetch(`/api/hr-admin/onboarding/${failure.onboardingId}/resend-link`, { method: "POST" });
      const json = await res.json().catch(() => ({}));
      if (json.mail?.ok) {
        toast.success(`Email sent to ${json.mail.to}`);
        goToProfile(failure.onboardingId);
      } else {
        setFailure((f) => ({ ...f, message: json.mail?.error || json.message || "The email could not be sent" }));
      }
    } finally {
      setBusy(false);
    }
  }

  const footer = failure?.mailFailed ? (
    <>
      <Button onClick={() => goToProfile(failure.onboardingId)} disabled={busy}>Open profile</Button>
      <Button variant="primary" icon={Mail} loading={busy} onClick={resend}>Resend email</Button>
    </>
  ) : (
    <>
      <Button onClick={onClose} disabled={busy}>Cancel</Button>
      <Button variant="primary" loading={busy} onClick={submit} disabled={!!failure?.onboardingId}>
        Create profile &amp; request documents
      </Button>
    </>
  );

  return (
    <Modal
      size="lg"
      title="Create profile & request documents"
      description={`${candidate.name}${candidate.position ? ` · ${candidate.position}` : ""}`}
      onClose={onClose}
      busy={busy}
      footer={footer}
    >
      {failure && (
        <div role="alert" className="mb-4 flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden />
          <div className="min-w-0">
            {failure.mailFailed ? (
              <p><span className="font-medium">Profile created, but the email failed.</span> {failure.message}</p>
            ) : (
              <p>{failure.message}</p>
            )}
            {failure.onboardingId && !failure.mailFailed && (
              <Button size="sm" className="mt-2" onClick={() => goToProfile(failure.onboardingId)}>Open onboarding</Button>
            )}
          </div>
        </div>
      )}

      <fieldset disabled={busy || !!failure?.onboardingId} className="space-y-6">
        <section>
          <h3 className="text-sm font-semibold text-gray-900 mb-3">Send to</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Email" htmlFor="ob-email" required error={touched ? emailError : ""} className="sm:col-span-2">
              <Input id="ob-email" type="email" value={form.email} onChange={set("email")} onBlur={() => setTouched(true)} invalid={touched && !!emailError} />
            </Field>
            <Field label="Phone" htmlFor="ob-phone">
              <Input id="ob-phone" type="tel" value={form.phone} onChange={set("phone")} />
            </Field>
            <Field label="Designation" htmlFor="ob-designation" hint="Pick one or type your own">
              <Input id="ob-designation" list="ob-designations" value={form.designation} onChange={set("designation")} />
              <datalist id="ob-designations">
                {EMPLOYEE_ROLE_OPTIONS.map((r) => <option key={r} value={r} />)}
              </datalist>
            </Field>
            <Field label="Branch" htmlFor="ob-branch">
              <SmartSelect id="ob-branch" value={form.branch} onChange={set("branch")} placeholder="Select branch" className="w-full h-9 px-3 text-sm bg-white border border-gray-200 rounded-lg">
                <option value="">Not decided yet</option>
                {ALL_BRANCHES.map((b) => <option key={b} value={b}>{b}</option>)}
              </SmartSelect>
            </Field>
            <Field label="Joining date" htmlFor="ob-doj" hint="Optional">
              <Input id="ob-doj" type="date" value={form.dateOfJoining} onChange={set("dateOfJoining")} />
            </Field>
            <Field label="Monthly salary (₹)" htmlFor="ob-salary" hint="Optional, used later on the offer letter">
              <Input id="ob-salary" type="number" min="0" inputMode="numeric" value={form.monthlySalary} onChange={set("monthlySalary")} />
            </Field>
          </div>
        </section>

        <section>
          <div className="flex items-baseline justify-between gap-3 mb-3">
            <h3 className="text-sm font-semibold text-gray-900">Documents to collect</h3>
            <p className={`text-[13px] tabular-nums ${keys.size ? "text-gray-500" : "text-rose-600"}`} aria-live="polite">
              {keys.size ? `${keys.size} document${keys.size === 1 ? "" : "s"} will be requested` : "Pick at least one document"}
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {byGroup.map(([group, docs]) => {
              const on = docs.filter((d) => keys.has(d.key)).length;
              return (
                <div key={group} className="rounded-lg border border-gray-200">
                  <label className="flex items-center gap-2.5 px-3 py-2 border-b border-gray-100 bg-gray-50/70 rounded-t-lg cursor-pointer">
                    <input
                      type="checkbox"
                      className="size-4 accent-indigo-600"
                      checked={on === docs.length}
                      ref={(el) => el && (el.indeterminate = on > 0 && on < docs.length)}
                      onChange={(e) => toggleGroup(docs, e.target.checked)}
                    />
                    <span className="text-xs font-medium uppercase tracking-wide text-gray-500">{group}</span>
                  </label>
                  <ul className="p-1">
                    {docs.map((d) => (
                      <li key={d.key}>
                        <label className="flex items-start gap-2.5 px-2 py-1.5 rounded-md hover:bg-gray-50 cursor-pointer">
                          <input type="checkbox" className="size-4 mt-0.5 accent-indigo-600" checked={keys.has(d.key)} onChange={() => toggle(d.key)} />
                          <span className="min-w-0">
                            <span className="block text-sm text-gray-900">{d.label}</span>
                            {d.hint && <span className="block text-xs text-gray-500">{d.hint}</span>}
                          </span>
                        </label>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </section>

        <div className="space-y-1.5">
          <label className="flex items-center gap-2.5 text-sm text-gray-900 cursor-pointer">
            <input type="checkbox" className="size-4 accent-indigo-600" checked={sendEmail} onChange={(e) => setSendEmail(e.target.checked)} />
            Email the selection letter and upload link now
          </label>
          <p className="pl-6.5 text-xs text-gray-500">
            From {HR_COMPANY.email} · Link valid for {HR_COMPANY.uploadLinkDays} days
          </p>
        </div>
      </fieldset>
    </Modal>
  );
}
