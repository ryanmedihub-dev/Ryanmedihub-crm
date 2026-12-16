// Numbers and dates as the owner reads them. Client + server safe.
const inr = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });
const paise = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const trim = (n) => String(Math.round(n * 10) / 10);

export function formatMoney(n) {
  const v = Math.round((Number(n) || 0) * 100) / 100;
  return `${v < 0 ? "−" : ""}₹${(Number.isInteger(v) ? inr : paise).format(Math.abs(v))}`;
}
// ₹12.3 L / ₹1.2 Cr; null below one lakh, where the full figure is short enough.
export function compactMoney(n) {
  const v = Math.abs(Number(n) || 0);
  if (v < 1e5) return null;
  const sign = n < 0 ? "−" : "";
  return Math.round(v / 1e4) / 10 >= 100 ? `${sign}₹${trim(v / 1e7)} Cr` : `${sign}₹${trim(v / 1e5)} L`;
}
export const formatCount = (n) => inr.format(Number(n) || 0);
export const formatPercent = (n) => (n === null || n === undefined ? "—" : `${trim(Number(n) || 0)}%`);
export const formatDays = (n) => (n === null || n === undefined ? "—" : `${trim(Number(n) || 0)} ${Number(n) === 1 ? "day" : "days"}`);

export function formatValue(v, format) {
  if (v === null || v === undefined || v === "") return "—";
  if (format === "money") return formatMoney(v);
  if (format === "count") return formatCount(v);
  if (format === "percent") return formatPercent(v);
  if (format === "days") return formatDays(v);
  if (format === "date") return formatDate(v);
  if (format === "datetime") return formatDateTime(v);
  return String(v);
}
// Axis ticks.
export function shortNumber(n) {
  const v = Math.abs(n);
  return v >= 1e7 ? `${trim(n / 1e7)}Cr` : v >= 1e5 ? `${trim(n / 1e5)}L` : v >= 1e3 ? `${trim(n / 1e3)}k` : String(n);
}

const IST = { timeZone: "Asia/Kolkata" };
const valid = (d) => d && !Number.isNaN(new Date(d).getTime());
export const formatDate = (d) => (valid(d) ? new Date(d).toLocaleDateString("en-IN", { ...IST, day: "2-digit", month: "short", year: "numeric" }) : "—");
export const formatDateTime = (d) => (valid(d) ? new Date(d).toLocaleString("en-IN", { ...IST, day: "2-digit", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }) : "—");

// "2026-12-05" → 05 Dec, "2026-12" → Dec 2026, a week → "Week of 30 Nov".
export function formatBucket(bucket, group = "day") {
  if (group === "month") return new Date(`${bucket}-01T00:00:00Z`).toLocaleDateString("en-IN", { timeZone: "UTC", month: "short", year: "numeric" });
  const d = new Date(`${bucket}T00:00:00Z`).toLocaleDateString("en-IN", { timeZone: "UTC", day: "2-digit", month: "short" });
  return group === "week" ? `Week of ${d}` : d;
}

// Change against the previous period in %; null when there is nothing to compare with.
export function changePercent(current, previous) {
  if (previous === null || previous === undefined || !Number(previous)) return null;
  return Math.round(((current - previous) / Math.abs(previous)) * 1000) / 10;
}
