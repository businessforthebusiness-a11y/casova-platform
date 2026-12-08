import { createHash } from 'node:crypto';

interface CacheEntry<T> {
  value: T;
  expiresAtMs: number;
}

/**
 * Deduplicates concurrent in-flight lookups (singleflight) and caches recent
 * supplier search batches briefly in memory to protect paid travel API quotas
 * and reduce serverless latency.
 */
export class CacheCoalescer<T> {
  private readonly cache = new Map<string, CacheEntry<T>>();
  private readonly inFlight = new Map<string, Promise<T>>();

  constructor(private readonly maxEntries = 200) {}

  static keyFromObject(prefix: string, payload: object): string {
    const record = payload as Record<string, unknown>;
    const sorted = Object.keys(record)
      .filter((key) => record[key] !== undefined)
      .sort()
      .reduce<Record<string, unknown>>((acc, key) => {
        acc[key] = record[key];
        return acc;
      }, {});
    const digest = createHash('sha1')
      .update(JSON.stringify(sorted))
      .digest('hex');
    return `${prefix}:${digest}`;
  }

  async getOrCompute(
    key: string,
    ttlMs: number | ((value: T) => number),
    compute: () => Promise<T>,
  ): Promise<T> {
    const existing = this.cache.get(key);
    if (existing && existing.expiresAtMs > Date.now()) {
      return existing.value;
    }
    if (existing) {
      this.cache.delete(key);
    }

    const activePromise = this.inFlight.get(key);
    if (activePromise) {
      return activePromise;
    }

    const run = compute()
      .then((result) => {
        const resolvedTtl = typeof ttlMs === 'function' ? ttlMs(result) : ttlMs;
        if (resolvedTtl > 0) {
          if (this.cache.size >= this.maxEntries) {
            const oldestKey = this.cache.keys().next().value;
            if (oldestKey) this.cache.delete(oldestKey);
          }
          this.cache.set(key, {
            value: result,
            expiresAtMs: Date.now() + resolvedTtl,
          });
        }
        return result;
      })
      .finally(() => {
        this.inFlight.delete(key);
      });

    this.inFlight.set(key, run);
    return run;
  }
}
