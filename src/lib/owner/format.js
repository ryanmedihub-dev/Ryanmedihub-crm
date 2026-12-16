// Numbers and dates as the owner reads them. Client + server safe.
const inr = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });
const paise = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const trim = (n) => String(Math.round(n * 10) / 10);

export function formatMoney(n) {
  const v = Math.round((Number(n) || 0) * 100) / 100;
  return `${v < 0 ? "−" : ""}₹${(Number.isInteger(v) ? inr : paise).format(Math.abs(v))}`;
}
// Cards and charts: whole rupees.
export const wholeRupees = (v, format) => (format === "money" && v !== null && v !== undefined ? Math.round(v) : v);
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

const utcDay = (key, opts) => new Date(`${key}T00:00:00Z`).toLocaleDateString("en-IN", { timeZone: "UTC", ...opts });
// Axis ticks and chips: "16 Dec", "Dec 2026".
export const shortBucket = (bucket, group = "day") =>
  group === "month" ? utcDay(`${bucket}-01`, { month: "short", year: "numeric" }) : utcDay(bucket, { day: "numeric", month: "short" });
// "Wed, 16 Dec", "14–20 Dec", "28 Dec – 3 Jan", "Dec 2026".
export function formatBucket(bucket, group = "day") {
  if (group === "month") return shortBucket(bucket, group);
  if (group === "day") return `${utcDay(bucket, { weekday: "short" })}, ${shortBucket(bucket)}`;
  const end = new Date(Date.parse(`${bucket}T00:00:00Z`) + 6 * 86_400_000).toISOString().slice(0, 10);
  return bucket.slice(0, 7) === end.slice(0, 7) ? `${Number(bucket.slice(8))}–${shortBucket(end)}` : `${shortBucket(bucket)} – ${shortBucket(end)}`;
}

// part of whole in %, one decimal; null (shown as "—") when there is no whole.
export const percentOf = (part, whole) => (whole ? Math.round((part / whole) * 1000) / 10 : null);

// "2 yr 3 mo", "5 mo", "12 days" since a date.
export function formatTenure(since, now = new Date()) {
  if (!since || Number.isNaN(new Date(since).getTime())) return "—";
  const a = new Date(since), b = new Date(now);
  let months = (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth() - (b.getDate() < a.getDate() ? 1 : 0);
  if (months < 1) { const d = Math.max(0, Math.floor((b - a) / 86_400_000)); return `${d} ${d === 1 ? "day" : "days"}`; }
  const y = Math.floor(months / 12); months %= 12;
  return [y && `${y} yr`, months && `${months} mo`].filter(Boolean).join(" ");
}

// Change against the previous period in %; null when there is nothing to compare with.
export function changePercent(current, previous) {
  if (previous === null || previous === undefined || !Number(previous)) return null;
  return Math.round(((current - previous) / Math.abs(previous)) * 1000) / 10;
}
