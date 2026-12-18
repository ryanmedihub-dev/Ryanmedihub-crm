import { Redis } from "@upstash/redis";
import { after } from "next/server";
import mongoose from "mongoose";
import { sessionEntity } from "@/lib/entities";
import { loadLegacySettlements, markLegacySettlementsStale } from "@/lib/legacySettlements";
import { swrState } from "@/lib/swrState";

const URL_ = process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN;

const CACHE_VERSION = process.env.CACHE_VERSION || "v2";
// "-c1": La Dolce cutover (1 Dec 2026) — entries cached under the pre-cutover entity filters are never read.
// "-c2": cached() entries became { v, d } (see cached()); older code must not read them, nor we its.
const PREFIX = `ryan:${CACHE_VERSION}-c2:`;

const redis = URL_ && TOKEN ? new Redis({ url: URL_, token: TOKEN }) : null;

let degradedUntil = 0; 

export const cacheEnabled = () => !!redis && Date.now() >= degradedUntil;

function markDegraded(err) {
  degradedUntil = Date.now() + 30_000;
  console.error("[cache] degraded for 30s:", err?.message || err);
}

export function cacheKey(namespace, parts = {}, session = null) {
  const scope = session
    ? `r=${session?.user?.role || "?"}|b=${session?.user?.branch || "?"}|e=${sessionEntity(session)}`
    : "global";
  const flat = Object.keys(parts)
    .sort()
    .map((k) => {
      const v = parts[k];
      if (v === undefined || v === null || v === "") return null;
      return `${k}=${typeof v === "object" ? JSON.stringify(v) : String(v)}`;
    })
    .filter(Boolean)
    .join("&");
  return `${PREFIX}${namespace}:${scope}:${flat}`;
}

export async function cacheGet(key) {
  if (!cacheEnabled()) return null;
  try {
    return await redis.get(key); 
  } catch (err) {
    markDegraded(err);
    return null;
  }
}

export async function cacheSet(key, value, ttlSeconds) {
  if (!cacheEnabled()) return;
  try {
    await redis.set(key, value, { ex: ttlSeconds });
  } catch (err) {
    markDegraded(err);
  }
}

// Each namespace has a version; an entry counts only while its stored version is the current one.
// Invalidating is one write however many keys exist (it was a SCAN of the whole database), and a
// value computed from data read before a write can never be served after it.
const versionKey = (ns) => `${PREFIX}version:${ns}`;
const namespaceOf = (key) => key.slice(PREFIX.length).split(":")[0];

const inflight = new Map(); // identical misses on this instance share one computation
let financeVersion; // the finance version this instance's legacy settlement ids were loaded at

// Keeps the function alive until the write lands; a bare promise is frozen with it on Vercel.
function afterResponse(task) {
  try {
    after(task);
  } catch {
    task(); // outside a request (scripts)
  }
}

export async function cached(key, ttlSeconds, producer, meta) {
  let version = null;
  if (cacheEnabled()) {
    try {
      const [current, entry] = await redis.mget(versionKey(namespaceOf(key)), key);
      version = String(current ?? "0");
      if (!meta?.fresh && entry && entry.v === version) { // meta.fresh: recompute, then store
        if (meta) meta.status = "HIT";
        return entry.d;
      }
    } catch (err) {
      markDegraded(err);
    }
  }
  if (meta) meta.status = version === null ? "BYPASS" : "MISS";
  if (version === null) return producer();

  const flight = `${version}|${key}`;
  if (inflight.has(flight)) return inflight.get(flight);
  const run = (async () => {
    // Another instance wrote since this one loaded the legacy settlement ids (entities.js).
    if (namespaceOf(key) === "finance" && financeVersion !== version && mongoose.connection.db) {
      await loadLegacySettlements(mongoose.connection.db, { force: true });
      financeVersion = version;
    }
    const value = await producer();
    if (value !== null && value !== undefined) afterResponse(() => cacheSet(key, { v: version, d: value }, ttlSeconds));
    return value;
  })().finally(() => inflight.delete(flight));
  inflight.set(flight, run);
  return run;
}

/*
 * Stale-while-revalidate (owner panel; Fixes 02, 5.5). An entry is
 *   fresh  for soft seconds, while its namespace version is unchanged: served;
 *   stale  after soft seconds, or once a write bumped the namespace version (every CRM finance /
 *          patient write bumps "owner"): served at once, then recomputed after the response, by one
 *          instance at a time (a Redis lock);
 *   gone   after hard seconds, or when a strict namespace changed (the panel's own writes, so the
 *          owner sees their change): computed now.
 * meta.status: HIT / STALE / MISS / BYPASS. meta.fresh: recompute now (the Refresh link).
 */
export async function swrCached(key, { soft, hard, strict = [] }, producer, meta = {}) {
  if (!cacheEnabled()) { meta.status = "BYPASS"; return producer(); }
  let entry, v, sv;
  try {
    const got = await redis.mget(versionKey(namespaceOf(key)), ...strict.map(versionKey), key);
    entry = got.pop();
    [v, ...sv] = got.map((x) => String(x ?? "0"));
    sv = sv.join("|");
  } catch (err) {
    markDegraded(err);
    meta.status = "BYPASS";
    return producer();
  }
  const store = (value) => cacheSet(key, { v, sv, at: Date.now(), d: value }, hard);
  const state = swrState(entry, { v, sv, soft, hard, fresh: meta.fresh });
  if (state !== "MISS") {
    meta.status = state;
    if (state === "STALE") afterResponse(async () => {
      const lock = `${key}:lock`;
      try {
        if (!(await redis.set(lock, 1, { nx: true, ex: 60 }))) return; // another instance is on it
        const value = await producer();
        if (value !== null && value !== undefined) await store(value);
        await redis.del(lock);
      } catch (err) {
        console.error("[cache] refresh", key, err?.message || err);
      }
    });
    return entry.d;
  }
  meta.status = "MISS";
  const flight = `swr|${v}|${sv}|${key}`;
  if (!inflight.has(flight)) {
    inflight.set(flight, (async () => {
      const value = await producer();
      if (value !== null && value !== undefined) afterResponse(() => store(value));
      return value;
    })().finally(() => inflight.delete(flight)));
  }
  return inflight.get(flight);
}

export async function cacheInvalidate(...namespaces) {
  // A finance write may have added a legacy settlement row (entities.js): reload the set.
  if (namespaces.includes("finance")) markLegacySettlementsStale();
  if (!cacheEnabled() || !namespaces.length) return;
  try {
    const version = crypto.randomUUID();
    await redis.mset(Object.fromEntries(namespaces.map((ns) => [versionKey(ns), version])));
  } catch (err) {
    markDegraded(err);
  }
}

export { PREFIX, CACHE_VERSION };
