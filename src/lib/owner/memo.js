// Request-scoped memo: one owner request (Home, Branches, a department overview) often reads the same
// figure several times (revenue for the period, open payables, cash balances). ctx.memo holds the
// promise of each, keyed by what was asked, so it is computed once per request. Results are shared:
// callers must not mutate them (they map / filter / reduce, and sort copies).
export const createMetricContext = (ctx) => ({ ...ctx, memo: new Map() });

export function memo(ctx, key, fn) {
  const m = ctx?.memo;
  if (!m) return fn();
  if (!m.has(key)) {
    const p = Promise.resolve().then(fn);
    p.catch(() => m.delete(key)); // a failure isn't remembered
    m.set(key, p);
  }
  return m.get(key);
}
