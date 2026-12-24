import { createServer } from 'node:http';
import { Readable } from 'node:stream';

const PORT = Number(process.env.PORT || 10000);
const UPSTREAM_ORIGIN = 'https://ourhome-backend.onrender.com';
// Chat generation can legitimately take several minutes. Keep this relay open
// long enough to cover observed backend P99 waits plus retry/network overhead.
const UPSTREAM_TIMEOUT_MS = 300_000;
const ALLOWED_METHODS = new Set(['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE']);
const HOP_BY_HOP = new Set([
  'connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization',
  'te', 'trailer', 'transfer-encoding', 'upgrade', 'host', 'content-length',
]);

function corsHeaders(req) {
  const requested = String(req.headers['access-control-request-headers'] || '');
  const allowHeaders = new Set([
    'authorization', 'content-type', 'x-ourhome-request-id',
    'x-ourhome-local-replay', 'x-ourhome-cloud-recheck',
    ...requested.split(',').map(value => value.trim().toLowerCase()).filter(Boolean),
  ]);
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,HEAD,POST,PUT,PATCH,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': [...allowHeaders].join(', '),
    'Access-Control-Max-Age': '600',
    'Access-Control-Expose-Headers': 'X-OurHome-Request-Id,Retry-After',
    'Cache-Control': 'no-store',
    'Vary': 'Origin',
  };
}

function sendJson(req, res, status, payload) {
  const body = Buffer.from(JSON.stringify(payload));
  res.writeHead(status, {
    ...corsHeaders(req),
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': String(body.length),
  });
  res.end(body);
}

function upstreamPath(requestUrl) {
  const parsed = new URL(requestUrl, 'http://relay.local');
  if (parsed.pathname === '/api') return `/${parsed.search}`;
  if (!parsed.pathname.startsWith('/api/')) return null;
  return `${parsed.pathname.slice(4)}${parsed.search}`;
}

const server = createServer(async (req, res) => {
  const pathname = new URL(req.url || '/', 'http://relay.local').pathname;

  if (req.method === 'OPTIONS') {
    res.writeHead(204, corsHeaders(req));
    res.end();
    return;
  }

  // Platform liveness probe. API health checks are proxied via /api/health.
  if (pathname === '/health' && req.method === 'GET') {
    sendJson(req, res, 200, { ok: true, service: 'ourhome-network-relay' });
    return;
  }

  if (!ALLOWED_METHODS.has(req.method)) {
    sendJson(req, res, 405, { error: 'Method not allowed' });
    return;
  }

  const path = upstreamPath(req.url || '/');
  if (path === null) {
    sendJson(req, res, 404, { error: 'Not found' });
    return;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
  res.on('close', () => {
    if (!res.writableEnded) controller.abort();
  });

  try {
    const headers = new Headers();
    for (const [name, rawValue] of Object.entries(req.headers)) {
      const key = name.toLowerCase();
      if (HOP_BY_HOP.has(key) || rawValue === undefined) continue;
      const value = Array.isArray(rawValue) ? rawValue.join(', ') : String(rawValue);
      headers.set(key, value);
    }

    const hasBody = !['GET', 'HEAD'].includes(req.method);
    const upstream = await fetch(new URL(path, UPSTREAM_ORIGIN), {
      method: req.method,
      headers,
      body: hasBody ? Readable.toWeb(req) : undefined,
      duplex: hasBody ? 'half' : undefined,
      redirect: 'manual',
      signal: controller.signal,
    });

    const responseHeaders = { ...corsHeaders(req) };
    for (const [name, value] of upstream.headers.entries()) {
      const key = name.toLowerCase();
      if (HOP_BY_HOP.has(key) || key === 'content-length' || key === 'content-encoding') continue;
      responseHeaders[name] = value;
    }

    res.writeHead(upstream.status, responseHeaders);
    if (!upstream.body || req.method === 'HEAD') {
      res.end();
      return;
    }

    Readable.fromWeb(upstream.body).on('error', () => {
      if (!res.headersSent) sendJson(req, res, 502, { error: 'Upstream response failed' });
      else res.destroy();
    }).pipe(res);
  } catch (error) {
    if (res.destroyed) return;
    if (controller.signal.aborted) {
      sendJson(req, res, 504, { error: 'Upstream request timed out' });
    } else {
      sendJson(req, res, 502, { error: 'Upstream service unavailable' });
    }
  } finally {
    clearTimeout(timeout);
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`OurHome network relay listening on ${PORT}`);
});
