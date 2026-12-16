"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { FILTER_KEYS, parseOwnerFilters, toSearchParams } from "@/lib/owner/filters";

const storageKey = (pathname) => `owner:filters:${pathname}`;

/*
 * The page's filters, kept in the URL (shareable, Back works) and remembered per page.
 * Returns [filters, setFilters, { ready, params }]. setFilters also takes page-specific keys
 * (agent, tab, status…); an empty value removes the key. `ready` is false until the remembered
 * filters are restored, so a page doesn't load the default period first.
 */
export default function useOwnerFilters(defaultPreset = "thisMonth") {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [ready, setReady] = useState(false);

  const replace = useCallback((p) => {
    const s = p.toString();
    router.replace(s ? `${pathname}?${s}` : pathname, { scroll: false });
  }, [router, pathname]);

  useEffect(() => {
    if (!FILTER_KEYS.some((k) => params.has(k))) {
      try {
        const saved = new URLSearchParams(localStorage.getItem(storageKey(pathname)) || "");
        if ([...saved.keys()].length) {
          const next = new URLSearchParams(params);
          for (const [k, v] of saved) if (FILTER_KEYS.includes(k)) next.set(k, v);
          replace(next);
        }
      } catch {}
    }
    setReady(true);
  }, [pathname]); // eslint-disable-line react-hooks/exhaustive-deps

  const filters = useMemo(() => parseOwnerFilters(params, { defaultPreset }), [params, defaultPreset]);

  const setFilters = useCallback((patch) => {
    const own = Object.fromEntries(Object.entries(patch).filter(([k]) => FILTER_KEYS.includes(k)));
    const next = new URLSearchParams(params);
    for (const k of FILTER_KEYS) next.delete(k);
    const saved = toSearchParams({ ...filters, ...own });
    for (const [k, v] of saved) next.set(k, v);
    for (const [k, v] of Object.entries(patch)) {
      if (FILTER_KEYS.includes(k)) continue;
      if (v === undefined || v === null || v === "") next.delete(k);
      else next.set(k, String(v));
    }
    if (Object.keys(own).length) {
      try { localStorage.setItem(storageKey(pathname), saved.toString()); } catch {}
    }
    replace(next);
  }, [params, filters, pathname, replace]);

  return [filters, setFilters, { ready, params }];
}
