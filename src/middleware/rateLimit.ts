import type { NextFunction, Request, Response } from 'express';

interface RateBucket {
  count: number;
  resetAtMs: number;
}

const storesByLimiter = new Map<string, Map<string, RateBucket>>();

export function securityHeadersMiddleware(
  _req: Request,
  res: Response,
  next: NextFunction
): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(self), geolocation=()');
  res.removeHeader('X-Powered-By');
  next();
}

export function createRateLimiter(options: {
  name: string;
  windowMs: number;
  maxRequests: number;
  keyFn?: (req: Request) => string;
  message?: string;
}) {
  const store = new Map<string, RateBucket>();
  storesByLimiter.set(options.name, store);

  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const key = options.keyFn ? `${options.keyFn(req)}|${ip}` : ip;
    const now = Date.now();

    const current = store.get(key);
    if (!current || current.resetAtMs <= now) {
      store.set(key, { count: 1, resetAtMs: now + options.windowMs });
      // Prune stale buckets occasionally to prevent unbounded memory growth
      if (store.size > 2000) {
        for (const [k, bucket] of store.entries()) {
          if (bucket.resetAtMs <= now) store.delete(k);
        }
      }
      return next();
    }

    if (current.count >= options.maxRequests) {
      const retrySec = Math.max(1, Math.ceil((current.resetAtMs - now) / 1000));
      res.setHeader('Retry-After', String(retrySec));
      return res.status(429).json({
        error:
          options.message ||
          `Muitas tentativas em sequência. Aguarde ${retrySec}s e tente novamente.`,
        retryAfterSeconds: retrySec,
      });
    }

    current.count += 1;
    return next();
  };
}

export function resetRateLimitersForTests(): void {
  for (const store of storesByLimiter.values()) {
    store.clear();
  }
}
