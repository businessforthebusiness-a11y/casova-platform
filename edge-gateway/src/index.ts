export interface Env {
  UPSTREAM_API_ORIGIN: string;
}

const CACHEABLE_GET_PREFIXES = [
  '/api/v1/catalog/markets',
  '/api/v1/catalog/fx',
  '/api/v1/catalog/universities',
  '/api/v1/catalog/weather',
  '/api/v1/services',
];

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

    if (url.pathname === '/edge/health') {
      return Response.json(
        {
          status: 'ok',
          gateway: 'casova-cloudflare-edge',
          upstream: env.UPSTREAM_API_ORIGIN,
          timestamp: new Date().toISOString(),
        },
        { headers: corsHeaders() },
      );
    }

    const upstreamBase = env.UPSTREAM_API_ORIGIN.replace(/\/$/, '');
    const targetUrl = `${upstreamBase}${url.pathname}${url.search}`;

    const isCacheableGet =
      request.method === 'GET' &&
      CACHEABLE_GET_PREFIXES.some((prefix) => url.pathname.startsWith(prefix));

    if (isCacheableGet) {
      const cache = caches.default;
      const cacheKey = new Request(url.toString(), { method: 'GET' });
      const cached = await cache.match(cacheKey);
      if (cached) {
        const hitHeaders = new Headers(cached.headers);
        hitHeaders.set('X-Casova-Edge-Cache', 'HIT');
        for (const [k, v] of Object.entries(corsHeaders())) hitHeaders.set(k, v);
        return new Response(cached.body, {
          status: cached.status,
          headers: hitHeaders,
        });
      }

      const upstreamRes = await fetch(targetUrl, {
        method: 'GET',
        headers: forwardHeaders(request),
      });
      const response = new Response(upstreamRes.body, {
        status: upstreamRes.status,
        headers: mergeHeaders(upstreamRes.headers, {
          'Cache-Control': 'public, max-age=300',
          'X-Casova-Edge-Cache': 'MISS',
        }),
      });
      if (upstreamRes.ok) {
        ctx.waitUntil(cache.put(cacheKey, response.clone()));
      }
      return response;
    }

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
        'X-Casova-Edge-Gateway': 'casova-worker',
      }),
    });
  },
};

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
