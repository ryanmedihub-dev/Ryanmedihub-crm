"use client";

import { CheckCircle2, XCircle } from "lucide-react";
import { Panel, Button } from "@/components/ui";
import { fmtDateTime, avgScore } from "./statusStyles";

// Read-only cards shared by the onboarding profile and the employee profile.
const RATINGS = [["communication", "Communication"], ["technicalKnowledge", "Technical"], ["personality", "Personality"], ["motivation", "Motivation"], ["stability", "Stability"]];
export const MAIL_LABEL = { SELECTION: "Selection email", REMINDER: "Reminder", DOCS_RECEIVED_HR: "Documents received (HR)", OFFER_LETTER: "Offer letter", DOC_REJECTED: "Document rejected" };
const inr = (n) => (n ? `₹${Number(n).toLocaleString("en-IN")}` : "—");

export function InterviewCard({ candidate, onOpen }) {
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

export function EmailsCard({ mailLog = [] }) {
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

export function ActivityCard({ log = [] }) {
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
