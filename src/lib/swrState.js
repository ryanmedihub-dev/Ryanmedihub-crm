// What swrCached (cache.js) does with a stored entry { v, sv, at }: "HIT" (serve), "STALE" (serve,
// refresh after the response) or "MISS" (compute now). v: the namespace version now; sv: the strict
// versions now; soft / hard: seconds; fresh: the caller asked to recompute.
export function swrState(entry, { v, sv, now = Date.now(), soft, hard, fresh = false }) {
  if (fresh || !entry || entry.sv !== sv) return "MISS";
  const age = now - entry.at;
  if (!(age < hard * 1000)) return "MISS";
  return entry.v !== v || age >= soft * 1000 ? "STALE" : "HIT";
}
