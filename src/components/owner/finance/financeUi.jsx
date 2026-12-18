"use client";

// Shared bits of the Finance pages (v2 part 10): links, status pills, history and document lists.
import Link from "next/link";
import { useSession } from "next-auth/react";
import { ArrowLeft, ExternalLink, FileText } from "lucide-react";
import { MiniTable, linkClass } from "@/components/owner/sales/salesUi";
import { Badge, EmptyState } from "@/components/ui";
import { AGEING_BUCKETS } from "@/lib/ageing";
import { formatCount, formatDate, formatDateTime, formatMoney } from "@/lib/owner/format";

export const txnHref = (id) => `/owner/finance/transactions/${id}`;
export const payableHref = (id) => `/owner/finance/payables/${id}`;
export const receivableHref = (id) => `/owner/finance/receivables/${id}`;
export const vendorHref = (id) => `/owner/finance/vendors/${id}`;
export const accountHref = (name) => `/owner/finance/accounts/${encodeURIComponent(name)}`;
export const patientHref = (id) => `/owner/clinic/patients/${id}`;
export const rupees = (n) => formatMoney(Math.round(n || 0));
export const money = (n) => (n === null || n === undefined ? "" : formatMoney(n));

const TONE = { Paid: "green", Received: "green", Overdue: "red", "Partially Paid": "amber", "Partially Received": "amber", Pending: "gray", Cancelled: "gray", PENDING: "amber", REJECTED: "red", APPROVED: "green" };
export const DocStatus = ({ status }) => (status ? <Badge tone={TONE[status] || "gray"}>{status === "PENDING" ? "Pending approval" : status === "REJECTED" ? "Rejected" : status === "APPROVED" ? "Approved" : status}</Badge> : null);
export const LoanBadge = () => <Badge tone="amber">With finance company</Badge>;
export const Ref = ({ href, children }) => (href ? <Link href={href} className={linkClass}>{children || "Open"}</Link> : children || "—");

// "Open in admin": super-admin only, where the admin panel has a page for the record.
export function AdminLink({ href, children = "Open in admin" }) {
  const { data } = useSession();
  if (data?.user?.role !== "super-admin" || !href) return null;
  return <Link href={href} className="inline-flex items-center gap-1 text-[13px] font-medium text-indigo-700 hover:underline">{children}<ExternalLink className="h-3.5 w-3.5" aria-hidden /></Link>;
}
export const adminPayableHref = (p) => `/admin/liabilities/payables/${p.group || "other"}?doc=${p.id}`;
export const adminReceivableHref = (id) => `/admin/assets/receivables?doc=${id}`;
export const adminTxnHref = (id) => `/admin/transactions/edit/${id}`;

export function BackLink({ href, children }) {
  return <Link href={href} className="mb-4 inline-flex items-center gap-1.5 text-[13px] text-gray-500 hover:text-gray-900"><ArrowLeft className="h-4 w-4" aria-hidden />{children}</Link>;
}

// Payments / receipts of a document, oldest first.
export function HistoryTable({ rows, empty = "Nothing paid yet" }) {
  return (
    <MiniTable rows={rows} empty={empty} keyOf={(r) => `${r.kind}-${r.id}-${r.date}`} columns={[
      { key: "date", label: "Date", format: "date" },
      { key: "kind", label: "What", render: (r) => <Ref href={r.href}>{r.kind}</Ref> },
      { key: "amount", label: "Amount", format: "money", render: (r) => <span className={r.counts === false ? "text-gray-400 line-through" : ""}>{formatMoney(r.amount)}</span> },
      { key: "account", label: "Account" }, { key: "by", label: "Entered by" }, { key: "note", label: "Note" },
    ]} />
  );
}

export function LogList({ items, empty = "No changes recorded" }) {
  if (!items?.length) return <EmptyState title={empty} className="py-6" />;
  return (
    <ol className="space-y-3 text-sm">
      {items.map((l, i) => (
        <li key={i} className="border-l-2 border-gray-200 pl-3">
          <p className="text-gray-900">{l.action}{l.from || l.to ? <span className="text-gray-600">: {l.from || "—"} → {l.to || "—"}</span> : null}</p>
          <p className="text-xs text-gray-500">{formatDateTime(l.at)}{l.by ? ` · ${l.by}` : ""}{l.note ? ` · ${l.note}` : ""}</p>
        </li>
      ))}
    </ol>
  );
}

export function Documents({ items }) {
  if (!items?.length) return <EmptyState title="No documents attached" className="py-6" />;
  return (
    <ul className="space-y-2 text-sm">
      {items.map((d, i) => (
        <li key={i} className="flex items-center gap-2">
          <FileText className="h-4 w-4 shrink-0 text-gray-400" aria-hidden />
          <a href={d.url} target="_blank" rel="noreferrer" className="truncate font-medium text-indigo-700 hover:underline">{d.name}</a>
          <span className="shrink-0 text-xs text-gray-500">{formatDate(d.at)}{d.by ? ` · ${d.by}` : ""}</span>
        </li>
      ))}
    </ul>
  );
}

// Ageing buckets as clickable tiles (pending only); the active one is outlined.
export function AgeingTiles({ ageing, value, onPick }) {
  const rows = AGEING_BUCKETS.map((b) => ({ ...b, r: (ageing || []).find((x) => x._id === b.value) })).filter((b) => b.r);
  if (!rows.length) return null;
  return (
    <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
      {rows.map((b) => (
        <button key={b.value} type="button" onClick={() => onPick(value === b.value ? "" : b.value)} aria-pressed={value === b.value}
          className={`rounded-xl border bg-white px-3 py-2.5 text-left hover:bg-gray-50 ${value === b.value ? "border-gray-900" : "border-gray-200"}`}>
          <span className="block text-xs text-gray-500">{b.label}</span>
          <span className="block text-base font-semibold tabular-nums text-gray-900">{rupees(b.r.totalPending)}</span>
          <span className="block text-xs text-gray-500">{formatCount(b.r.count)} open</span>
        </button>
      ))}
    </div>
  );
}
export const AGEING_OPTIONS = AGEING_BUCKETS.map((b) => ({ value: b.value, label: b.label }));
