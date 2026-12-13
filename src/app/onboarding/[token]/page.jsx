"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { Check, Upload, Camera, X, FileText, Image as ImageIcon, Loader2, AlertTriangle, Mail, CircleCheck, ChevronDown } from "lucide-react";
import { HR_COMPANY } from "@/constants/hrCompany";
import { HR_DOCUMENT_GROUPS } from "@/constants/hrDocuments";
import { prepareFileForUpload } from "@/utils/compressImage";

const MAX_BYTES = 4 * 1024 * 1024;
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" }) : "");
const ACCEPT = { image: "image/jpeg,image/png,image/webp", "image+pdf": "image/jpeg,image/png,image/webp,application/pdf" };
const STATUS = {
  PENDING: { label: "To upload", cls: "bg-gray-100 text-gray-700" },
  UPLOADED: { label: "Uploaded", cls: "bg-indigo-50 text-indigo-700" },
  VERIFIED: { label: "Verified", cls: "bg-emerald-50 text-emerald-700", icon: Check },
  REJECTED: { label: "Needs re-upload", cls: "bg-rose-50 text-rose-700" }, // same tones as hr-admin statusStyles
};
const btn = "inline-flex items-center justify-center gap-2 min-h-11 px-4 rounded-lg text-[15px] font-medium transition-colors disabled:opacity-50";
const input = "w-full min-h-11 px-3 text-base text-gray-900 bg-white border border-gray-300 rounded-lg focus:outline-none focus:ring-3 focus:ring-indigo-500/15 focus:border-indigo-500";

// One XHR so the card can show real upload progress.
function uploadWithProgress(url, form, onProgress) {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => {
      let json = {};
      try { json = JSON.parse(xhr.responseText); } catch {}
      resolve({ status: xhr.status, json });
    };
    xhr.onerror = () => resolve({ status: 0, json: {} });
    xhr.send(form);
  });
}

function errorText(status, json) {
  if (json?.message) return json.message;
  if (status === 0) return "No connection. Check your internet and try again.";
  if (status === 413) return "This file is too large. Please upload a smaller PDF, or a photo of the document instead.";
  if (status === 415) return "Only photos (JPG, PNG, WebP) and PDF files are accepted.";
  if (status === 429) return "Too many uploads at once. Please wait a few minutes and try again.";
  return "Upload failed. Please try again.";
}

function Brand() {
  return HR_COMPANY.logoPath ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={HR_COMPANY.logoPath} alt={HR_COMPANY.brandName} className="h-9 w-auto" />
  ) : (
    <div>
      <div className="text-[22px] font-semibold leading-tight text-indigo-600">{HR_COMPANY.brandName}</div>
      <div className="text-xs text-gray-500">Human Resources</div>
    </div>
  );
}

function Shell({ children }) {
  return (
    <main className="mx-auto max-w-2xl px-4 pb-16">
      <header className="py-5 mb-5 border-b-2 border-indigo-600"><Brand /></header>
      {children}
    </main>
  );
}

function Card({ children, className = "" }) {
  return <section className={`bg-white border border-gray-200 rounded-xl p-4 sm:p-5 ${className}`}>{children}</section>;
}

function DocumentCard({ doc, onUpload, onRemove, onDismiss, jobs }) {
  const pickRef = useRef(null);
  const camRef = useRef(null);
  const st = STATUS[doc.status] || STATUS.PENDING;
  const locked = doc.status === "VERIFIED";
  const remaining = doc.maxFiles - doc.files.length;
  const busy = jobs.some((j) => j.state === "uploading" || j.state === "waiting");
  const pick = (e) => {
    const files = [...e.target.files].slice(0, Math.max(0, remaining));
    e.target.value = "";
    if (files.length) onUpload(doc, files);
  };

  return (
    <li className="bg-white border border-gray-200 rounded-xl p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-base font-medium text-gray-900">{doc.label}{!doc.required && <span className="text-gray-500 font-normal"> (optional)</span>}</h3>
          {doc.hint && <p className="mt-0.5 text-sm text-gray-500">{doc.hint}</p>}
        </div>
        <span className={`shrink-0 inline-flex items-center gap-1 h-6 px-2 rounded-md text-xs font-medium ${st.cls}`}>
          {st.icon && <st.icon className="w-3.5 h-3.5" aria-hidden />}{st.label}
        </span>
      </div>

      {doc.status === "REJECTED" && doc.rejectReason && (
        <p className="mt-3 flex gap-2 rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-sm text-rose-900">
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden />
          <span><span className="font-medium">HR asked for a new copy:</span> {doc.rejectReason}</span>
        </p>
      )}

      {(doc.files.length > 0 || jobs.length > 0) && (
        <ul className="mt-3 space-y-1.5">
          {doc.files.map((f) => (
            <li key={f.fileId} className="flex items-center gap-2 min-h-11 pl-3 pr-1 rounded-lg bg-gray-50 text-sm">
              {/\.pdf$/i.test(f.fileName) ? <FileText className="w-4 h-4 text-gray-400 shrink-0" aria-hidden /> : <ImageIcon className="w-4 h-4 text-gray-400 shrink-0" aria-hidden />}
              <span className="flex-1 min-w-0 truncate text-gray-800">{f.fileName}</span>
              {!locked && (
                <button type="button" onClick={() => onRemove(doc, f)} aria-label={`Remove ${f.fileName}`} className="size-11 inline-flex items-center justify-center rounded-lg text-gray-500 hover:bg-gray-200 hover:text-gray-900">
                  <X className="w-4 h-4" aria-hidden />
                </button>
              )}
            </li>
          ))}
          {jobs.map((j) => (
            <li key={j.id} className={`min-h-11 px-3 py-2 rounded-lg text-sm ${j.state === "error" ? "bg-rose-50 text-rose-800" : "bg-indigo-50/60 text-gray-700"}`} role={j.state === "error" ? "alert" : undefined}>
              <div className="flex items-center gap-2">
                {j.state === "error" ? <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden /> : <Loader2 className="w-4 h-4 animate-spin shrink-0 text-indigo-600" aria-hidden />}
                <span className="flex-1 min-w-0 truncate">{j.name}</span>
                {j.state === "error" ? (
                  <button type="button" onClick={() => onDismiss(doc.key, j.id)} aria-label="Dismiss" className="-mr-2 size-9 inline-flex items-center justify-center rounded-lg hover:bg-rose-100">
                    <X className="w-4 h-4" aria-hidden />
                  </button>
                ) : (
                  <span className="tabular-nums text-xs">{j.state === "waiting" ? "Waiting…" : j.state === "preparing" ? "Preparing…" : `${j.progress}%`}</span>
                )}
              </div>
              {j.state === "uploading" && (
                <div className="mt-1.5 h-1 rounded-full bg-indigo-100 overflow-hidden"><div className="h-full bg-indigo-600 transition-[width]" style={{ width: `${j.progress}%` }} /></div>
              )}
              {j.state === "error" && <p className="mt-1">{j.error}</p>}
            </li>
          ))}
        </ul>
      )}

      {!locked && remaining > 0 && (
        <div className="mt-3 flex gap-2">
          <input ref={pickRef} type="file" className="sr-only" tabIndex={-1} accept={ACCEPT[doc.accept]} multiple={remaining > 1} onChange={pick} />
          <input ref={camRef} type="file" className="sr-only" tabIndex={-1} accept="image/*" capture="environment" onChange={pick} />
          <button type="button" disabled={busy} onClick={() => pickRef.current?.click()} className={`${btn} flex-1 bg-indigo-600 text-white hover:bg-indigo-700`}>
            <Upload className="w-4 h-4" aria-hidden />
            {doc.files.length ? "Add another file" : "Upload"}
          </button>
          <button type="button" disabled={busy} onClick={() => camRef.current?.click()} className={`${btn} sm:hidden bg-white border border-gray-300 text-gray-800 hover:bg-gray-50`} aria-label={`Take a photo of ${doc.label}`}>
            <Camera className="w-4 h-4" aria-hidden />
          </button>
        </div>
      )}
      {!locked && remaining <= 0 && doc.maxFiles > 1 && (
        <p className="mt-2 text-xs text-gray-500">Maximum of {doc.maxFiles} files. Remove one to add another.</p>
      )}
    </li>
  );
}

function PersonalDetails({ token, initial, onSaved }) {
  const [f, setF] = useState(() => ({
    dob: initial.dob ? String(initial.dob).slice(0, 10) : "",
    fatherName: initial.fatherName, gender: initial.gender, bloodGroup: initial.bloodGroup,
    currentAddress: initial.currentAddress, permanentAddress: initial.permanentAddress,
    ec: { ...initial.emergencyContact },
  }));
  const [same, setSame] = useState(!!initial.currentAddress && initial.currentAddress === initial.permanentAddress);
  const [state, setState] = useState({ busy: false, msg: "", ok: false });
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const setEc = (k) => (e) => setF((x) => ({ ...x, ec: { ...x.ec, [k]: e.target.value } }));

  async function save(e) {
    e.preventDefault();
    setState({ busy: true, msg: "", ok: false });
    const res = await fetch(`/api/onboarding/${token}/personal`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        dob: f.dob || null, fatherName: f.fatherName, gender: f.gender, bloodGroup: f.bloodGroup,
        currentAddress: f.currentAddress, permanentAddress: same ? f.currentAddress : f.permanentAddress,
        emergencyContact: f.ec,
      }),
    }).catch(() => null);
    const json = res ? await res.json().catch(() => ({})) : {};
    if (res?.ok) {
      onSaved(json.data);
      setState({ busy: false, msg: "Details saved", ok: true });
    } else {
      setState({ busy: false, msg: errorText(res?.status || 0, json), ok: false });
    }
  }

  const label = "block text-sm font-medium text-gray-700 mb-1.5";
  return (
    <details className="group bg-white border border-gray-200 rounded-xl" open={!initial.submittedAt}>
      <summary className="flex items-center justify-between gap-3 min-h-14 px-4 sm:px-5 cursor-pointer list-none">
        <span>
          <span className="block text-base font-semibold text-gray-900">Personal details</span>
          <span className="block text-sm text-gray-500">{initial.submittedAt ? "Saved. You can update them anytime." : "Optional, but it saves time on your first day"}</span>
        </span>
        <ChevronDown className="w-5 h-5 text-gray-400 transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <form onSubmit={save} className="px-4 sm:px-5 pb-5 pt-1 grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div><label htmlFor="p-dob" className={label}>Date of birth</label><input id="p-dob" type="date" className={input} value={f.dob} onChange={set("dob")} /></div>
        <div><label htmlFor="p-father" className={label}>Father&apos;s name</label><input id="p-father" className={input} value={f.fatherName} onChange={set("fatherName")} autoComplete="off" /></div>
        <div>
          <label htmlFor="p-gender" className={label}>Gender</label>
          <select id="p-gender" className={input} value={f.gender} onChange={set("gender")}>
            <option value="">Select</option><option>Male</option><option>Female</option><option>Other</option>
          </select>
        </div>
        <div>
          <label htmlFor="p-blood" className={label}>Blood group</label>
          <select id="p-blood" className={input} value={f.bloodGroup} onChange={set("bloodGroup")}>
            <option value="">Select</option>
            {["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"].map((b) => <option key={b}>{b}</option>)}
          </select>
        </div>
        <div className="sm:col-span-2"><label htmlFor="p-cur" className={label}>Current address</label><textarea id="p-cur" rows={2} maxLength={300} className={`${input} py-2`} value={f.currentAddress} onChange={set("currentAddress")} autoComplete="street-address" /></div>
        <label className="sm:col-span-2 flex items-center gap-3 min-h-11 text-[15px] text-gray-800">
          <input type="checkbox" className="size-5 accent-indigo-600" checked={same} onChange={(e) => setSame(e.target.checked)} />
          Permanent address is the same
        </label>
        {!same && (
          <div className="sm:col-span-2"><label htmlFor="p-perm" className={label}>Permanent address</label><textarea id="p-perm" rows={2} maxLength={300} className={`${input} py-2`} value={f.permanentAddress} onChange={set("permanentAddress")} /></div>
        )}
        <p className="sm:col-span-2 text-sm font-medium text-gray-900 -mb-1">Emergency contact</p>
        <div><label htmlFor="p-ecn" className={label}>Name</label><input id="p-ecn" className={input} value={f.ec.name} onChange={setEc("name")} /></div>
        <div><label htmlFor="p-ecr" className={label}>Relation</label><input id="p-ecr" className={input} value={f.ec.relation} onChange={setEc("relation")} placeholder="e.g. Mother" /></div>
        <div className="sm:col-span-2"><label htmlFor="p-ecp" className={label}>Phone</label><input id="p-ecp" type="tel" inputMode="tel" className={input} value={f.ec.phone} onChange={setEc("phone")} /></div>
        <div className="sm:col-span-2 flex flex-wrap items-center gap-3">
          <button type="submit" disabled={state.busy} className={`${btn} bg-indigo-600 text-white hover:bg-indigo-700 w-full sm:w-auto`}>
            {state.busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden />}Save details
          </button>
          {state.msg && <p role="status" className={`text-sm ${state.ok ? "text-emerald-700" : "text-rose-700"}`}>{state.msg}</p>}
        </div>
      </form>
    </details>
  );
}

export default function OnboardingPortal() {
  const { token } = useParams();
  const [data, setData] = useState(null);
  const [failure, setFailure] = useState(null); // { state, message }
  const [jobs, setJobs] = useState({}); // docKey → [{ id, name, state, progress, error }]
  const queue = useRef(Promise.resolve());

  useEffect(() => {
    let live = true;
    fetch(`/api/onboarding/${token}`)
      .then(async (r) => ({ ok: r.ok, json: await r.json().catch(() => ({})) }))
      .then(({ ok, json }) => live && (ok ? setData(json.data) : setFailure({ state: json.state || "invalid", message: json.message })))
      .catch(() => live && setFailure({ state: "network", message: "We couldn't load this page. Check your internet and refresh." }));
    return () => { live = false; };
  }, [token]);

  const patchJob = useCallback((key, id, patch) => {
    setJobs((all) => ({ ...all, [key]: (all[key] || []).map((j) => (j.id === id ? { ...j, ...patch } : j)) }));
  }, []);
  const dropJob = useCallback((key, id) => setJobs((all) => ({ ...all, [key]: (all[key] || []).filter((j) => j.id !== id) })), []);

  // ponytail: one upload at a time for the whole page, so two saves never race on the same record.
  const onUpload = useCallback((doc, files) => {
    for (const file of files) {
      const id = `${Date.now()}-${Math.random()}`;
      setJobs((all) => ({ ...all, [doc.key]: [...(all[doc.key] || []), { id, name: file.name, state: "waiting", progress: 0 }] }));
      queue.current = queue.current.then(async () => {
        try {
          patchJob(doc.key, id, { state: "preparing" });
          const { file: prepared } = await prepareFileForUpload(file);
          if (prepared.size > MAX_BYTES) {
            patchJob(doc.key, id, { state: "error", error: "This file is larger than 4 MB. Please upload a smaller PDF, or a photo of the document instead." });
            return;
          }
          patchJob(doc.key, id, { state: "uploading" });
          const form = new FormData();
          form.append("docKey", doc.key);
          form.append("file", prepared, prepared.name);
          const { status, json } = await uploadWithProgress(`/api/onboarding/${token}/documents`, form, (p) => patchJob(doc.key, id, { progress: p }));
          if (status >= 200 && status < 300 && json.data) {
            setData(json.data);
            dropJob(doc.key, id);
          } else {
            patchJob(doc.key, id, { state: "error", error: errorText(status, json) });
          }
        } catch {
          patchJob(doc.key, id, { state: "error", error: "Something went wrong with this file. Please try again." });
        }
      });
    }
  }, [token, patchJob, dropJob]);

  const onRemove = useCallback(async (doc, f) => {
    if (!window.confirm(`Remove ${f.fileName}?`)) return;
    const res = await fetch(`/api/onboarding/${token}/documents`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ docKey: doc.key, fileId: f.fileId }),
    }).catch(() => null);
    const json = res ? await res.json().catch(() => ({})) : {};
    if (res?.ok) setData(json.data);
    else window.alert(errorText(res?.status || 0, json));
  }, [token]);

  if (failure) {
    const title = { expired: "This link has expired", cancelled: "This link is no longer active", network: "Couldn't load the page" }[failure.state] || "This link isn't valid";
    return (
      <Shell>
        <Card className="text-center py-10">
          <h1 className="text-lg font-semibold text-gray-900">{title}</h1>
          <p className="mt-2 text-[15px] text-gray-600 max-w-md mx-auto">{failure.message || `Please contact ${HR_COMPANY.email} for help.`}</p>
          <a href={`mailto:${HR_COMPANY.email}`} className={`${btn} mt-6 bg-indigo-600 text-white hover:bg-indigo-700`}>
            <Mail className="w-4 h-4" aria-hidden />Write to {HR_COMPANY.email}
          </a>
        </Card>
      </Shell>
    );
  }

  if (!data) {
    return (
      <Shell>
        <div className="space-y-4 animate-pulse" aria-label="Loading">
          <div className="h-28 rounded-xl bg-gray-200/70" />
          <div className="h-3 rounded-full bg-gray-200/70" />
          {[0, 1, 2].map((i) => <div key={i} className="h-24 rounded-xl bg-gray-200/70" />)}
        </div>
      </Shell>
    );
  }

  const required = data.documents.filter((d) => d.required);
  const done = required.filter((d) => d.status === "UPLOADED" || d.status === "VERIFIED").length;
  const allDone = required.length > 0 && done === required.length;
  const groups = [...HR_DOCUMENT_GROUPS, "Other"]
    .map((g) => [g, data.documents.filter((d) => d.group === g)])
    .filter(([, list]) => list.length);

  return (
    <Shell>
      <div className="space-y-5">
        <Card>
          <h1 className="text-xl font-semibold text-gray-900">Welcome, {data.firstName || "there"}</h1>
          {data.position && <p className="mt-0.5 text-[15px] text-gray-600">{data.position} · {data.brandName}</p>}
          <p className="mt-3 text-base text-gray-700 leading-relaxed">
            Upload the documents below. Each file saves automatically — you can come back to this link until {fmtDate(data.expiresAt)}.
          </p>
        </Card>

        {allDone ? (
          <div role="status" className="flex gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 sm:p-5">
            <CircleCheck className="w-6 h-6 text-emerald-600 shrink-0" aria-hidden />
            <div>
              <p className="text-base font-semibold text-emerald-900">All set — HR has your documents.</p>
              <p className="mt-0.5 text-[15px] text-emerald-800">Your offer letter will be emailed to you.</p>
            </div>
          </div>
        ) : (
          <div>
            <div className="flex justify-between text-sm text-gray-600 mb-2">
              <span><span className="font-semibold text-gray-900 tabular-nums">{done} of {required.length}</span> required documents uploaded</span>
            </div>
            <div className="h-2 rounded-full bg-gray-200 overflow-hidden" role="progressbar" aria-valuemin={0} aria-valuemax={required.length} aria-valuenow={done} aria-label="Documents uploaded">
              <div className="h-full bg-indigo-600 rounded-full transition-[width] duration-300" style={{ width: `${required.length ? (done / required.length) * 100 : 0}%` }} />
            </div>
          </div>
        )}

        {groups.map(([group, docs]) => (
          <section key={group}>
            <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">{group}</h2>
            <ul className="space-y-3">
              {docs.map((d) => <DocumentCard key={d.key} doc={d} jobs={jobs[d.key] || []} onUpload={onUpload} onRemove={onRemove} onDismiss={dropJob} />)}
            </ul>
          </section>
        ))}

        <PersonalDetails token={token} initial={data.personal} onSaved={setData} />

        <p className="text-center text-sm text-gray-500">
          Need help? Write to <a href={`mailto:${HR_COMPANY.email}`} className="text-indigo-700 underline underline-offset-2">{HR_COMPANY.email}</a>
          <br /><span className="text-xs">Photos are compressed before upload. Max 4 MB per file.</span>
        </p>
      </div>
    </Shell>
  );
}

