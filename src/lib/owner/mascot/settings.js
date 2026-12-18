// The floating agent's settings, per person (OwnerSetting "ui.mascot.<userId>"). Client-safe: the API
// validates with it, the agent and Settings → Assistant read with it.
import { MASCOT_IDS } from "../../../components/owner/mascot/mascots.js";
import { MOOD_THRESHOLDS } from "./mood.js";

export const MASCOT_SIZES = [64, 84, 104];
export const MASCOT_SIZE_LABEL = { 64: "Chhota", 84: "Medium", 104: "Bada" };
// The owner's choice (18 Dec 2026).
export const MASCOT_DEFAULTS = Object.freeze({ id: "astro", size: 104, track: true, bubble: true, side: "right", mobile: true, thresholds: { ...MOOD_THRESHOLDS } });

export class MascotSettingsError extends Error {}
const bad = (msg) => { throw new MascotSettingsError(msg); };
const whole = (v) => (Number.isInteger(Number(v)) && String(v).trim() !== "" ? Number(v) : NaN);

// Thresholds: whole numbers 1–999, attentive < worried < alarmed. Returns the cleaned triple or throws.
export function cleanThresholds(t) {
  const out = { attentive: whole(t?.attentive), worried: whole(t?.worried), alarmed: whole(t?.alarmed) };
  for (const [k, v] of Object.entries(out)) if (!(v >= 1 && v <= 999)) bad(`${k} must be a whole number from 1 to 999`);
  if (!(out.attentive < out.worried && out.worried < out.alarmed)) bad("Thresholds must go up: attentive < worried < alarmed");
  return out;
}

// A PUT body → the settings to store (every field required, strictly checked).
export function cleanMascotSettings(body) {
  if (!body || typeof body !== "object") bad("Settings missing");
  if (!MASCOT_IDS.includes(body.id)) bad("Unknown mascot");
  const size = Number(body.size);
  if (!MASCOT_SIZES.includes(size)) bad("Size must be 64, 84 or 104");
  for (const k of ["track", "bubble", "mobile"]) if (typeof body[k] !== "boolean") bad(`${k} must be true or false`);
  if (!["right", "left"].includes(body.side)) bad("Side must be right or left");
  return { id: body.id, size, track: body.track, bubble: body.bubble, side: body.side, mobile: body.mobile, thresholds: cleanThresholds(body.thresholds) };
}

// Anything stored (the DB, localStorage, an older shape) → full settings: each valid field kept, the rest default.
export function mascotSettingsFrom(saved) {
  const s = saved && typeof saved === "object" ? saved : {};
  const d = MASCOT_DEFAULTS;
  let thresholds = d.thresholds;
  try { if (s.thresholds) thresholds = cleanThresholds(s.thresholds); } catch { /* keep the default */ }
  return {
    id: MASCOT_IDS.includes(s.id) ? s.id : d.id,
    size: MASCOT_SIZES.includes(Number(s.size)) ? Number(s.size) : d.size,
    track: typeof s.track === "boolean" ? s.track : d.track,
    bubble: typeof s.bubble === "boolean" ? s.bubble : d.bubble,
    side: s.side === "left" || s.side === "right" ? s.side : d.side,
    mobile: typeof s.mobile === "boolean" ? s.mobile : d.mobile,
    thresholds: { ...thresholds },
  };
}
