// Fixed-window rate limiter on Upstash. Fails open when Redis is missing or erroring.
import { Redis } from "@upstash/redis";

const URL_ = process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN;
const redis = URL_ && TOKEN ? new Redis({ url: URL_, token: TOKEN }) : null;
let warned = false;

function warnOnce(msg) {
  if (warned) return;
  warned = true;
  console.error("[rateLimit] failing open:", msg);
}

/** → { ok, remaining } */
export async function rateLimit(key, { limit, windowSec }) {
  if (!redis) {
    warnOnce("Upstash not configured");
    return { ok: true };
  }
  try {
    const k = `ryan:rl:${key}`;
    const count = await redis.incr(k);
    if (count === 1) await redis.expire(k, windowSec);
    return { ok: count <= limit, remaining: Math.max(0, limit - count) };
  } catch (err) {
    warnOnce(err?.message || err);
    return { ok: true };
  }
}
