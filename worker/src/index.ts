/**
 * MeteoRun Worker (Cloudflare Worker).
 *
 * Routes (GET only):
 *   /7timer?lat=&lon=[&product=civil]  -> 7Timer! api.pl (JSON; model GFS)
 *   /rso                               -> TVP RSO communiqués feed (JSON)
 *   /imgw                              -> IMGW meteo warnings (JSON)
 *
 * Worker nie przechowuje już klucza WeatherAPI — prognozę pobiera się wprost z
 * przeglądarki: WeatherAPI z własnym kluczem odwiedzającego lub dostawcy bez klucza
 * (Open-Meteo, yr.no, wttr.in, Bright Sky). Zostawiono tu tylko źródła, których
 * przeglądarka nie obsłuży bezpośrednio: 7Timer! (brak nagłówków CORS) oraz RSO/IMGW.
 * Requests from origins that are not in ALLOWED_ORIGINS are rejected with 403.
 */

export interface Env {
  ALLOWED_ORIGINS?: string;
}

const SEVEN_TIMER_URL = 'https://www.7timer.info/bin/api.pl';
const RSO_URL = 'https://komunikaty.tvp.pl/komunikatyxml/wszystkie/wszystkie/0?_format=json';
const IMGW_URL = 'https://danepubliczne.imgw.pl/api/data/warningsmeteo';
const JSON_CT = 'application/json; charset=utf-8';
const UPSTREAM_TIMEOUT_MS = 8000;
const SEVEN_TIMER_PRODUCTS = new Set(['civil', 'civillight', 'astro', 'meteo', 'two']);

function corsHeaders(origin: string): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function json(body: unknown, status: number, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': JSON_CT, ...extra },
  });
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const origin = request.headers.get('Origin') || '';
    const allowedOrigins = (env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
    const allowed = allowedOrigins.includes(origin);
    const cors: Record<string, string> = allowed ? corsHeaders(origin) : { Vary: 'Origin' };

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: allowed ? 204 : 403, headers: cors });
    }
    if (request.method !== 'GET') return json({ error: { message: 'Method not allowed' } }, 405, cors);
    if (!allowed) return json({ error: { message: 'Forbidden origin' } }, 403, cors);

    const url = new URL(request.url);
    const path = url.pathname;
    let upstreamUrl = '';
    let ttl = 0;
    const cacheId = url.origin + path;

    if (path === '/7timer') {
      const lat = Number(url.searchParams.get('lat'));
      const lon = Number(url.searchParams.get('lon'));
      if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lon) || lon < -180 || lon > 180) {
        return json({ error: { message: 'Invalid lat/lon' } }, 400, cors);
      }
      const product = (url.searchParams.get('product') || 'civil').toLowerCase();
      if (!SEVEN_TIMER_PRODUCTS.has(product)) {
        return json({ error: { message: 'Invalid product' } }, 400, cors);
      }
      // 7Timer expects coordinates rounded to 0.001.
      const latR = Math.round(lat * 1000) / 1000;
      const lonR = Math.round(lon * 1000) / 1000;
      upstreamUrl = `${SEVEN_TIMER_URL}?lat=${latR}&lon=${lonR}&product=${product}&output=json`;
      ttl = 3600; // 7Timer refreshes four times a day.
    } else if (path === '/rso') {
      upstreamUrl = RSO_URL;
      ttl = 600;
    } else if (path === '/imgw') {
      upstreamUrl = IMGW_URL;
      ttl = 600;
    } else {
      return json({ error: { message: 'Not found' } }, 404, cors);
    }

    const cache = caches.default;
    const cacheKey = new Request(cacheId);
    const hit = await cache.match(cacheKey);
    if (hit) {
      return new Response(hit.body, { status: hit.status, headers: { 'Content-Type': JSON_CT, 'X-Cache': 'HIT', ...cors } });
    }

    let res: Response;
    try {
      res = await fetch(upstreamUrl, {
        headers: { Accept: 'application/json', 'User-Agent': 'MeteoRun-proxy/1.1' },
        signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      });
    } catch {
      return json({ error: { message: 'Upstream unavailable' } }, 502, cors);
    }

    const body = await res.text();
    if (res.status === 200) {
      ctx.waitUntil(
        cache.put(
          cacheKey,
          new Response(body, { status: 200, headers: { 'Content-Type': JSON_CT, 'Cache-Control': `public, max-age=${ttl}` } })
        )
      );
    }
    return new Response(body, { status: res.status, headers: { 'Content-Type': JSON_CT, 'X-Cache': 'MISS', ...cors } });
  },
};