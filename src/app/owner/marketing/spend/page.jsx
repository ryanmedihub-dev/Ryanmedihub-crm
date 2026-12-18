"use client";

import BreakdownBars from "@/components/owner/BreakdownBars";
import DownloadButton from "@/components/owner/DownloadButton";
import InfoTip from "@/components/owner/InfoTip";
import OwnerPage from "@/components/owner/OwnerPage";
import { FilterSelect } from "@/components/owner/TableFilters";
import Updated from "@/components/owner/Updated";
import useOwnerData from "@/components/owner/useOwnerData";
import { PLATFORM_OPTIONS, SpendEntry, todayIst } from "@/components/owner/marketing/entry";
import { CampaignName } from "@/components/owner/marketing/marketingUi";
import { MiniTable } from "@/components/owner/sales/salesUi";
import { EmptyState, ErrorState, Panel, Skeleton, inputClass, table } from "@/components/ui";
import { formatBucket, formatMoney, shortNumber } from "@/lib/owner/format";
import { isDayKey } from "@/lib/owner/periods";

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const TIMING = "They rarely match day by day: Meta and Google charge after the spend (on a threshold or monthly), advances are paid before, and GST can be part of the payment. Compare a few months together.";

// Month × campaign: a cell is one day's spend; a click opens that day in the entry grid above.
function Matrix({ m, onDay }) {
  if (!m.campaigns.length) return <EmptyState title="No spend entered in this month" className="py-8" />;
  const cell = "border-b border-r border-gray-100 px-2 py-1.5 text-right tabular-nums";
  return (
    <div className="max-h-[70vh] overflow-auto">
      <table className="min-w-full border-separate border-spacing-0 text-xs">
        <thead><tr>
          <th scope="col" className="sticky left-0 top-0 z-20 border-b border-r border-gray-200 bg-gray-50 px-3 py-2 text-left font-medium text-gray-500">Campaign</th>
          {m.days.map((d) => <th key={d.day} scope="col" className={`sticky top-0 z-10 border-b border-r border-gray-200 bg-gray-50 px-2 py-2 font-medium ${d.day === m.today ? "text-indigo-700" : "text-gray-500"}`}><button type="button" onClick={() => onDay(d.day)} disabled={d.day > m.today} className="hover:underline disabled:no-underline disabled:opacity-50" title={formatBucket(d.day)}>{Number(d.day.slice(8))}</button></th>)}
          <th scope="col" className="sticky top-0 z-10 border-b border-gray-200 bg-gray-50 px-3 py-2 text-right font-medium text-gray-500">Total</th>
        </tr></thead>
        <tbody>
          {m.campaigns.map((c) => (
            <tr key={c.id}>
              <th scope="row" className="sticky left-0 z-10 max-w-56 truncate border-b border-r border-gray-200 bg-white px-3 py-1.5 text-left font-normal"><CampaignName id={c.id === "none" ? null : c.id} name={c.name} /> <span className="text-gray-500">{c.platform}</span></th>
              {m.days.map((d) => <td key={d.day} className={cell}>{d.amounts[c.id] ? <button type="button" onClick={() => onDay(d.day)} title={`${c.name}, ${formatBucket(d.day)}: ${formatMoney(d.amounts[c.id])}`} className="hover:text-indigo-700 hover:underline">{shortNumber(d.amounts[c.id])}</button> : <span className="text-gray-300">·</span>}</td>)}
              <td className="border-b border-gray-100 px-3 py-1.5 text-right font-medium tabular-nums text-gray-900">{formatMoney(c.total)}</td>
            </tr>
          ))}
          <tr className="bg-gray-50 font-semibold text-gray-900">
            <th scope="row" className="sticky left-0 z-10 border-r border-gray-200 bg-gray-50 px-3 py-1.5 text-left">All campaigns</th>
            {m.days.map((d) => <td key={d.day} className={cell}>{d.total ? shortNumber(d.total) : ""}</td>)}
            <td className="px-3 py-1.5 text-right tabular-nums">{formatMoney(m.total)}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function Spend({ filters, setFilters, params }) {
  const today = todayIst(), day = isDayKey(params.get("day")) && params.get("day") <= today ? params.get("day") : today;
  const ym = MONTH.test(params.get("month") || "") ? params.get("month") : day.slice(0, 7), [year, month] = ym.split("-").map(Number);
  const platform = params.get("platform") || "";
  const matrix = useOwnerData("/api/owner/marketing/spend/matrix", { branch: filters.branch }, { year, month, platform });
  const rec = useOwnerData("/api/owner/marketing/reconciliation", filters);
  const openDay = (d) => { setFilters({ day: d === today ? "" : d }); window.scrollTo({ top: 0, behavior: "smooth" }); };
  const m = matrix.data, r = rec.data;
  return (
    <div className="space-y-5">
      <SpendEntry day={day} onDay={(d) => setFilters({ day: d === today ? "" : d, month: "" })} onSaved={() => { matrix.refresh(); rec.refresh(); }} />

      <Panel flush title={`Spend by day, ${formatBucket(ym, "month")}`} description="Click a day to change it above"
        actions={<div className="flex flex-wrap items-center gap-2"><Updated meta={matrix.meta} onRefresh={matrix.refresh} busy={matrix.refreshing} /><DownloadButton dataset="marketing.spendMatrix" filters={{ branch: filters.branch }} extra={{ year, month, platform }} /></div>}>
        <div className="flex flex-wrap gap-2 border-b border-gray-100 px-4 py-3 sm:px-5">
          <input type="month" aria-label="Month" value={ym} max={today.slice(0, 7)} onChange={(e) => e.target.value && setFilters({ month: e.target.value === day.slice(0, 7) ? "" : e.target.value })} className={inputClass(false, "w-40")} />
          <FilterSelect label="Platform" value={platform} options={PLATFORM_OPTIONS} onChange={(v) => setFilters({ platform: v })} />
        </div>
        {matrix.error ? <ErrorState description={matrix.error.message} onRetry={matrix.refresh} /> : matrix.isLoading ? <Skeleton className="m-5 h-48" /> : (
          <>
            <Matrix m={m} onDay={openDay} />
            {m.total > 0 && (
              <div className="grid gap-6 border-t border-gray-100 p-5 md:grid-cols-2">
                <div><h3 className="mb-2 text-[13px] font-medium text-gray-700">By platform</h3><BreakdownBars rows={m.byPlatform.map((x) => ({ key: x.key, label: x.label, value: x.amount }))} /></div>
                <div><h3 className="mb-2 text-[13px] font-medium text-gray-700">By branch</h3><BreakdownBars rows={m.byBranch.map((x) => ({ key: x.key, label: x.label, value: x.amount }))} /></div>
              </div>
            )}
          </>
        )}
      </Panel>

      <Panel flush title={<span className="inline-flex items-center gap-1.5">Entered spend and ad payments in the books <InfoTip text={TIMING} label="Why they differ" /></span>} description="Per month of the period. Payments are the expense types Meta ads and Google ads."
        actions={<DownloadButton dataset="marketing.reconciliation" filters={filters} />}>
        {rec.error ? <ErrorState description={rec.error.message} onRetry={rec.refresh} /> : rec.isLoading ? <Skeleton className="m-5 h-32" /> : (
          <>
            <MiniTable keyOf={(x) => x.key} rows={r.rows} columns={[{ key: "label", label: "Month" }, { key: "platform", label: "Platform" }, { key: "entered", label: "Entered here", format: "money" }, { key: "paid", label: "Paid in the books", format: "money" }, { key: "difference", label: "Paid minus entered", format: "money" }]} />
            <p className={`${table.td} border-t border-gray-100 text-[13px] text-gray-600`}>All months: entered {formatMoney(r.totals.entered)}, paid {formatMoney(r.totals.paid)}. Other marketing payments (tools, agencies) in the period: {formatMoney(r.otherPayments)}.</p>
          </>
        )}
      </Panel>
    </div>
  );
}

export default function SpendPage() {
  return <OwnerPage title="Ad spend" description="Enter daily spend, see the month by day, and check it against the books." filterBar={{ compare: false }}>{(args) => <Spend {...args} />}</OwnerPage>;
}
