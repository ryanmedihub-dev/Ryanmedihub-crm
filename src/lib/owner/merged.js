// Follows a merge (and a merge of a merge) to the employee who was kept.
export function canonicalId(map, id) {
  let cur = String(id);
  for (let i = 0; i < 10 && map.has(cur); i++) cur = map.get(cur);
  return cur;
}

// Adds up rows whose employee is the same person after merges. sum: the keys to add.
export function foldMerged(rows, map, idKey, sum) {
  const out = new Map();
  for (const r of rows) {
    const id = canonicalId(map, r[idKey]);
    const prev = out.get(id);
    if (!prev) out.set(id, { ...r, [idKey]: id });
    else for (const k of sum) prev[k] = (prev[k] || 0) + (r[k] || 0);
  }
  return [...out.values()];
}
