// IST days for the alert rules (the server runs in UTC).
import { toISTDateKey } from "@/lib/dates";
import { addDays } from "@/lib/owner/periods";

export const istToday = (now) => toISTDateKey(now);
export const istStart = (day) => new Date(`${day}T00:00:00+05:30`);
// [start, end) of an IST day, n days from today (0 = today, -1 = yesterday, 1 = tomorrow).
export const istDayRange = (now, n = 0) => {
  const day = addDays(istToday(now), n);
  return { day, start: istStart(day), end: istStart(addDays(day, 1)) };
};
export const istHour = (now) => Number(new Date(now).toLocaleString("en-GB", { timeZone: "Asia/Kolkata", hour: "numeric", hour12: false })) % 24;
export const istDayOfMonth = (now) => Number(istToday(now).slice(8, 10));
export const daysAgo = (now, n) => new Date(new Date(now).getTime() - n * 86_400_000);
export const wholeDaysSince = (date, now) => (date ? Math.floor((new Date(now) - new Date(date)) / 86_400_000) : null);
// ISO week of an IST day key: "2026-12-18" → "2026-W51".
export function isoWeek(day) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 3 - ((d.getUTCDay() + 6) % 7)); // the week's Thursday decides the year
  const jan4 = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  const week = 1 + Math.round(((d - jan4) / 86_400_000 - 3 + ((jan4.getUTCDay() + 6) % 7)) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}
