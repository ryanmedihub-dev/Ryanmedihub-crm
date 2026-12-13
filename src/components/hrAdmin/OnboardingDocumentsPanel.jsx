"use client";

import { useRef, useState } from "react";
import { Check, X, FileText, Upload, Plus, RotateCw, ZoomIn, ZoomOut, ExternalLink, Download, Trash2, Ban } from "lucide-react";
import { Panel, Button, Badge, Modal, Field, Textarea, ConfirmDialog } from "@/components/ui";
import { useToast } from "@/components/Toast";
import { HR_DOCUMENTS, HR_DOCUMENT_GROUPS } from "@/constants/hrDocuments";
import { prepareFileForUpload } from "@/utils/compressImage";
import { DOC_STATUS_UI, fmtDateTime } from "./onboardingStatus";

const MAX_BYTES = 4 * 1024 * 1024;

async function call(url, init) {
  const res = await fetch(url, init);
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(json.message || "Something went wrong"), { json, status: res.status });
  return json;
}

function FilePreview({ file, onClose }) {
  const [zoom, setZoom] = useState(1);
  const [rot, setRot] = useState(0);
  const isPdf = file.fileType === "pdf";
  return (
    <Modal
      size="xl"
      title={file.fileName}
      description={`Uploaded by ${file.uploadedBy === "HR" ? file.uploadedByName || "HR" : "the candidate"} · ${fmtDateTime(file.uploadedAt)}`}
      onClose={onClose}
      bodyClassName="p-0"
      footer={
        <>
          {!isPdf && (
            <div className="mr-auto flex items-center gap-1">
              <Button size="icon-sm" variant="ghost" aria-label="Zoom out" onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))}><ZoomOut className="w-4 h-4" /></Button>
              <span className="w-12 text-center text-xs tabular-nums text-gray-500">{Math.round(zoom * 100)}%</span>
              <Button size="icon-sm" variant="ghost" aria-label="Zoom in" onClick={() => setZoom((z) => Math.min(4, z + 0.25))}><ZoomIn className="w-4 h-4" /></Button>
              <Button size="icon-sm" variant="ghost" aria-label="Rotate" onClick={() => setRot((r) => (r + 90) % 360)}><RotateCw className="w-4 h-4" /></Button>
            </div>
          )}
          <a href={file.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 h-9 px-3.5 text-sm font-medium rounded-lg text-gray-700 bg-white border border-gray-200 hover:bg-gray-50">
            <ExternalLink className="w-4 h-4" aria-hidden />Open in new tab
          </a>
          <a href={file.url} download={file.fileName} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 h-9 px-3.5 text-sm font-medium rounded-lg text-white bg-indigo-600 hover:bg-indigo-700">
            <Download className="w-4 h-4" aria-hidden />Download
          </a>
        </>
      }
    >
      {isPdf ? (
        <iframe src={file.url} title={file.fileName} className="w-full h-[70dvh] border-0" />
      ) : (
        <div className="h-[70dvh] overflow-auto bg-gray-100 grid place-items-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={file.url}
            alt={file.fileName}
            className="max-w-none transition-transform duration-150"
            style={{ transform: `scale(${zoom}) rotate(${rot}deg)`, maxHeight: "68dvh" }}
          />
        </div>
      )}
    </Modal>
  );
}

function RejectDialog({ doc, onClose, onDone }) {
  const toast = useToast();
  const [reason, setReason] = useState("");
  const [notify, setNotify] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function submit() {
    const why = reason.trim();
    if (why.length < 5) return setErr("Give a reason of at least 5 characters");
    setBusy(true);
    try {
      const json = await call(doc.rejectUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: why, notify }),
      });
      if (notify && json.mail && !json.mail.ok) toast.warning(json.mail.error || "The email could not be sent", "Rejected, but the email failed");
      else toast.success(notify ? `Rejected. New link sent to ${json.mail?.to}` : "Document rejected");
      onDone(json.onboarding);
    } catch (e) {
      setErr(e.json?.errors?.reason || e.message);
      setBusy(false);
    }
  }

  return (
    <Modal
      size="sm"
      title={`Reject ${doc.label}`}
      description="The candidate sees this reason on their upload page."
      onClose={onClose}
      busy={busy}
      footer={<><Button onClick={onClose} disabled={busy}>Cancel</Button><Button variant="danger" loading={busy} onClick={submit}>Reject</Button></>}
    >
      <div className="space-y-4">
        <Field label="Reason" htmlFor="rej-reason" required error={err}>
          <Textarea id="rej-reason" rows={3} maxLength={300} value={reason} onChange={(e) => { setReason(e.target.value); setErr(""); }} placeholder="e.g. Photo is blurry, the number is not readable" />
        </Field>
        <label className="flex items-center gap-2.5 text-sm text-gray-900 cursor-pointer">
          <input type="checkbox" className="size-4 accent-indigo-600" checked={notify} onChange={(e) => setNotify(e.target.checked)} />
          Email the candidate a new link
        </label>
      </div>
    </Modal>
  );
}

function FileChip({ file, onOpen, onRemove }) {
  const isPdf = file.fileType === "pdf";
  return (
    <span className="inline-flex items-center rounded-lg border border-gray-200 bg-white overflow-hidden">
      <button type="button" onClick={onOpen} className="flex items-center gap-2 h-10 pl-1 pr-2.5 text-left hover:bg-gray-50" title={file.fileName}>
        {isPdf ? (
          <span className="size-8 grid place-items-center rounded-md bg-rose-50 text-rose-600"><FileText className="w-4 h-4" aria-hidden /></span>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={file.url} alt="" className="size-8 rounded-md object-cover bg-gray-100" loading="lazy" />
        )}
        <span className="max-w-36 truncate text-xs text-gray-700">{file.fileName}</span>
      </button>
      {onRemove && (
        <button type="button" onClick={onRemove} aria-label={`Remove ${file.fileName}`} className="h-10 px-2 text-gray-400 hover:text-rose-600 hover:bg-rose-50 border-l border-gray-100">
          <X className="w-3.5 h-3.5" aria-hidden />
        </button>
      )}
    </span>
  );
}

/**
 * Documents checklist with verify / reject / upload-for-candidate / preview.
 * Used on the onboarding profile and (Phase 07) the employee profile.
 */
export default function OnboardingDocumentsPanel({ onboarding, onChange, isSuperAdmin = false }) {
  const toast = useToast();
  const base = `/api/hr-admin/onboarding/${onboarding._id}`;
  const cancelled = onboarding.status === "CANCELLED";
  const [preview, setPreview] = useState(null);
  const [rejecting, setRejecting] = useState(null);
  const [removing, setRemoving] = useState(null); // { doc, file }
  const [busyKey, setBusyKey] = useState(null);
  const [adding, setAdding] = useState(false);
  const inputs = useRef({});

  const docs = onboarding.documents || [];
  const notRequested = HR_DOCUMENTS.filter((d) => !docs.some((x) => x.key === d.key));
  const groups = [...HR_DOCUMENT_GROUPS, "Other"].map((g) => [g, docs.filter((d) => (d.group || "Other") === g)]).filter(([, l]) => l.length);

  async function run(key, fn, ok) {
    setBusyKey(key);
    try {
      const json = await fn();
      onChange(json.onboarding);
      if (ok) toast.success(ok);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusyKey(null);
    }
  }

  const verify = (doc) => run(doc.key, () => call(`${base}/documents/${doc.key}/verify`, { method: "POST" }), `${doc.label} verified`);
  const patch = (body, ok) => run(body.addDocument || body.removeDocument, () => call(base, {
    method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  }), ok);

  async function upload(doc, fileList) {
    const files = [...fileList].slice(0, Math.max(0, (doc.maxFiles || 1) - doc.files.length));
    if (!files.length) return toast.warning(`At most ${doc.maxFiles} file(s) for ${doc.label}`);
    setBusyKey(doc.key);
    try {
      for (const f of files) {
        const { file } = await prepareFileForUpload(f);
        if (file.size > MAX_BYTES) throw new Error(`${f.name} is larger than 4 MB`);
        const form = new FormData();
        form.append("docKey", doc.key);
        form.append("file", file, file.name);
        const json = await call(`${base}/documents`, { method: "POST", body: form });
        onChange(json.onboarding);
      }
      toast.success(`Uploaded to ${doc.label}`);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusyKey(null);
    }
  }

  async function removeFile() {
    const { doc, file } = removing;
    setRemoving((r) => ({ ...r, busy: true }));
    await run(doc.key, () => call(`${base}/documents`, {
      method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ docKey: doc.key, fileId: file._id }),
    }), "File removed");
    setRemoving(null);
  }

  return (
    <Panel
      title="Documents"
      description={`${docs.filter((d) => d.required && (d.status === "UPLOADED" || d.status === "VERIFIED")).length} of ${docs.filter((d) => d.required).length} required documents in`}
      actions={!cancelled && notRequested.length > 0 && (
        <div className="relative">
          <Button size="sm" icon={Plus} onClick={() => setAdding((a) => !a)} aria-expanded={adding}>Add document</Button>
          {adding && (
            <ul className="absolute right-0 z-20 mt-1 w-64 rounded-lg border border-gray-200 bg-white p-1 shadow-lg">
              {notRequested.map((d) => (
                <li key={d.key}>
                  <button type="button" className="w-full text-left px-3 py-2 text-sm rounded-md hover:bg-gray-50" onClick={() => { setAdding(false); patch({ addDocument: d.key }, `${d.label} requested`); }}>
                    {d.label}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      flush
    >
      {docs.length === 0 ? (
        <p className="px-5 py-8 text-center text-sm text-gray-500">No documents requested.</p>
      ) : (
        groups.map(([group, list]) => (
          <div key={group}>
            <h3 className="px-5 pt-4 pb-1 text-xs font-medium uppercase tracking-wide text-gray-500">{group}</h3>
            <ul className="divide-y divide-gray-100">
              {list.map((doc) => {
                const st = DOC_STATUS_UI[doc.status] || DOC_STATUS_UI.PENDING;
                const verified = doc.status === "VERIFIED";
                const busy = busyKey === doc.key;
                const canRemove = !cancelled && (!verified || isSuperAdmin);
                return (
                  <li key={doc.key} className="px-5 py-3.5">
                    <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-gray-900">
                          {doc.label}
                          {!doc.required && <span className="ml-1.5 text-xs font-normal text-gray-500">optional</span>}
                        </p>
                        {verified && doc.verifiedBy?.name && (
                          <p className="text-xs text-gray-500">Verified by {doc.verifiedBy.name} · {fmtDateTime(doc.verifiedAt)}</p>
                        )}
                        {doc.status === "REJECTED" && doc.rejectReason && <p className="text-xs text-rose-700">Rejected: {doc.rejectReason}</p>}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Badge tone={st.tone}>{verified && <Check className="w-3 h-3" aria-hidden />}{st.label}</Badge>
                        {!cancelled && !verified && doc.files.length > 0 && (
                          <>
                            <Button size="sm" variant="ghost" className="text-emerald-700 hover:bg-emerald-50" icon={Check} loading={busy} onClick={() => verify(doc)}>Verify</Button>
                            {doc.status !== "REJECTED" && (
                              <Button size="sm" variant="danger-ghost" icon={Ban} disabled={busy} onClick={() => setRejecting({ ...doc, rejectUrl: `${base}/documents/${doc.key}/reject` })}>Reject</Button>
                            )}
                          </>
                        )}
                        {!cancelled && !verified && doc.files.length < (doc.maxFiles || 1) && (
                          <>
                            <input
                              ref={(el) => (inputs.current[doc.key] = el)}
                              type="file"
                              className="sr-only"
                              tabIndex={-1}
                              multiple={(doc.maxFiles || 1) - doc.files.length > 1}
                              accept={doc.accept === "image" ? "image/jpeg,image/png,image/webp" : "image/jpeg,image/png,image/webp,application/pdf"}
                              onChange={(e) => { upload(doc, e.target.files); e.target.value = ""; }}
                            />
                            <Button size="sm" variant="ghost" icon={Upload} disabled={busy} onClick={() => inputs.current[doc.key]?.click()} title="Upload for candidate">Upload</Button>
                          </>
                        )}
                        {!cancelled && doc.files.length === 0 && (
                          <Button size="icon-sm" variant="ghost" aria-label={`Mark ${doc.label} not required`} title="Mark not required" disabled={busy} onClick={() => patch({ removeDocument: doc.key }, `${doc.label} removed from the checklist`)}>
                            <Trash2 className="w-4 h-4" aria-hidden />
                          </Button>
                        )}
                      </div>
                    </div>
                    {doc.files.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-2">
                        {doc.files.map((f) => (
                          <FileChip key={f._id} file={f} onOpen={() => setPreview(f)} onRemove={canRemove ? () => setRemoving({ doc, file: f }) : null} />
                        ))}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ))
      )}

      {preview && <FilePreview file={preview} onClose={() => setPreview(null)} />}
      {rejecting && <RejectDialog doc={rejecting} onClose={() => setRejecting(null)} onDone={(o) => { setRejecting(null); onChange(o); }} />}
      {removing && (
        <ConfirmDialog
          title="Remove this file?"
          message={`${removing.file.fileName} will be deleted from ${removing.doc.label}.`}
          confirmLabel="Remove"
          busy={removing.busy}
          onConfirm={removeFile}
          onClose={() => setRemoving(null)}
        />
      )}
    </Panel>
  );
}
