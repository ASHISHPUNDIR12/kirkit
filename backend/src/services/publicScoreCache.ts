import type { RequestHandler } from "express";
import type { PublicationSnapshot } from "../cricket-core/publicationTypes.js";
import type { calculateMatchRatings } from "../cricket-core/matchRatings.js";

export type CachedPublicScore =
  | {
      found: true;
      revision: number;
      updatedAt: Date;
      snapshot: PublicationSnapshot;
      ratings: ReturnType<typeof calculateMatchRatings>;
      completed: boolean;
      expiresAt: number;
    }
  | { found: false; expiresAt: number };

const MAX_CACHE_ENTRIES = 500;
const LIVE_TTL_MS = 2_000;
const COMPLETED_TTL_MS = 30_000;
const NOT_FOUND_TTL_MS = 10_000;

const cache = new Map<string, CachedPublicScore>();

export function getCachedPublicScore(shareCode: string, now = Date.now()): CachedPublicScore | null {
  const entry = cache.get(shareCode);
  if (!entry) return null;
  if (entry.expiresAt <= now) {
    cache.delete(shareCode);
    return null;
  }
  // Refresh insertion order for simple LRU eviction.
  cache.delete(shareCode);
  cache.set(shareCode, entry);
  return entry;
}

export function setCachedPublicScore(
  shareCode: string,
  value:
    | { found: true; revision: number; updatedAt: Date; snapshot: PublicationSnapshot; ratings: ReturnType<typeof calculateMatchRatings> }
    | { found: false },
  now = Date.now(),
) {
  const entry: CachedPublicScore = value.found
    ? {
        ...value,
        completed: value.snapshot.status === "COMPLETED",
        expiresAt: now + (value.snapshot.status === "COMPLETED" ? COMPLETED_TTL_MS : LIVE_TTL_MS),
      }
    : { found: false, expiresAt: now + NOT_FOUND_TTL_MS };
  cache.delete(shareCode);
  if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(shareCode, entry);
  return entry;
}

export function invalidatePublicScoreCache(shareCode: string) {
  cache.delete(shareCode);
}

export function clearPublicScoreCache() {
  cache.clear();
}

const MAX_RATE_BUCKETS = 10_000;
const RATE_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX = 120;
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

export function publicRateLimit(
  maxRequests = RATE_LIMIT_MAX,
  windowMs = RATE_WINDOW_MS,
): RequestHandler {
  return (request, response, next) => {
    const now = Date.now();
    const key = request.ip || "unknown";
    let bucket = rateBuckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      if (rateBuckets.size >= MAX_RATE_BUCKETS) {
        for (const [bucketKey, value] of rateBuckets) {
          if (value.resetAt <= now) rateBuckets.delete(bucketKey);
        }
        if (rateBuckets.size >= MAX_RATE_BUCKETS) {
          const oldest = rateBuckets.keys().next().value;
          if (oldest !== undefined) rateBuckets.delete(oldest);
        }
      }
      bucket = { count: 1, resetAt: now + windowMs };
      rateBuckets.set(key, bucket);
      next();
      return;
    }
    bucket.count += 1;
    if (bucket.count > maxRequests) {
      const retryAfterSeconds = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      response.setHeader("Retry-After", String(retryAfterSeconds));
      response.status(429).json({ error: "Too many scorecard requests. Please wait a moment." });
      return;
    }
    next();
  };
}

export function clearPublicRateLimits() {
  rateBuckets.clear();
}
