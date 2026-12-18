// Wrapper of every /api/owner/* route: access, database, filters, books, cache, one JSON shape.
import { NextResponse } from "next/server";
import { requireSession } from "@/lib/apiGuard";
import { cacheInvalidate, cacheKey, cached } from "@/lib/cache";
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
// write: the handler changes data (part 07 marketing only): the owner cache is cleared after it.
export function ownerRoute(handler, { cacheTtl = 60, cacheKeyParts, defaultPreset, write = false } = {}) {
  return async (req, routeCtx) => {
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
      const ctx = createMetricContext({ entity, actor: { name: session.user.name, email: session.user.email } }); // ctx.memo: per request
      const params = (await routeCtx?.params) || {};
      const run = async () => ({ value: await handler({ filters, query, ctx, req, params }), generatedAt: new Date().toISOString() });

      let result;
      const meta = { fresh: url.searchParams.get("fresh") === "1" };
      if (cacheTtl > 0 && req.method === "GET") {
        // from / to are resolved days, so "Today" can't serve yesterday's figures after midnight.
        const key = cacheKey("owner", { ...query, ...filters, ...cacheKeyParts?.(query), path: url.pathname }, session);
        result = await cached(key, cacheTtl, run, meta);
      } else {
        result = await run();
        if (write) await cacheInvalidate("owner");
      }
      if (process.env.OWNER_TIMING === "1") console.log(`[owner-timing] ${req.method} ${url.pathname} ${meta.status || "NOCACHE"} ${Date.now() - t0}ms`);
      if (result.value instanceof Response) return result.value;
      return NextResponse.json({
        success: true,
        data: result.value,
        meta: { generatedAt: result.generatedAt, cached: meta.status === "HIT", filters, entity },
      });
    } catch (err) {
      if (err instanceof OwnerParamError) return fail(err.message, err.status);
      console.error(`[owner] ${req.method} ${new URL(req.url).pathname}`, err);
      return fail("Something went wrong while loading this. Please try again.", 500);
    }
  };
}
