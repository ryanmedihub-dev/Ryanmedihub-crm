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
