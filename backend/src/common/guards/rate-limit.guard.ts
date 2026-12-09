import {
  type CanActivate,
  type ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import type { BackendEnvironment } from '../../config/environment.js';

export const SKIP_THROTTLE_KEY = 'casova:skipThrottle';

/** Exempts a route or controller from global HTTP rate limiting. */
export const SkipThrottle = () => SetMetadata(SKIP_THROTTLE_KEY, true);

/**
 * Pure-ESM in-memory sliding-window rate guard protecting backend routes
 * and downstream supplier quotas without CommonJS wrapper issues on serverless runtimes.
 */
@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly buckets = new Map<
    string,
    { count: number; resetAtMs: number }
  >();

  constructor(
    private readonly reflector: Reflector,
    private readonly config: ConfigService<BackendEnvironment, true>,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const skip = this.reflector.getAllAndOverride<boolean>(SKIP_THROTTLE_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (skip) return true;

    const req = context.switchToHttp().getRequest<Request>();
    const ip = this.clientKey(req);
    const now = Date.now();
    const ttlMs = this.config.get('THROTTLE_TTL_MS', { infer: true });
    const limit = this.config.get('THROTTLE_LIMIT', { infer: true });

    if (this.buckets.size > 4_000) {
      for (const [key, entry] of this.buckets) {
        if (entry.resetAtMs <= now) this.buckets.delete(key);
      }
    }

    const current = this.buckets.get(ip);
    if (!current || current.resetAtMs <= now) {
      this.buckets.set(ip, { count: 1, resetAtMs: now + ttlMs });
      return true;
    }

    if (current.count >= limit) {
      throw new HttpException(
        {
          code: 'RATE_LIMITED',
          message: 'Too many requests; please wait a moment before retrying.',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    current.count += 1;
    return true;
  }

  private clientKey(req: Request): string {
    const forwarded = req.headers['x-forwarded-for'];
    if (typeof forwarded === 'string' && forwarded.trim().length > 0) {
      return forwarded.split(',')[0].trim();
    }
    return req.ip ?? 'unknown';
  }
}
