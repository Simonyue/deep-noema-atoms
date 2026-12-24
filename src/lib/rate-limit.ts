interface Bucket {
  timestamps: number[];
}

const buckets = new Map<string, Bucket>();

const WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const MAX_REQUESTS_PER_WINDOW = 25;

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetInSec: number;
}

/**
 * Lightweight sliding-window IP rate limiter to protect the hosted Gemini API key
 * on public demo deployments without requiring user authentication.
 * Automatically bypassed when the visitor supplies their own BYOK Gemini API key.
 */
export function checkRateLimit(key: string, hasCustomApiKey: boolean): RateLimitResult {
  if (hasCustomApiKey) {
    return { allowed: true, remaining: 999, resetInSec: 0 };
  }

  const now = Date.now();
  const bucket = buckets.get(key) ?? { timestamps: [] };
  bucket.timestamps = bucket.timestamps.filter((ts) => now - ts < WINDOW_MS);

  if (bucket.timestamps.length >= MAX_REQUESTS_PER_WINDOW) {
    const oldest = bucket.timestamps[0];
    const resetInSec = Math.max(1, Math.ceil((oldest + WINDOW_MS - now) / 1000));
    buckets.set(key, bucket);
    return { allowed: false, remaining: 0, resetInSec };
  }

  bucket.timestamps.push(now);
  buckets.set(key, bucket);

  return {
    allowed: true,
    remaining: MAX_REQUESTS_PER_WINDOW - bucket.timestamps.length,
    resetInSec: Math.ceil(WINDOW_MS / 1000),
  };
}
