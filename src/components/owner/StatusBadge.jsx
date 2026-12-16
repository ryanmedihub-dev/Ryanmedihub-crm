import { STATUS_LABELS } from "@/lib/owner/definitions";
import { patientStatus } from "@/lib/patientStatus";

// A patient's status in the owner's words, in the CRM's status colours.
export default function StatusBadge({ status }) {
  return <span className={`inline-flex h-5 items-center rounded-md px-2 text-xs font-medium whitespace-nowrap ${patientStatus(status).cls}`}>{STATUS_LABELS[status] || status || "—"}</span>;
}
