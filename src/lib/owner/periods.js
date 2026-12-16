// Periods of the owner panel. Days are IST "YYYY-MM-DD" keys, both ends inclusive. Client + server safe.
import { istDayEdge, toISTDateKey } from "../dates.js";

export const PRESETS = [
  { id: "today", label: "Today" },
  { id: "yesterday", label: "Yesterday" },
  { id: "last7", label: "Last 7 days" },
  { id: "thisMonth", label: "This month" },
  { id: "lastMonth", label: "Last month" },
  { id: "thisYear", label: "This year" },
  { id: "custom", label: "Custom" },
];

// Calendar maths on UTC midnights: a day key has no time, so no timezone can shift it.
const DAY = 86_400_000;
const utc = (key) => Date.parse(`${key}T00:00:00Z`);
const key = (ms) => new Date(ms).toISOString().slice(0, 10);
const monthStart = (y, m) => key(Date.UTC(y, m, 1)); // m may be out of 0–11; Date.UTC carries it
const monthEnd = (y, m) => key(Date.UTC(y, m + 1, 0));

export const isDayKey = (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(utc(v)) && key(utc(v)) === v;
export const addDays = (day, n) => key(utc(day) + n * DAY);
export const daysBetween = (from, to) => Math.round((utc(to) - utc(from)) / DAY) + 1;

export function resolvePreset(preset, now = new Date()) {
  const today = toISTDateKey(now);
  const [y, m] = today.split("-").map(Number);
  switch (preset) {
    case "yesterday": return { from: addDays(today, -1), to: addDays(today, -1) };
    case "last7": return { from: addDays(today, -6), to: today };
    case "thisMonth": return { from: monthStart(y, m - 1), to: today };
    case "lastMonth": return { from: monthStart(y, m - 2), to: monthEnd(y, m - 2) };
    case "thisYear": return { from: `${y}-01-01`, to: today };
    default: return { from: today, to: today };
  }
}

// The same day `months` earlier; the 31st becomes the last day of a shorter month.
function shiftMonths(day, months) {
  const [y, m, d] = day.split("-").map(Number);
  const end = monthEnd(y, m - 1 + months);
  return Number(end.slice(8)) < d ? end : `${end.slice(0, 8)}${String(d).padStart(2, "0")}`;
}

// What a period is compared with. "This month" (and any custom period from the 1st, inside one
// month, longer than a day) → the same days of the month before, a whole month → the whole month
// before. "This year" → the same days a year before. Anything else → as many days, just before.
export function previousPeriod({ from, to }) {
  const [y, m] = from.split("-").map(Number);
  if (from.endsWith("-01") && from < to && from.slice(0, 7) === to.slice(0, 7)) {
    const whole = to === monthEnd(y, m - 1);
    return { from: shiftMonths(from, -1), to: whole ? monthEnd(y, m - 2) : shiftMonths(to, -1) };
  }
  if (from.endsWith("-01-01") && from < to && from.slice(0, 4) === to.slice(0, 4)) {
    return { from: shiftMonths(from, -12), to: shiftMonths(to, -12) };
  }
  return { from: addDays(from, -daysBetween(from, to)), to: addDays(from, -1) };
}

// Instants for a query: { $gte: start, $lt: end }.
export function toUtcRange({ from, to }) {
  return { start: istDayEdge(from, "start"), end: istDayEdge(addDays(to, 1), "start") };
}
export function dateMatch(period) {
  const { start, end } = toUtcRange(period);
  return { $gte: start, $lt: end };
}

// Trend buckets: days up to two months, weeks up to a year or so, then months.
export function autoGroup({ from, to }) {
  const n = daysBetween(from, to);
  return n <= 62 ? "day" : n <= 400 ? "week" : "month";
}
const mondayOf = (day) => addDays(day, -((new Date(utc(day)).getUTCDay() + 6) % 7));
export const bucketOf = (day, group) => (group === "month" ? day.slice(0, 7) : group === "week" ? mondayOf(day) : day);

// First and last day of a bucket, kept inside the period.
export function bucketPeriod(bucket, group, { from, to }) {
  const start = group === "month" ? `${bucket}-01` : bucket;
  const end = group === "month" ? monthEnd(...bucket.split("-").map((n, i) => Number(n) - i)) : group === "week" ? addDays(bucket, 6) : bucket;
  return { from: start < from ? from : start, to: end > to ? to : end };
}

// Every bucket of the period in order, so a day with no sales is drawn as 0 and not skipped.
export function bucketsOf({ from, to }, group) {
  const out = new Set();
  for (let d = from; d <= to; d = addDays(d, 1)) out.add(bucketOf(d, group));
  return [...out];
}
