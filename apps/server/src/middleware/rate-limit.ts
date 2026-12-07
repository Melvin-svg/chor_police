import type { NextFunction, Request, Response } from "express";

interface Bucket {
  timestamps: number[];
}

export class SlidingWindowRateLimiter {
  private readonly buckets = new Map<string, Bucket>();

  check(key: string, maxRequests: number, windowMs: number): boolean {
    const now = Date.now();
    const cutoff = now - windowMs;

    if (this.buckets.size > 500) {
      for (const [bucketKey, existing] of this.buckets) {
        const latest = existing.timestamps[existing.timestamps.length - 1] ?? 0;
        if (latest <= cutoff) {
          this.buckets.delete(bucketKey);
        }
      }
    }

    const bucket = this.buckets.get(key) ?? { timestamps: [] };
    bucket.timestamps = bucket.timestamps.filter((ts) => ts > cutoff);

    if (bucket.timestamps.length >= maxRequests) {
      this.buckets.set(key, bucket);
      return false;
    }

    bucket.timestamps.push(now);
    this.buckets.set(key, bucket);
    return true;
  }

  clear(): void {
    this.buckets.clear();
  }
}

export function createHttpRateLimitMiddleware(
  limiter: SlidingWindowRateLimiter,
  scope: string,
  maxRequests: number,
  windowMs: number
) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const ip = req.ip || req.socket.remoteAddress || "unknown";
    const allowed = limiter.check(`${scope}:${ip}`, maxRequests, windowMs);
    if (!allowed) {
      res.status(429).json({
        code: "RATE_LIMITED",
        message: "Too many requests. Please slow down and try again.",
      });
      return;
    }
    next();
  };
}
