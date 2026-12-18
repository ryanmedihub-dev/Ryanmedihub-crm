"use client";

import { Bar, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { EmptyState } from "@/components/ui";
import { formatBucket, formatValue, shortBucket, shortNumber, wholeRupees } from "@/lib/owner/format";
import { useChartColors } from "@/lib/theme";

/*
 * One trend over time. data: [{ bucket, <key>: number }] (buckets from lib/owner/periods.js).
 * series: { key, label, type?: "bar" | "line", dashed?, stack?, right?, color?, format? }; dashed = the period before, in grey;
 * stack: bars with the same stack id pile up; right: own axis on the right (e.g. grafts next to surgeries).
 * onSelect(bucket): a click on a day / week / month.
 */
export default function TrendChart({ data = [], series, group = "day", type = "bar", format = "money", onSelect, height = 260, label = "Trend" }) {
  const c = useChartColors();
  const colors = [c.in, c.out];
  if (!data.some((d) => series.some((s) => d[s.key]))) return <EmptyState title="Nothing in this period" className="py-8" />;

  return (
    <div style={{ height }} role="img" aria-label={label}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart
          data={data}
          margin={{ top: 4, right: 4, bottom: 0, left: 0 }}
          barCategoryGap="20%"
          onClick={onSelect ? (e) => e?.activeLabel !== undefined && onSelect(e.activeLabel) : undefined}
          style={onSelect ? { cursor: "pointer" } : undefined}
        >
          <CartesianGrid vertical={false} stroke="var(--color-gray-100)" />
          <XAxis dataKey="bucket" tickFormatter={(b) => shortBucket(b, group)} tickLine={false} axisLine={false} minTickGap={24} tick={{ fontSize: 12 }} />
          <YAxis tickFormatter={shortNumber} tickLine={false} axisLine={false} width={44} tick={{ fontSize: 12 }} allowDecimals={false} />
          {series.some((s) => s.right) && <YAxis yAxisId="right" orientation="right" tickFormatter={shortNumber} tickLine={false} axisLine={false} width={44} tick={{ fontSize: 12 }} allowDecimals={false} />}
          <Tooltip
            cursor={{ fill: "var(--color-gray-100)" }}
            contentStyle={{ background: "var(--color-white)", borderColor: "var(--color-gray-200)", borderRadius: 8, fontSize: 13 }}
            labelStyle={{ color: "var(--color-gray-900)" }}
            formatter={(v, name, item) => { const f = series.find((s) => s.key === item?.dataKey)?.format || format; return [formatValue(wholeRupees(v, f), f), name]; }}
            labelFormatter={(b) => formatBucket(b, group)}
          />
          {series.length > 1 && <Legend wrapperStyle={{ fontSize: 12 }} />}
          {series.map((s, i) =>
            (s.type || type) === "line"
              ? <Line key={s.key} dataKey={s.key} name={s.label} yAxisId={s.right ? "right" : 0} stroke={s.dashed ? "var(--color-gray-400)" : s.color || colors[i]} strokeWidth={2} strokeDasharray={s.dashed ? "5 4" : undefined} dot={!s.dashed && data.length < 32} isAnimationActive={false} />
              : <Bar key={s.key} dataKey={s.key} name={s.label} yAxisId={s.right ? "right" : 0} stackId={s.stack} fill={s.color || colors[i]} radius={s.stack ? undefined : [4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
          )}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
