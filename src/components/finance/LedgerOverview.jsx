"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  Landmark,
  HandCoins,
  Wallet,
  Banknote,
  Home,
  Users,
  HelpCircle,
  ChevronRight,
} from "lucide-react";
import { formatCurrency } from "@/lib/financeUI";
import { AGEING_BUCKETS } from "@/lib/ageing";
import { payableGroupForPurpose } from "@/constants/payableGroups";
import { useLedgerScope } from "@/components/finance/LedgerScopeProvider";
import LedgerScopeBar from "@/components/finance/LedgerScopeBar";
import { Badge, ErrorState, Skeleton } from "@/components/ui";

const ICONS = {
  "cash-book": Landmark,
  receivables: HandCoins,
  advances: Wallet,
  "loan-accounts": Banknote,
  rent: Home,
  employees: Users,
  other: Wallet,
  suspense: HelpCircle,
  borrowings: HandCoins,
};
const TONES = {
  "cash-book": "indigo",
  receivables: "emerald",
  advances: "teal",
  "loan-accounts": "orange",
  rent: "rose",
  employees: "rose",
  other: "rose",
  suspense: "amber",
  borrowings: "violet",
};

export default function LedgerOverview({ side }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { scope, scopeQS, asOfLabel } = useLedgerScope();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [nonce, setNonce] = useState(0);
  const [redirecting, setRedirecting] = useState(false);

  
  useEffect(() => {
    const section = searchParams.get("section");
    if (!section) {
      setRedirecting(false);
      return;
    }
    setRedirecting(true);
    const carry = scopeQS();
    const go = (path, extra = "") => {
      const qs = [carry, extra].filter(Boolean).join("&");
      router.replace(qs ? `${path}?${qs}` : path);
    };

    if (side === "liabilities") {
      if (section === "borrowings") return go("/admin/liabilities/borrowings");
      if (section === "suspense") return go("/admin/liabilities/suspense");
      if (section === "payables") {
        const doc = searchParams.get("doc");
        const head = searchParams.get("head");
        const sub = searchParams.get("sub");
        if (doc) {
          fetch(`/api/payables/${doc}`)
            .then((r) => r.json())
            .then((json) => {
              const grp = payableGroupForPurpose(json?.payable?.purpose);
              go(`/admin/liabilities/payables/${grp}`, `doc=${doc}`);
            })
            .catch(() => go("/admin/liabilities/payables/rent"));
          return;
        }
        const extra = [head && `head=${encodeURIComponent(head)}`, sub && `sub=${encodeURIComponent(sub)}`]
          .filter(Boolean)
          .join("&");
        return go("/admin/liabilities/payables/rent", extra);
      }
    } else {
      if (section === "receivables") {
        const doc = searchParams.get("doc");
        const head = searchParams.get("head");
        const extra = [doc && `doc=${doc}`, head && `head=${encodeURIComponent(head)}`]
          .filter(Boolean)
          .join("&");
        return go("/admin/assets/receivables", extra);
      }
    }
    setRedirecting(false);
  }, [searchParams, side, router, scopeQS]);

  useEffect(() => {
    if (redirecting) return;
    const ctrl = new AbortController();
    setLoading(true);
    setError("");
    fetch(`/api/close-book/overview?side=${side}&${scopeQS()}`, { signal: ctrl.signal })
      .then((r) => r.json())
      .then((json) => {
        if (json.success) setData(json);
        else setError(json.error || json.message || "Couldn't load the overview");
      })
      .catch((err) => {
        if (err.name !== "AbortError") setError("Couldn't load the overview. Check the connection and try again.");
      })
      .finally(() => setLoading(false));
    return () => ctrl.abort();
  }, [side, scopeQS, redirecting, nonce]);

  const heroLabel = side === "liabilities" ? "Total Liabilities" : "Total Assets";
  const splitKeys =
    side === "liabilities"
      ? ["rent", "employees", "other", "suspense"]
      : ["cash-book", "receivables", "loan-accounts"];
  const split = useMemo(() => {
    const bySection = new Map((data?.sections || []).map((s) => [s.key, s]));
    return splitKeys.map((k) => bySection.get(k)).filter(Boolean);
  }, [data, side]);

  const ageingChip = (bucket) => {
    const found = (data?.ageing || []).find((b) => b._id === bucket.value);
    return { count: found?.count || 0, totalPending: found?.totalPending || 0 };
  };
  const ageingHref = (bucketValue) => {
    const base = side === "liabilities" ? "/admin/liabilities/payables/rent" : "/admin/assets/receivables";
    const qs = [scopeQS(), `ageing=${bucketValue}`].filter(Boolean).join("&");
    return `${base}?${qs}`;
  };

  if (redirecting) {
    return <p className="py-16 text-center text-sm text-gray-400">Opening…</p>;
  }

  const firstLoad = loading && !data;
  const inTotal = new Set(splitKeys);
  const sections = data?.sections || [];
  const maxSection = Math.max(1, ...sections.map((s) => Math.abs(s.amount || 0)));
  const ageing = AGEING_BUCKETS.map((b) => ({ ...b, ...ageingChip(b) }));
  const maxAgeing = Math.max(1, ...ageing.map((a) => a.totalPending));
  const docNoun = side === "liabilities" ? "payables" : "receivables";

  return (
    <div className="space-y-5">
      <LedgerScopeBar />

      {side !== "liabilities" && data?.unattributed?.count > 0 && (
        <Link
          href="/admin/transactions?furtherMode=__UNTRACKED__"
          className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 hover:bg-amber-100/70 transition-colors"
        >
          <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" aria-hidden />
          <p className="text-sm text-amber-900">
            <strong>{formatCurrency(data.unattributed.amount)}</strong> across <strong>{data.unattributed.count}</strong> transactions has no
            account set and is left out of this total. <span className="underline underline-offset-2">Review them</span>
          </p>
        </Link>
      )}

      {error && !data ? (
        <div className="bg-white border border-gray-200 rounded-xl"><ErrorState description={error} onRetry={() => setNonce((n) => n + 1)} /></div>
      ) : (
        <div className={`grid grid-cols-1 xl:grid-cols-12 gap-4 transition-opacity duration-150 ${loading && data ? "opacity-60" : ""}`} aria-busy={loading || undefined}>
          {/* Total */}
          <section className="xl:col-span-5 bg-white border border-gray-200 rounded-xl p-5">
            <h2 className="text-[13px] text-gray-500">{heroLabel}</h2>
            {firstLoad ? <Skeleton className="h-9 w-52 mt-1.5" /> : (
              <p className="mt-1 text-3xl font-semibold tracking-tight tabular-nums text-gray-900">{formatCurrency(data?.total || 0)}</p>
            )}
            <p className="mt-1 text-xs text-gray-500">{asOfLabel}</p>
            <dl className="mt-5 pt-4 border-t border-gray-100 space-y-2">
              {firstLoad
                ? Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-5 w-full" />)
                : split.map((s) => (
                    <div key={s.key} className="flex items-baseline justify-between gap-3 text-[13px]">
                      <dt className="text-gray-600">{s.label}</dt>
                      <dd className="tabular-nums font-medium text-gray-900">
                        {formatCurrency(s.amount)}
                        <span className="ml-1.5 text-xs font-normal text-gray-500">{data?.total ? Math.round((s.amount / data.total) * 100) : 0}%</span>
                      </dd>
                    </div>
                  ))}
            </dl>
          </section>

          {/* Ledgers */}
          <section className="xl:col-span-7 bg-white border border-gray-200 rounded-xl">
            <h2 className="px-5 pt-4 pb-2 text-sm font-semibold text-gray-900">Ledgers</h2>
            <ul className="px-2 pb-2">
              {(firstLoad ? Array.from({ length: 4 }) : sections).map((s, i) =>
                !s ? (
                  <li key={i} className="px-3 py-3"><Skeleton className="h-9 w-full" /></li>
                ) : (
                  <li key={s.key}>
                    <Link href={s.href} className="group grid grid-cols-[2rem_minmax(0,1fr)_auto_1rem] items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-gray-50 transition-colors">
                      {(() => { const Icon = ICONS[s.key]; return Icon ? <span className="grid place-items-center w-8 h-8 rounded-lg bg-gray-100 text-gray-500"><Icon className="w-4 h-4" aria-hidden /></span> : <span />; })()}
                      <span className="min-w-0">
                        <span className="flex items-center gap-2">
                          <span className="text-sm font-medium text-gray-900 truncate">{s.label}</span>
                          {!inTotal.has(s.key) && <Badge>Not in total</Badge>}
                        </span>
                        <span className="mt-1 block h-1 rounded-full bg-gray-100 overflow-hidden" aria-hidden>
                          <span className="block h-full rounded-full bg-indigo-500" style={{ width: `${(Math.abs(s.amount || 0) / maxSection) * 100}%` }} />
                        </span>
                      </span>
                      <span className="text-right">
                        <span className="block text-sm font-semibold tabular-nums text-gray-900">{formatCurrency(s.amount)}</span>
                        <span className="block text-xs text-gray-500 tabular-nums">{(s.count || 0).toLocaleString("en-IN")} records</span>
                      </span>
                      <ChevronRight className="w-4 h-4 text-gray-300 group-hover:text-gray-500 transition-colors" aria-hidden />
                    </Link>
                  </li>
                ),
              )}
            </ul>
          </section>

          {/* Ageing */}
          {(firstLoad || data?.ageing?.length > 0) && (
            <section className="xl:col-span-5 bg-white border border-gray-200 rounded-xl p-5">
              <div className="flex items-baseline justify-between gap-3 mb-4">
                <h2 className="text-sm font-semibold text-gray-900">Ageing</h2>
                <p className="text-xs text-gray-500">Pending {docNoun} by days overdue</p>
              </div>
              {firstLoad ? (
                <div className="space-y-3">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-7 w-full" />)}</div>
              ) : (
                <ul className="space-y-1">
                  {ageing.map((a) => (
                    <li key={a.value}>
                      <Link href={ageingHref(a.value)} className="group block -mx-2 px-2 py-1.5 rounded-lg hover:bg-gray-50">
                        <span className="flex items-baseline justify-between gap-3 text-[13px]">
                          <span className="text-gray-700">{a.label} <span className="text-xs text-gray-500 tabular-nums">· {a.count}</span></span>
                          <span className="tabular-nums font-medium text-gray-900">{formatCurrency(a.totalPending)}</span>
                        </span>
                        <span className="mt-1 block h-1.5 rounded-full bg-gray-100 overflow-hidden" aria-hidden>
                          <span className={`block h-full rounded-full ${a.value === "90+" ? "bg-rose-400" : "bg-indigo-500"}`} style={{ width: `${(a.totalPending / maxAgeing) * 100}%` }} />
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {/* Top outstanding */}
          {(firstLoad || data?.topDocuments?.length > 0) && (
            <section className={`${firstLoad || data?.ageing?.length > 0 ? "xl:col-span-7" : "xl:col-span-12"} bg-white border border-gray-200 rounded-xl p-5`}>
              <div className="flex items-baseline justify-between gap-3 mb-3">
                <h2 className="text-sm font-semibold text-gray-900">Top outstanding {docNoun}</h2>
                <Link
                  href={side === "liabilities" ? `/admin/liabilities/payables/other?${scopeQS()}` : `/admin/assets/receivables?${scopeQS()}`}
                  className="text-xs font-medium text-indigo-700 hover:underline underline-offset-2"
                >
                  View all
                </Link>
              </div>
              {firstLoad ? (
                <div className="space-y-3">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-6 w-full" />)}</div>
              ) : (
                <ul className="divide-y divide-gray-100">
                  {data.topDocuments.map((doc) => (
                    <li key={doc._id}>
                      <Link
                        href={`${doc.href}${scopeQS() ? `&${scopeQS()}` : ""}`}
                        className="flex items-center justify-between gap-3 -mx-2 px-2 py-2.5 rounded-lg text-sm hover:bg-gray-50"
                      >
                        <span className="min-w-0 truncate">
                          <span className="font-medium text-gray-900">{doc.label}</span>
                          {doc.subLabel ? <span className="text-gray-500"> · {doc.subLabel}</span> : null}
                          {doc.ageingDays > 0 ? <span className="text-xs text-rose-700"> · {doc.ageingDays}d overdue</span> : null}
                        </span>
                        <span className="shrink-0 font-semibold tabular-nums text-gray-900">{formatCurrency(doc.pending)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
