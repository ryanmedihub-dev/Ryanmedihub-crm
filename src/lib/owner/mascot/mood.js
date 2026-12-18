// The floating agent's mood from the open warning count (critical + warning alerts of the active
// books: the bell's number). Client-safe: no imports.
export const MOOD_THRESHOLDS = { attentive: 1, worried: 4, alarmed: 10 }; // 0 → happy
export const MOODS = ["happy", "attentive", "worried", "alarmed"];

export function moodFor(count, t = MOOD_THRESHOLDS) {
  const n = Number(count) || 0;
  if (n >= t.alarmed) return "alarmed";
  if (n >= t.worried) return "worried";
  if (n >= t.attentive) return "attentive";
  return "happy";
}

export const MOOD_COLOR = { happy: "#22c55e", attentive: "#3b82f6", worried: "#f59e0b", alarmed: "#ef4444" };
export const MOOD_LABEL = { happy: "Khush", attentive: "Dhyaan", worried: "Fikar", alarmed: "Alarm" };

const clip = (s, max = 60) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);

// One line, and when there are warnings a second: "Sabse zaroori: <top alert>" (joined by "\n").
export function moodMessage(count, topAlertTitle, t = MOOD_THRESHOLDS) {
  const n = Number(count) || 0;
  const line = {
    happy: "Sab theek hai. Kuch poochna hai?",
    attentive: `${n} cheez dekh lo, jab time mile.`,
    worried: `${n} warnings hain, dhyaan do.`,
    alarmed: `${n} warnings! Abhi dekhna zaroori hai.`,
  }[moodFor(n, t)];
  const top = String(topAlertTitle || "").trim();
  return n > 0 && top ? `${line}\nSabse zaroori: ${clip(top)}` : line;
}

// The alert to name: the newest critical, else the newest warning. newest: the summary's list (newest first).
export const topAlert = (newest = []) => newest.find((a) => a.severity === "critical") || newest.find((a) => a.severity === "warning") || null;
