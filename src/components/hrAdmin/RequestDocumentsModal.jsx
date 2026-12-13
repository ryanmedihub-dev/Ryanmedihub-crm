"use client";

import { useState } from "react";
import { Modal, Button } from "@/components/ui";
import { useToast } from "@/components/Toast";
import { defaultChecklistFor } from "@/constants/hrDocuments";
import { HR_COMPANY } from "@/constants/hrCompany";
import DocumentChecklist from "./DocumentChecklist";

/** For staff who joined before onboarding existed: creates an onboarding and emails the upload link. */
export default function RequestDocumentsModal({ employee, onClose, onDone }) {
  const toast = useToast();
  const [keys, setKeys] = useState(() => new Set(defaultChecklistFor({ experienceType: "Fresher" })));
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!keys.size) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/hr-admin/employees/${employee._id}/request-documents`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ documents: [...keys] }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.message || "Couldn't request documents");
      if (json.mail?.ok) toast.success(`Upload link sent to ${json.mail.to}`);
      else toast.warning(json.mail?.error || "The email could not be sent", "Request created, email failed");
      onDone(json.onboarding);
    } catch (e) {
      toast.error(e.message);
      setBusy(false);
    }
  }

  return (
    <Modal
      size="lg"
      title="Request documents"
      description={`${employee.name} · upload link goes to ${employee.email || "(no email)"}`}
      onClose={onClose}
      busy={busy}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>Cancel</Button>
          <Button variant="primary" loading={busy} disabled={!keys.size || !employee.email} onClick={submit}>Send request</Button>
        </>
      }
    >
      <DocumentChecklist keys={keys} onChange={setKeys} />
      <p className="mt-4 text-xs text-gray-500">From {HR_COMPANY.email} · Link valid for {HR_COMPANY.uploadLinkDays} days</p>
    </Modal>
  );
}
