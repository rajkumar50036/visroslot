import { NextRequest } from "next/server";

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAt: number;
  backend: "cloudflare_kv" | "memory_fallback";
}

interface KvNamespaceLike {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
}

const memoryRateStore = new Map<string, { count: number; resetAt: number }>();

function getKvBinding(): KvNamespaceLike | null {
  try {
    const cfCtx = (globalThis as any)[Symbol.for("__cloudflare-context__")];
    const kv = cfCtx?.env?.RATE_LIMIT_KV || (globalThis as any).RATE_LIMIT_KV;
    if (kv && typeof kv.get === "function" && typeof kv.put === "function") {
      return kv as KvNamespaceLike;
    }
  } catch {
    // Fallback outside Cloudflare Workers runtime
  }
  return null;
}

export function extractClientIp(req?: Request | NextRequest | null): string {
  if (!req) return "unknown";
  const cfIp = req.headers.get("cf-connecting-ip");
  if (cfIp) return cfIp.trim();
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim() || "unknown";
  return req.headers.get("x-real-ip")?.trim() || "unknown";
}

export function checkMemoryRateLimit(
  key: string,
  limit = 20,
  windowMs = 60_000
): RateLimitResult {
  const now = Date.now();
  if (memoryRateStore.size > 5000) {
    for (const [k, v] of Array.from(memoryRateStore.entries())) {
      if (v.resetAt < now) memoryRateStore.delete(k);
    }
  }
  const current = memoryRateStore.get(key);
  if (!current || current.resetAt <= now) {
    const entry = { count: 1, resetAt: now + windowMs };
    memoryRateStore.set(key, entry);
    return {
      allowed: true,
      remaining: Math.max(0, limit - 1),
      resetAt: entry.resetAt,
      backend: "memory_fallback",
    };
  }
  if (current.count >= limit) {
    return {
      allowed: false,
      remaining: 0,
      resetAt: current.resetAt,
      backend: "memory_fallback",
    };
  }
  current.count += 1;
  return {
    allowed: true,
    remaining: Math.max(0, limit - current.count),
    resetAt: current.resetAt,
    backend: "memory_fallback",
  };
}

/**
 * Distributed fixed-window rate limiter backed by Cloudflare KV (`RATE_LIMIT_KV`),
 * falling back cleanly to isolate memory during local non-KV builds/tests.
 */
export async function checkDistributedRateLimit({
  prefix,
  req,
  identifier,
  limit = 20,
  windowSeconds = 60,
}: {
  prefix: string;
  req?: Request | NextRequest | null;
  identifier?: string;
  limit?: number;
  windowSeconds?: number;
}): Promise<RateLimitResult> {
  const actor = identifier || extractClientIp(req);
  const safeActor = actor.replace(/[^a-zA-Z0-9._:-]/g, "_").slice(0, 96);
  const now = Date.now();
  const bucket = Math.floor(now / (windowSeconds * 1000));
  const resetAt = (bucket + 1) * windowSeconds * 1000;
  const scopedKey = `rl:${prefix}:${safeActor}:${bucket}`;

  const kv = getKvBinding();
  if (!kv) {
    return checkMemoryRateLimit(`${prefix}:${safeActor}`, limit, windowSeconds * 1000);
  }

  try {
    const raw = await kv.get(scopedKey);
    const currentCount = raw ? Number(raw) || 0 : 0;
    if (currentCount >= limit) {
      // Also bump memory tracker as secondary POP shield while KV replicates
      checkMemoryRateLimit(`${prefix}:${safeActor}`, limit, windowSeconds * 1000);
      return {
        allowed: false,
        remaining: 0,
        resetAt,
        backend: "cloudflare_kv",
      };
    }

    const nextCount = currentCount + 1;
    // Cloudflare KV requires minimum expirationTtl >= 60 seconds
    const expirationTtl = Math.max(60, windowSeconds * 2);
    await kv.put(scopedKey, String(nextCount), { expirationTtl });
    // Mirror in isolate memory so rapid same-POP bursts trigger immediately even during KV cache propagation
    const mem = checkMemoryRateLimit(`${prefix}:${safeActor}`, limit, windowSeconds * 1000);
    if (!mem.allowed) {
      return {
        allowed: false,
        remaining: 0,
        resetAt: mem.resetAt,
        backend: "cloudflare_kv",
      };
    }

    return {
      allowed: true,
      remaining: Math.min(Math.max(0, limit - nextCount), mem.remaining),
      resetAt,
      backend: "cloudflare_kv",
    };
  } catch (kvErr) {
    console.warn("[RateLimit KV Fallback]:", (kvErr as Error)?.message);
    return checkMemoryRateLimit(`${prefix}:${safeActor}`, limit, windowSeconds * 1000);
  }
}
