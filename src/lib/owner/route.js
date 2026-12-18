// Wrapper of every /api/owner/* route: access, database, filters, books, cache, one JSON shape.
import { NextResponse } from "next/server";
import { requireSession } from "@/lib/apiGuard";
import { cacheInvalidate, cacheKey, swrCached } from "@/lib/cache";
import dbConnect from "@/lib/db";
import { sessionEntity } from "@/lib/entities";
import { warmup } from "@/lib/masterData";
import { FILTER_KEYS, parseOwnerFilters } from "@/lib/owner/filters";
import { createMetricContext } from "@/lib/owner/memo";
import { OwnerParamError } from "@/lib/owner/params";

export const OWNER_ROLES = ["owner", "super-admin"];
const fail = (error, status) => NextResponse.json({ success: false, error }, { status });

// handler({ filters, query, ctx, req, params }) returns the data (or a Response, for files).
// query: the other search params. ctx: { entity, actor }, what metrics take.
// cacheTtl: seconds; 0 for writes, files and live data. cacheKeyParts(query): extra key parts.
// write: the handler changes data the panel shows (marketing, targets, alerts): its cached figures are
// recomputed on the next read, so the owner sees the change.
// Cache: stale-while-revalidate (cache.js swrCached): fresh for cacheTtl seconds, then served while it
// refreshes in the background, for up to 15 minutes (finance: 30); "owner-panel" = the panel's own writes.
const windowsOf = (path, cacheTtl) => ({ soft: cacheTtl, hard: Math.max(cacheTtl, path.startsWith("/api/owner/finance") ? 1800 : 900), strict: ["owner-panel"] });

export function ownerRoute(handler, { cacheTtl = 60, cacheKeyParts, defaultPreset, write = false } = {}) {
  // Owner and super-admin see the same figures: the key is the request and the books, not the user.
  // from / to are resolved days, so "Today" can't serve yesterday's figures after midnight.
  const keyOf = (query, filters, path, entity) => cacheKey("owner", { ...query, ...filters, ...cacheKeyParts?.(query), path, e: entity });
  const producer = (args) => async () => ({ value: await handler(args), generatedAt: new Date().toISOString() });

  const route = async (req, routeCtx) => {
    const t0 = Date.now();
    try {
      const { session, error } = await requireSession(OWNER_ROLES);
      if (error) return error;
      await dbConnect();
      await warmup(); // payment-method lists: the built-in defaults are only a fallback

      const url = new URL(req.url);
      const filters = parseOwnerFilters(url.searchParams, { defaultPreset });
      const query = Object.fromEntries([...url.searchParams].filter(([k]) => !FILTER_KEYS.includes(k) && k !== "fresh"));
      const entity = sessionEntity(session);
      const ctx = createMetricContext({ entity, actor: { id: session.user.id, name: session.user.name, email: session.user.email } }); // ctx.memo: per request
      const params = (await routeCtx?.params) || {};
      const run = producer({ filters, query, ctx, req, params });

      let result;
      const meta = { fresh: url.searchParams.get("fresh") === "1" };
      if (cacheTtl > 0 && req.method === "GET") {
        result = await swrCached(keyOf(query, filters, url.pathname, entity), windowsOf(url.pathname, cacheTtl), run, meta);
      } else {
        result = await run();
        if (write) await cacheInvalidate("owner", "owner-panel");
      }
      if (process.env.OWNER_TIMING === "1") console.log(`[owner-timing] ${req.method} ${url.pathname} ${meta.status || "NOCACHE"} ${Date.now() - t0}ms`);
      if (result.value instanceof Response) return result.value;
      return NextResponse.json({
        success: true,
        data: result.value,
        meta: { generatedAt: result.generatedAt, cached: meta.status === "HIT" || meta.status === "STALE", stale: meta.status === "STALE", filters, entity },
      });
    } catch (err) {
      if (err instanceof OwnerParamError) return fail(err.message, err.status);
      console.error(`[owner] ${req.method} ${new URL(req.url).pathname}`, err);
      return fail("Something went wrong while loading this. Please try again.", 500);
    }
  };

  // Compute and store the panel's first view of this route (no filters chosen) for one books: the
  // cron does it after the alerts run (alerts/run route). path: the route's URL path; query: e.g. { part }.
  route.warm = async (path, entity, query = {}) => {
    await dbConnect();
    await warmup();
    const filters = parseOwnerFilters(new URLSearchParams(), { defaultPreset });
    const ctx = createMetricContext({ entity, actor: { name: "Cache warm-up", email: "" } });
    await swrCached(keyOf(query, filters, path, entity), windowsOf(path, cacheTtl), producer({ filters, query, ctx, req: null, params: {} }), { fresh: true });
  };
  return route;
}
