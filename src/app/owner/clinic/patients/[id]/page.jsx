"use client";

import Link from "next/link";
import { use, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, FileText, Sparkles, Star } from "lucide-react";
import { useOpenAssistant, useRegisterRecord } from "@/components/owner/OwnerNav";
import OwnerTabs from "@/components/owner/OwnerTabs";
import { Contact } from "@/components/owner/clinic/clinicUi";
import RecordAlerts from "@/components/owner/alerts/RecordAlerts";
import StatusBadge from "@/components/owner/StatusBadge";
import Updated from "@/components/owner/Updated";
import useOwnerData from "@/components/owner/useOwnerData";
import { EmptyState, ErrorState, Modal, Page, Panel, Skeleton, buttonClass, table } from "@/components/ui";
import { formatCount, formatDate, formatDateTime, formatMoney } from "@/lib/owner/format";
import { fileNameFromUrl, normalizeFileUrl } from "@/utils/fileUrl";

const has = (v) => v !== null && v !== undefined && v !== "" && !(Array.isArray(v) && !v.length);
const Person = ({ p }) => (p ? <Link href={`/owner/people/staff/${p.id}`} className="text-indigo-700 hover:underline">{p.name}</Link> : "—");

// Label / value pairs; empty values are left out.
function Facts({ items, cols = 2 }) {
  const shown = items.filter(([, v]) => has(v));
  if (!shown.length) return <p className="text-sm text-gray-500">Nothing recorded.</p>;
  return (
    <dl className={`grid grid-cols-1 gap-x-6 gap-y-3 text-sm ${cols === 2 ? "sm:grid-cols-2" : ""}`}>
      {shown.map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className="text-xs text-gray-500">{label}</dt>
          <dd className="mt-0.5 break-words text-gray-900">{Array.isArray(value) ? value.join(", ") : value}</dd>
        </div>
      ))}
    </dl>
  );
}

const DOT = { added: "bg-gray-400", visit: "bg-sky-500", counselling: "bg-violet-500", payment: "bg-emerald-500", surgery: "bg-indigo-600", followup: "bg-amber-500" };
function Timeline({ items }) {
  if (!items.length) return <p className="text-sm text-gray-500">Nothing recorded.</p>;
  return (
    <ol className="relative ml-1.5 border-l border-gray-200">
      {items.map((t, i) => (
        <li key={i} className="relative pb-4 pl-5 last:pb-0">
          <span className={`absolute -left-[5px] top-1.5 h-2.5 w-2.5 rounded-full ring-4 ring-white ${DOT[t.kind] || "bg-gray-400"}`} aria-hidden />
          <p className="text-xs text-gray-500 tabular-nums">{formatDate(t.date)}</p>
          <p className="text-sm font-medium text-gray-900">{t.title}</p>
          {t.detail && <p className="text-[13px] text-gray-600">{t.detail}</p>}
        </li>
      ))}
    </ol>
  );
}

function Money({ m }) {
  return (
    <Panel flush title="Money" description="Package figures as recorded on the patient; payments in the active books">
      <div className="grid grid-cols-2 gap-px border-b border-gray-100 bg-gray-100 sm:grid-cols-4">
        {[["Package", m.package], ["Discount", m.discount], ["Received", m.received], ["Pending", m.pending]].map(([l, v]) => (
          <div key={l} className="bg-white px-5 py-3">
            <p className="text-xs text-gray-500">{l}</p>
            <p className={`mt-0.5 text-base font-semibold tabular-nums ${l === "Pending" && v > 0 ? "text-rose-700" : "text-gray-900"}`}>{formatMoney(v)}</p>
          </div>
        ))}
      </div>
      {m.hiddenPayments > 0 && <p className="border-b border-gray-100 bg-amber-50 px-5 py-2 text-[13px] text-amber-800">{formatCount(m.hiddenPayments)} more payment{m.hiddenPayments > 1 ? "s are" : " is"} in the other books. Switch the books in the header to see {m.hiddenPayments > 1 ? "them" : "it"}.</p>}
      {m.payments.length ? (
        <div className={table.wrap}>
          <table className={table.table}>
            <thead className={table.thead}><tr>{["Date", "Category", "Procedure", "Amount", "Discount", "Method", "Account", "Entered by"].map((h) => <th key={h} scope="col" className={["Amount", "Discount"].includes(h) ? table.thNum : table.th}>{h}</th>)}</tr></thead>
            <tbody className={table.tbody}>
              {m.payments.map((p) => (
                <tr key={p.id} className={table.tr}>
                  <td className={table.td}>{formatDate(p.date)}</td><td className={table.td}>{p.category}</td><td className={table.td}>{p.procedure}</td>
                  <td className={table.tdNum}>{formatMoney(p.amount)}</td><td className={table.tdNum}>{p.discount ? formatMoney(p.discount) : "—"}</td>
                  <td className={table.td}>{p.method}</td><td className={table.td}>{p.account}</td><td className={table.td}>{p.enteredBy}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="px-5 py-4 text-sm text-gray-500">No payments in these books.</p>}
      {m.receivables.length > 0 && (
        <div className="border-t border-gray-100 px-5 py-4">
          <h3 className="mb-2 text-[13px] font-semibold text-gray-900">Open receivables</h3>
          <ul className="space-y-1.5 text-sm">
            {m.receivables.map((r) => (
              <li key={r.id} className="flex flex-wrap justify-between gap-2">
                <span className="text-gray-700">{r.remarks || r.purpose.replace(/_/g, " ").toLowerCase()} · raised {formatDate(r.createdAt)}{r.dueDate ? ` · due ${formatDate(r.dueDate)}` : ""}</span>
                <span className="tabular-nums font-medium text-gray-900">{formatMoney(r.pending)} <span className="text-xs font-normal text-gray-500">of {formatMoney(r.total)}</span></span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {m.incentives.length > 0 && (
        <div className="border-t border-gray-100 px-5 py-4">
          <h3 className="mb-2 text-[13px] font-semibold text-gray-900">Incentives on this patient</h3>
          <ul className="space-y-1.5 text-sm">
            {m.incentives.map((x, i) => (
              <li key={i} className="flex flex-wrap justify-between gap-2">
                <span className="text-gray-700"><Person p={x.employee} /> · {x.purpose}{x.role ? ` (${x.role})` : ""} · {formatDate(x.date)}</span>
                <span className="tabular-nums font-medium text-gray-900">{formatMoney(x.amount)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Panel>
  );
}

function Documents({ docs }) {
  const [open, setOpen] = useState(null);
  const forms = [["Consent form", docs.consentForm], ["Surgery form", docs.surgeryForm], ["Consult form", docs.consultForm]].flatMap(([l, list]) => list.map((u, i) => [list.length > 1 ? `${l} ${i + 1}` : l, u]));
  if (!docs.images.length && !forms.length) return <p className="text-sm text-gray-500">No documents.</p>;
  return (
    <>
      {docs.images.length > 0 && (
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {docs.images.map((u, i) => (
            <li key={u}>
              <button type="button" onClick={() => setOpen(i)} className="block aspect-square w-full overflow-hidden rounded-lg border border-gray-200 bg-gray-100" aria-label={`Photo ${i + 1}`}>
                <img src={normalizeFileUrl(u)} alt="" loading="lazy" className="h-full w-full object-cover" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {forms.length > 0 && (
        <ul className="mt-3 space-y-1">
          {forms.map(([label, u]) => (
            <li key={u}><a href={normalizeFileUrl(u)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 text-sm text-indigo-700 hover:underline"><FileText className="h-4 w-4" aria-hidden />{label}<span className="text-xs text-gray-400">{fileNameFromUrl(u)}</span></a></li>
          ))}
        </ul>
      )}
      {open !== null && (
        <Modal size="xl" title={`Photo ${open + 1} of ${docs.images.length}`} onClose={() => setOpen(null)}
          footer={<><button type="button" disabled={open === 0} onClick={() => setOpen(open - 1)} className="text-sm text-indigo-700 disabled:opacity-40">Previous</button><button type="button" disabled={open === docs.images.length - 1} onClick={() => setOpen(open + 1)} className="text-sm text-indigo-700 disabled:opacity-40">Next</button></>}>
          <img src={normalizeFileUrl(docs.images[open])} alt={`Photo ${open + 1}`} className="mx-auto max-h-[70vh] object-contain" />
        </Modal>
      )}
    </>
  );
}

const money = (v) => (v ? formatMoney(v) : "");
const TABS = [["journey", "Journey"], ["money", "Money"], ["counselling", "Counselling"], ["surgery", "Surgery & aftercare"], ["medical", "Medical"], ["documents", "Documents"], ["review", "AI photo review"], ["history", "History"]].map(([value, label]) => ({ value, label }));

function Content({ tab, d }) {
  const { patient: p, counselling: c, surgery: s, aftercare: a, medical: m, review } = d;
  if (tab === "money") return <Money m={d.money} />;
  if (tab === "counselling") return (
    <Panel title="Counselling">
      <Facts items={[
        ["Technique suggested", c.technique], ["Grafts suggested", c.grafts && formatCount(c.grafts)], ["Package quoted", money(p.packageQuoted)], ["Final package", money(c.finalPackage)], ["Ready for surgery", c.readyForSurgery ? "Yes" : ""],
        ["Hair loss type", c.hairLossType], ["Area of concern", c.area], ["Reason", c.reason], ["Duration", c.duration], ["Medicines", c.medicines], ["Additional benefits", c.benefits], ["Notes", c.notes],
      ]} />
    </Panel>
  );
  if (tab === "surgery") return (
    <div className="space-y-4">
      <Panel title="Surgery">
        <Facts items={[
          ["Date", s.date && formatDate(s.date)], ["Location", s.location], ["OT", s.ot], ["Technique", s.technique], ["Grafts needed", s.graftsNeeded && formatCount(s.graftsNeeded)],
          ["Grafts implanted", s.graftsImplanted && formatCount(s.graftsImplanted)], ["Donor condition", s.donorCondition],
          ...s.team.map((t) => [t.role, <span key={t.role}>{t.people.map((x, n) => <span key={x.id}>{n > 0 && ", "}<Person p={x} /></span>)}</span>]),
        ]} />
      </Panel>
      <Panel title="Aftercare">
        <Facts items={[["Bandage removal", a.bandageRemoval && formatDate(a.bandageRemoval)], ["Head wash", a.headwash && formatDate(a.headwash)], ...a.sessions.map((x, n) => [`${x.type} session ${x.number ?? n + 1}`, x.date ? formatDate(x.date) : "No date recorded"])]} />
      </Panel>
    </div>
  );
  if (tab === "medical") return <Panel title="Medical"><Facts items={[["Allergies", m.allergies], ["History", m.history], ["Blood group", m.bloodGroup], ["Sugar", m.sugar], ["BP", m.bp], ["Pulse", m.pulse], ["Weight", m.weight], ["HIV", m.hiv], ["HCV", m.hcv]]} /></Panel>;
  if (tab === "documents") return <Panel title="Documents"><Documents docs={d.documents} /></Panel>;
  if (tab === "review") return (
    <Panel title="AI photo review" description={review ? `Reviewed ${formatDate(review.reviewedAt)}` : undefined}>
      {!review ? <p className="text-sm text-gray-500">The photos have not been reviewed yet.</p> : (
        <>
          <p className="flex items-center gap-0.5" aria-label={`${review.rating} of 5`}>
            {[1, 2, 3, 4, 5].map((n) => <Star key={n} className={`h-4 w-4 ${n <= review.rating ? "fill-amber-400 text-amber-400" : "text-gray-300"}`} aria-hidden />)}
            <span className="ml-2 text-sm font-medium text-gray-900">{review.verdict}</span>
          </p>
          {review.summary && <p className="mt-2 text-sm text-gray-700">{review.summary}</p>}
          {review.issues.length > 0 && <ul className="mt-2 list-disc space-y-1 pl-5 text-[13px] text-gray-700">{review.issues.map((x, n) => <li key={n}><span className="font-medium">{x.title}</span>{x.detail ? `: ${x.detail}` : ""}</li>)}</ul>}
        </>
      )}
    </Panel>
  );
  if (tab === "history") return (
    <Panel title="Edit history" description="Newest first">
      {d.editors.length ? <ul className="space-y-1 text-[13px] text-gray-700">{d.editors.map((e, n) => <li key={n} className="flex justify-between gap-2"><span>{e.name || "—"}</span><span className="tabular-nums text-gray-500">{formatDateTime(e.date)}</span></li>)}</ul> : <p className="text-sm text-gray-500">No edits recorded.</p>}
    </Panel>
  );
  return <Panel title="Journey"><Timeline items={d.timeline} /></Panel>;
}

export default function PatientFile({ params }) {
  const { id } = use(params);
  const router = useRouter(), pathname = usePathname(), asked = useSearchParams().get("tab");
  const tab = TABS.some((t) => t.value === asked) ? asked : "journey";
  const openAssistant = useOpenAssistant();
  const { data: d, meta, error, isLoading, refreshing, refresh } = useOwnerData(`/api/owner/patients/${id}`);
  useRegisterRecord(d?.patient && { type: "patient", id, label: d.patient.name || "Unnamed patient" });
  const back = <Link href="/owner/clinic/patients" className="mb-4 inline-flex items-center gap-1.5 text-[13px] text-gray-500 hover:text-gray-900"><ArrowLeft className="h-4 w-4" aria-hidden />Patients</Link>;

  if (error) return <Page>{back}{error.status === 404 ? <EmptyState title="Patient not found" description="This patient doesn't exist or was deleted." /> : <ErrorState description={error.message} onRetry={refresh} />}</Page>;
  if (isLoading) return <Page>{back}<Skeleton className="mb-4 h-24" /><Skeleton className="h-96" /></Page>;
  const p = d.patient;

  return (
    <Page>
      {back}
      <header className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight text-gray-900">{p.name || "Unnamed patient"}</h1>
            <StatusBadge status={p.status} />
          </div>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-gray-600">
            <Contact phone={p.phone} />
            {p.branch && <span>{p.branch}</span>}
            {p.visitDate && <span>Visit {formatDate(p.visitDate)}</span>}
            <span>Agent <Person p={p.agent} /></span>
            <span>Counsellor <Person p={p.counsellor} /></span>
          </p>
          <p className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm tabular-nums text-gray-600">
            {[["Package", d.money.package], ["Received", d.money.received], ["Pending", d.money.pending]].map(([l, v]) => <span key={l}>{l} <span className={`font-semibold ${l === "Pending" && v > 0 ? "text-rose-700" : "text-gray-900"}`}>{formatMoney(v)}</span></span>)}
          </p>
        </div>
        <Updated meta={meta} onRefresh={refresh} busy={refreshing} />
      </header>

      <OwnerTabs label="Patient file" tabs={TABS} value={tab} onChange={(t) => router.replace(t === "journey" ? pathname : `${pathname}?tab=${t}`, { scroll: false })} className="mb-4" />
      <div className="grid items-start gap-4 lg:grid-cols-3">
        <div className="min-w-0 lg:col-span-2"><Content tab={tab} d={d} /></div>
        <aside className="space-y-4">
          <RecordAlerts id={id} />
          <button type="button" onClick={openAssistant} className={buttonClass("secondary", undefined, "w-full justify-center")}><Sparkles className="h-4 w-4" aria-hidden />Ask AI about this patient</button>
          <Panel title="About">
            <Facts cols={1} items={[
              ["Age", p.age], ["Gender", p.gender], ["Profession", p.profession], ["Email", p.email], ["Address", p.address], ["Purpose", p.purpose],
              ["Added", p.createdAt && `${formatDateTime(p.createdAt)}${p.createdBy ? ` by ${p.createdBy}` : ""}`], ["Remarks", p.remarks],
            ]} />
          </Panel>
          {d.collab && (
            <Panel title="Collab case">
              <Facts cols={1} items={[["Clinic", d.collab.clinic], ["Procedure", d.collab.procedure], ["Package", formatMoney(d.collab.package)], ["Clinic share", formatMoney(d.collab.clinicShare)], ["Collected", formatMoney(d.collab.collected)], ["Discount", money(d.collab.discount)], ["Status", d.collab.status.charAt(0) + d.collab.status.slice(1).toLowerCase()]]} />
            </Panel>
          )}
        </aside>
      </div>
    </Page>
  );
}
