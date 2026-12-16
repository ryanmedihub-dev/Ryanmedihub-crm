"use client";

import { useCallback, useState } from "react";
import useCrmData from "@/lib/useCrmData";
import { toSearchParams } from "@/lib/owner/filters";

// "/api/owner/sales/kpis" + filters + { agent: "…" } → the request URL.
export function ownerUrl(path, filters, extra = {}) {
  const p = toSearchParams(filters || {});
  for (const [k, v] of Object.entries(extra)) if (v !== undefined && v !== null && v !== "") p.set(k, String(v));
  const s = p.toString();
  return s ? `${path}?${s}` : path;
}

/*
 * GET an owner route with SWR. Pass path = null to wait.
 * keepPreviousData is off: after a filter change the old figures must not sit under the new filter.
 */
export default function useOwnerData(path, filters, extra) {
  const url = path ? ownerUrl(path, filters, extra) : null;
  const { data, error, isLoading, mutate } = useCrmData(url, { keepPreviousData: false });
  const [refreshing, setRefreshing] = useState(false);

  const refresh = useCallback(async () => {
    if (!url) return;
    setRefreshing(true);
    try {
      await mutate(async () => {
        const res = await fetch(`${url}${url.includes("?") ? "&" : "?"}fresh=1`, { credentials: "include" });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || `Request failed (${res.status})`);
        return json;
      }, { revalidate: false });
    } catch {
      // SWR puts the error in `error`.
    } finally {
      setRefreshing(false);
    }
  }, [url, mutate]);

  return { data: data?.data, meta: data?.meta, error, isLoading: isLoading || (!data && !error), refreshing, refresh };
}
