/**
 * MeteoRun weather proxy (Cloudflare Worker).
 *
 * Routes (GET only):
 *   /search?q=...      -> WeatherAPI search.json
 *   /forecast?q=...    -> WeatherAPI forecast.json (days/aqi/alerts/lang are set here)
 *   /rso               -> TVP RSO communiqués feed (JSON)
 *   /imgw              -> IMGW meteo warnings (JSON)
 *
 * The WeatherAPI key is read from the WEATHER_API_KEY secret and never reaches the client.
 * Requests from origins that are not in ALLOWED_ORIGINS are rejected with 403.
 */

export interface Env {
  WEATHER_API_KEY: string;
  ALLOWED_ORIGINS?: string;
  FORECAST_DAYS?: string;
}

const WEATHER_API = 'https://api.weatherapi.com/v1';
const RSO_URL = 'https://komunikaty.tvp.pl/komunikatyxml/wszystkie/wszystkie/0?_format=json';
const IMGW_URL = 'https://danepubliczne.imgw.pl/api/data/warningsmeteo';
const JSON_CT = 'application/json; charset=utf-8';
const MAX_Q_LENGTH = 100;
const UPSTREAM_TIMEOUT_MS = 7000;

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
    let cacheId = url.origin + path;
    // Per-visitor responses (auto:ip) must never be read from or written to the shared cache.
    let personal = false;

    if (path === '/forecast' || path === '/search') {
      if (!env.WEATHER_API_KEY) return json({ error: { message: 'Proxy is not configured' } }, 500, cors);
      let q = (url.searchParams.get('q') || '').trim();
      if (!q || q.length > MAX_Q_LENGTH) return json({ error: { message: 'Invalid query' } }, 400, cors);

      // The Worker's own IP is a Cloudflare datacenter, so resolve the visitor's IP instead of passing auto:ip on.
      if (q.toLowerCase() === 'auto:ip') {
        const ip = request.headers.get('CF-Connecting-IP');
        const cf = (request as Request & { cf?: { latitude?: string | number; longitude?: string | number } }).cf;
        if (ip) q = ip;
        else if (cf?.latitude && cf?.longitude) q = `${cf.latitude},${cf.longitude}`;
        else return json({ error: { message: 'Cannot determine location' } }, 400, cors);
        personal = true;
      }

      const key = encodeURIComponent(env.WEATHER_API_KEY);
      if (path === '/forecast') {
        const days = Math.min(Math.max(parseInt(env.FORECAST_DAYS || '4', 10) || 4, 1), 14);
        upstreamUrl = `${WEATHER_API}/forecast.json?key=${key}&q=${encodeURIComponent(q)}&days=${days}&aqi=yes&alerts=yes&lang=pl`;
        ttl = 300;
      } else {
        upstreamUrl = `${WEATHER_API}/search.json?key=${key}&q=${encodeURIComponent(q)}`;
        ttl = 3600;
      }
      // The cache key never contains the API key.
      cacheId += '?q=' + encodeURIComponent(q.toLowerCase());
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
    const hit = personal ? undefined : await cache.match(cacheKey);
    if (hit) {
      return new Response(hit.body, { status: hit.status, headers: { 'Content-Type': JSON_CT, 'X-Cache': 'HIT', ...cors } });
    }

    let res: Response;
    try {
      res = await fetch(upstreamUrl, {
        headers: { Accept: 'application/json', 'User-Agent': 'MeteoRun-proxy/1.0' },
        signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      });
    } catch {
      return json({ error: { message: 'Upstream unavailable' } }, 502, cors);
    }

    const body = await res.text();
    if (res.status === 200 && !personal) {
      ctx.waitUntil(
        cache.put(
          cacheKey,
          new Response(body, { status: 200, headers: { 'Content-Type': JSON_CT, 'Cache-Control': `public, max-age=${ttl}` } })
        )
      );
    }
    const outHeaders: Record<string, string> = { 'Content-Type': JSON_CT, 'X-Cache': 'MISS', ...cors };
    if (personal) outHeaders['Cache-Control'] = 'private, no-store';
    return new Response(body, { status: res.status, headers: outHeaders });
  },
};
