"use client";

// Single series → one brand hue, no legend; the panel title names it. Tooltip per bar.
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useChartColors } from "@/lib/theme";
import { formatCurrency } from "@/lib/financeUI";

const short = (n) => (n >= 1e7 ? `${(n / 1e7).toFixed(1)}Cr` : n >= 1e5 ? `${(n / 1e5).toFixed(1)}L` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : `${n}`);
const day = (iso) => new Date(iso).toLocaleDateString("en-IN", { day: "2-digit", month: "short" });

export default function DailyRevenueChart({ data }) {
  const c = useChartColors();
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: 0 }} barCategoryGap={2}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="date" tickFormatter={day} tickLine={false} axisLine={false} minTickGap={24} />
        <YAxis tickFormatter={short} tickLine={false} axisLine={false} width={44} />
        <Tooltip
          cursor={{ fill: "var(--color-gray-100)" }}
          formatter={(v) => [formatCurrency(v), "Revenue"]}
          labelFormatter={(l) => new Date(l).toLocaleDateString("en-IN", { weekday: "short", day: "2-digit", month: "short" })}
        />
        <Bar dataKey="total" fill={c.in} radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  );
}
