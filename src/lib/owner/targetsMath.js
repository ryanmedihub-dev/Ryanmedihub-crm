// Targets maths and labels, client + server safe (Settings grid, tiles, targets.js, tests).
import { toISTDateKey } from "../dates.js";

export const TARGET_SCOPES = ["company", "branch", "tl", "agent", "counsellor"];
export const TARGET_METRICS = ["appointments", "consulted", "converted", "revenue", "cashCollected", "surgeries", "newPatients"];
export const TARGET_BOOKS = ["ALL", "RYAN", "LADOLCE"];
export const METRIC_LABELS = {
  appointments: "Appointments", consulted: "Came", converted: "Converted", revenue: "Money earned", cashCollected: "Cash collected", surgeries: "Surgeries", newPatients: "New patients",
};
export const MONEY_METRICS = ["revenue", "cashCollected"];
// Which targets make sense for each scope (an agent doesn't do surgeries; a counsellor doesn't add patients).
export const SCOPE_METRICS = {
  company: TARGET_METRICS,
  branch: TARGET_METRICS,
  tl: ["appointments", "consulted", "converted", "revenue", "cashCollected", "newPatients"],
  agent: ["appointments", "consulted", "converted", "revenue", "cashCollected", "newPatients"],
  counsellor: ["consulted", "converted", "revenue", "cashCollected"],
};
export const SCOPE_LABELS = { company: "Company", branch: "Branches", tl: "Team leaders", agent: "Agents", counsellor: "Counsellors" };
const BEHIND_POINTS = 20, AHEAD_POINTS = 10;
const round1 = (n) => Math.round(n * 10) / 10;

// ── Pure maths ──
// The month's IST window. state: past (full month) | current (month to date, today counted) | future.
export function monthWindow(year, month, now = new Date()) {
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const pad = (n) => String(n).padStart(2, "0");
  const from = `${year}-${pad(month)}-01`, end = `${year}-${pad(month)}-${pad(days)}`;
  const today = toISTDateKey(now);
  const state = today > end ? "past" : today < from ? "future" : "current";
  const elapsed = state === "past" ? days : state === "future" ? 0 : Number(today.slice(8, 10));
  return { year, month, from, to: state === "current" ? today : end, days, elapsed, state, pace: round1((elapsed / days) * 100) };
}

// achievement and pace in %; behind = more than 20 points under pace, ahead = 10+ over.
export function progressOf(target, actual, win) {
  const achievement = target > 0 ? round1((actual / target) * 100) : null;
  const projected = win.state === "current" && win.elapsed ? Math.round((actual / win.elapsed) * win.days) : actual;
  let status = null;
  if (win.state !== "future" && achievement !== null) status = achievement < win.pace - BEHIND_POINTS ? "behind" : achievement >= win.pace + AHEAD_POINTS ? "ahead" : "on track";
  return { target, actual, achievement, pace: win.pace, projected, projectedPct: target > 0 ? round1((projected / target) * 100) : null, status };
}

