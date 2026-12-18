// The owner panel's global filters ⇄ URL. Client + server safe.
// `books` is not here: the server only trusts sessionEntity(session), set by the books switcher.
import { ALL_BRANCHES, COLLAB_BRANCHES, MAIN_BRANCHES } from "../branches.js";
import { PRESETS, isDayKey, resolvePreset } from "./periods.js";

const PRESET_IDS = PRESETS.map((p) => p.id);
export const FILTER_KEYS = ["preset", "from", "to", "branch", "compare"];
// Branch value for records with no branch recorded (missing, null or "").
export const NO_BRANCH = "__none__";

export function parseOwnerFilters(searchParams, { defaultPreset = "thisMonth", now = new Date() } = {}) {
  const get = (k) => searchParams?.get?.(k) || "";
  const custom = isDayKey(get("from")) && isDayKey(get("to"));
  let preset = PRESET_IDS.includes(get("preset")) ? get("preset") : custom ? "custom" : defaultPreset;
  if (preset === "custom" && !custom) preset = defaultPreset;

  let { from, to } = preset === "custom" ? { from: get("from"), to: get("to") } : resolvePreset(preset, now);
  if (from > to) [from, to] = [to, from];

  const branch = get("branch");
  return {
    preset,
    from,
    to,
    branch: branch === "MAIN" || branch === "COLLAB" || branch === NO_BRANCH || ALL_BRANCHES.includes(branch) ? branch : "All",
    compare: get("compare") !== "0",
  };
}

// A preset keeps its name, so "This month" moves with the date.
export function toSearchParams({ preset, from, to, branch, compare } = {}) {
  const p = new URLSearchParams();
  if (preset && preset !== "custom") p.set("preset", preset);
  else if (from && to) {
    p.set("preset", "custom");
    p.set("from", from);
    p.set("to", to);
  }
  if (branch && branch !== "All") p.set("branch", branch);
  if (compare === false) p.set("compare", "0");
  return p;
}

// Branch filter for one field: {} = all branches. Every owner metric filters branches through this.
export function branchMatch(branch, field = "branch") {
  if (!branch || branch === "All") return {};
  if (branch === NO_BRANCH) return { [field]: { $in: [null, ""] } }; // $in null also matches a missing field
  if (branch === "MAIN") return { [field]: { $in: [...MAIN_BRANCHES] } };
  if (branch === "COLLAB") return { [field]: { $in: [...COLLAB_BRANCHES] } };
  return { [field]: branch };
}
export const branchLabel = (b) => (b === "MAIN" ? "Main branches" : b === "COLLAB" ? "Collab cities" : b === NO_BRANCH ? "No branch recorded" : !b || b === "All" ? "All branches" : b);
