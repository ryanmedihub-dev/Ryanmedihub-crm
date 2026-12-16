"use client";

import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { EmptyState } from "@/components/ui";
import { formatBucket, formatValue, shortNumber } from "@/lib/owner/format";
import { useChartColors } from "@/lib/theme";

/*
 * One trend over time. data: [{ bucket, <key>: number }] (buckets from lib/owner/periods.js).
 * series: one or two { key, label }. onSelect(bucket): a click on a day / week / month.
 */
export default function TrendChart({ data = [], series, group = "day", type = "bar", format = "money", onSelect, height = 260, label = "Trend" }) {
  const c = useChartColors();
  const colors = [c.in, c.out];
  if (!data.some((d) => series.some((s) => d[s.key]))) return <EmptyState title="Nothing in this period" className="py-8" />;

  const Chart = type === "line" ? LineChart : BarChart;
  return (
    <div style={{ height }} role="img" aria-label={label}>
      <ResponsiveContainer width="100%" height="100%">
        <Chart
          data={data}
          margin={{ top: 4, right: 4, bottom: 0, left: 0 }}
          barCategoryGap={2}
          onClick={onSelect ? (e) => e?.activeLabel !== undefined && onSelect(e.activeLabel) : undefined}
          style={onSelect ? { cursor: "pointer" } : undefined}
        >
          <CartesianGrid vertical={false} stroke="var(--color-gray-100)" />
          <XAxis dataKey="bucket" tickFormatter={(b) => formatBucket(b, group).replace("Week of ", "")} tickLine={false} axisLine={false} minTickGap={24} tick={{ fontSize: 12 }} />
          <YAxis tickFormatter={shortNumber} tickLine={false} axisLine={false} width={44} tick={{ fontSize: 12 }} allowDecimals={false} />
          <Tooltip
            cursor={{ fill: "var(--color-gray-100)" }}
            contentStyle={{ background: "var(--color-white)", borderColor: "var(--color-gray-200)", borderRadius: 8, fontSize: 13 }}
            labelStyle={{ color: "var(--color-gray-900)" }}
            formatter={(v, name) => [formatValue(v, format), name]}
            labelFormatter={(b) => formatBucket(b, group)}
          />
          {series.length > 1 && <Legend wrapperStyle={{ fontSize: 12 }} />}
          {series.map((s, i) =>
            type === "line"
              ? <Line key={s.key} dataKey={s.key} name={s.label} stroke={colors[i]} strokeWidth={2} dot={data.length < 32} isAnimationActive={false} />
              : <Bar key={s.key} dataKey={s.key} name={s.label} fill={colors[i]} radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
          )}
        </Chart>
      </ResponsiveContainer>
    </div>
  );
}
