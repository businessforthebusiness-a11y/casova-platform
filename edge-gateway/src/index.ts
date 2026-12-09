export interface Env {
  UPSTREAM_API_ORIGIN: string;
}

const GET_CACHE_TTLS: ReadonlyArray<{ prefix: string; exact?: boolean; ttlSeconds: number }> = [
  { prefix: '/api/v1/catalog/markets', ttlSeconds: 86_400 },
  { prefix: '/api/v1/catalog/universities', ttlSeconds: 43_200 },
  { prefix: '/api/v1/catalog/fx', ttlSeconds: 3_600 },
  { prefix: '/api/v1/catalog/weather', ttlSeconds: 1_800 },
  { prefix: '/api/v1/services', exact: true, ttlSeconds: 21_600 },
  { prefix: '/api/v1/roommates', exact: true, ttlSeconds: 120 },
];

const POST_SEARCH_CACHE_PATHS = new Set([
  '/api/v1/housing/search',
  '/api/v1/flights/search',
]);

const SENSITIVE_NO_CACHE_PREFIXES = [
  '/api/v1/auth',
  '/api/v1/quotes',
  '/api/v1/bookings',
  '/api/v1/webhooks',
  '/api/v1/favorites',
  '/api/v1/alerts',
  '/api/v1/plan',
  '/api/v1/services/orders',
  '/api/v1/support',
  '/api/v1/partners',
];

const BLOCKED_PROBE_PATTERNS = [
  /\.env/i,
  /\.git/i,
  /wp-login/i,
  /xmlrpc\.php/i,
  /phpmyadmin/i,
];

const RATE_WINDOW_MS = 60_000;
const RATE_LIMIT_PER_IP = 90;
const ipBuckets = new Map<string, { count: number; resetAtMs: number }>();

export default {
  async fetch(
    request: Request,
    env: Env,
    ctx: ExecutionContext,
  ): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: corsHeaders(),
      });
    }

    if (BLOCKED_PROBE_PATTERNS.some((pattern) => pattern.test(url.pathname))) {
      return Response.json(
        { code: 'FORBIDDEN', message: 'Blocked probe path' },
        { status: 403, headers: corsHeaders() },
      );
    }

    if (url.pathname === '/edge/health') {
      return Response.json(
        {
          status: 'ok',
          gateway: 'casova-cloudflare-edge',
          version: '2.0-quota-shield',
          upstream: env.UPSTREAM_API_ORIGIN,
          timestamp: new Date().toISOString(),
        },
        { headers: corsHeaders() },
      );
    }

    // Reject obvious spam/oversized non-webhook bodies before spending Vercel quota
    const contentLength = Number(request.headers.get('content-length') ?? '0');
    if (
      !url.pathname.startsWith('/api/v1/webhooks') &&
      Number.isFinite(contentLength) &&
      contentLength > 65_536
    ) {
      return Response.json(
        { code: 'PAYLOAD_TOO_LARGE', message: 'Request payload exceeds edge limit.' },
        { status: 413, headers: corsHeaders() },
      );
    }

    // Per-IP soft edge rate guard (skips authenticated webhooks)
    if (!url.pathname.startsWith('/api/v1/webhooks')) {
      const clientIp = request.headers.get('cf-connecting-ip') ?? 'unknown';
      if (isRateLimited(clientIp)) {
        return Response.json(
          {
            code: 'EDGE_RATE_LIMITED',
            message: 'Too many requests; please wait a few seconds.',
          },
          {
            status: 429,
            headers: {
              ...corsHeaders(),
              'Retry-After': '15',
            },
          },
        );
      }
    }

    const upstreamBase = env.UPSTREAM_API_ORIGIN.replace(/\/$/, '');
    const targetUrl = `${upstreamBase}${url.pathname}${url.search}`;
    const isSensitive =
      url.pathname === '/api/v1/catalog/locate' ||
      SENSITIVE_NO_CACHE_PREFIXES.some((prefix) =>
        url.pathname.startsWith(prefix),
      );

    // 1. Edge-cache safe GET catalog requests
    if (request.method === 'GET' && !isSensitive) {
      const rule = GET_CACHE_TTLS.find((item) =>
        item.exact
          ? url.pathname === item.prefix
          : url.pathname.startsWith(item.prefix),
      );
      if (rule) {
        const cache = caches.default;
        const cacheKey = new Request(url.toString(), { method: 'GET' });
        const cached = await cache.match(cacheKey);
        if (cached) {
          return withCacheHeader(cached, 'HIT', rule.ttlSeconds);
        }

        const upstreamRes = await fetch(targetUrl, {
          method: 'GET',
          headers: forwardHeaders(request),
        });
        const response = new Response(upstreamRes.body, {
          status: upstreamRes.status,
          headers: mergeHeaders(upstreamRes.headers, {
            'Cache-Control': `public, max-age=${rule.ttlSeconds}, stale-while-revalidate=600`,
            'X-Casova-Edge-Cache': 'MISS',
            'X-Casova-Edge-Gateway': 'casova-worker-v2',
          }),
        });
        if (upstreamRes.ok) {
          ctx.waitUntil(cache.put(cacheKey, response.clone()));
        }
        return response;
      }
    }

    // 2. Edge-cache idempotent public flight/housing POST searches by canonical SHA-256 hash
    if (
      request.method === 'POST' &&
      POST_SEARCH_CACHE_PATHS.has(url.pathname) &&
      !request.headers.get('authorization')
    ) {
      const rawBody = await request.text();
      if (rawBody.length > 0 && rawBody.length <= 16_384) {
        const normalizedKey = await hashSearchKey(url.pathname, rawBody);
        const cache = caches.default;
        const cacheKey = new Request(
          `https://edge-cache.casova.invalid/${normalizedKey}`,
          { method: 'GET' },
        );
        const cached = await cache.match(cacheKey);
        if (cached) {
          return withCacheHeader(cached, 'HIT', 300);
        }

        const upstreamRes = await fetch(targetUrl, {
          method: 'POST',
          headers: forwardHeaders(request),
          body: rawBody,
        });
        const response = new Response(upstreamRes.body, {
          status: upstreamRes.status,
          headers: mergeHeaders(upstreamRes.headers, {
            'Cache-Control': 'public, max-age=300, stale-while-revalidate=600',
            'X-Casova-Edge-Cache': 'MISS',
            'X-Casova-Edge-Gateway': 'casova-worker-v2',
          }),
        });
        if (upstreamRes.ok) {
          ctx.waitUntil(cache.put(cacheKey, response.clone()));
        }
        return response;
      }
    }

    // 3. Pass-through for authenticated/mutating endpoints (never cached)
    const upstreamRes = await fetch(targetUrl, {
      method: request.method,
      headers: forwardHeaders(request),
      body:
        request.method === 'GET' || request.method === 'HEAD'
          ? undefined
          : request.body,
    });

    return new Response(upstreamRes.body, {
      status: upstreamRes.status,
      headers: mergeHeaders(upstreamRes.headers, {
        'Cache-Control': 'no-store',
        'X-Casova-Edge-Cache': 'BYPASS',
        'X-Casova-Edge-Gateway': 'casova-worker-v2',
      }),
    });
  },
};

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const current = ipBuckets.get(ip);
  if (!current || current.resetAtMs <= now) {
    if (ipBuckets.size > 1_000) {
      const oldestKey = ipBuckets.keys().next().value;
      if (oldestKey) ipBuckets.delete(oldestKey);
    }
    ipBuckets.set(ip, { count: 1, resetAtMs: now + RATE_WINDOW_MS });
    return false;
  }
  current.count += 1;
  return current.count > RATE_LIMIT_PER_IP;
}

async function hashSearchKey(path: string, rawBody: string): Promise<string> {
  let canonical = rawBody;
  try {
    const parsed = JSON.parse(rawBody) as Record<string, unknown>;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const sorted = Object.keys(parsed)
        .sort()
        .reduce<Record<string, unknown>>((acc, key) => {
          acc[key] = parsed[key];
          return acc;
        }, {});
      canonical = JSON.stringify(sorted);
    }
  } catch {
    canonical = rawBody.trim();
  }
  const bytes = new TextEncoder().encode(`${path}:${canonical}`);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function withCacheHeader(cached: Response, state: string, ttlSeconds: number): Response {
  const hitHeaders = new Headers(cached.headers);
  hitHeaders.set('X-Casova-Edge-Cache', state);
  hitHeaders.set('X-Casova-Edge-Gateway', 'casova-worker-v2');
  hitHeaders.set('Cache-Control', `public, max-age=${ttlSeconds}`);
  for (const [k, v] of Object.entries(corsHeaders())) hitHeaders.set(k, v);
  return new Response(cached.body, {
    status: cached.status,
    headers: hitHeaders,
  });
}

function forwardHeaders(request: Request): Headers {
  const headers = new Headers();
  for (const name of [
    'accept',
    'authorization',
    'content-type',
    'idempotency-key',
    'stripe-signature',
    'x-correlation-id',
  ]) {
    const val = request.headers.get(name);
    if (val) headers.set(name, val);
  }
  const cf = (
    request as unknown as {
      cf?: {
        country?: string;
        city?: string;
        latitude?: string;
        longitude?: string;
      };
    }
  ).cf;
  if (cf?.country) headers.set('x-casova-geo-country', cf.country);
  if (cf?.city) headers.set('x-casova-geo-city', cf.city);
  if (cf?.latitude) headers.set('x-casova-geo-lat', String(cf.latitude));
  if (cf?.longitude) headers.set('x-casova-geo-lon', String(cf.longitude));
  return headers;
}

function corsHeaders(): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers':
      'Authorization, Content-Type, Idempotency-Key, X-Correlation-Id',
  };
}

function mergeHeaders(
  base: Headers,
  extra: Record<string, string>,
): Headers {
  const out = new Headers(base);
  for (const [k, v] of Object.entries(corsHeaders())) out.set(k, v);
  for (const [k, v] of Object.entries(extra)) out.set(k, v);
  out.set('X-Content-Type-Options', 'nosniff');
  return out;
}
