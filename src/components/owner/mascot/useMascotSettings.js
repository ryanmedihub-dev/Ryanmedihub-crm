"use client";

import { useCallback, useEffect, useState } from "react";
import useCrmData from "@/lib/useCrmData";
import { MASCOT_DEFAULTS, mascotSettingsFrom } from "@/lib/owner/mascot/settings";

export const MASCOT_SETTINGS_URL = "/api/owner/settings/mascot";
const cacheKey = (userKey) => `owner-mascot:${userKey}`;
const readCache = (userKey) => {
  try { const raw = localStorage.getItem(cacheKey(userKey)); return raw ? mascotSettingsFrom(JSON.parse(raw)) : null; } catch { return null; }
};
const writeCache = (userKey, s) => { try { localStorage.setItem(cacheKey(userKey), JSON.stringify(s)); } catch { /* private mode */ } };

/*
 * The signed-in person's agent settings. localCache: start from the copy in localStorage so the agent
 * paints at once (client-only components), then the API's answer replaces it. save(next) writes them.
 */
export default function useMascotSettings(userKey, { localCache = false } = {}) {
  const [cached, setCached] = useState(() => (localCache && typeof window !== "undefined" ? readCache(userKey) : null));
  useEffect(() => { if (localCache) setCached(readCache(userKey)); }, [userKey, localCache]);
  const { data, error, mutate } = useCrmData(MASCOT_SETTINGS_URL, { revalidateOnFocus: false });
  const server = data?.data ? mascotSettingsFrom(data.data) : null;
  const settings = server || cached || { ...MASCOT_DEFAULTS, thresholds: { ...MASCOT_DEFAULTS.thresholds } };
  useEffect(() => { if (data?.data) writeCache(userKey, mascotSettingsFrom(data.data)); }, [data, userKey]);

  const save = useCallback(async (next) => {
    // Shown at once; the server's answer (or the old value, on error) follows.
    await mutate(async () => {
      const res = await fetch(MASCOT_SETTINGS_URL, { method: "PUT", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(next) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || `Could not save (${res.status})`);
      writeCache(userKey, json.data);
      return json;
    }, { optimisticData: (cur) => ({ ...cur, success: true, data: next }), rollbackOnError: true, revalidate: false });
  }, [mutate, userKey]);

  return { settings, loaded: !!server, error, save };
}
