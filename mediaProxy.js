'use strict';

const { Readable, Transform } = require('node:stream');

const DEFAULT_BUCKET = 'uploads';
const DEFAULT_MAX_BYTES = 12 * 1024 * 1024;
const DEFAULT_TIMEOUT_MS = 15_000;

function parseSignedUploadUrl(value, { supabaseUrl, bucket = DEFAULT_BUCKET } = {}) {
  if (typeof value !== 'string' || value.length > 8192 || !supabaseUrl) return null;
  try {
    const source = new URL(value);
    const expectedOrigin = new URL(supabaseUrl).origin;
    const prefix = `/storage/v1/object/sign/${bucket}/`;
    if (
      source.protocol !== 'https:'
      || source.origin !== expectedOrigin
      || source.username
      || source.password
      || !source.pathname.startsWith(prefix)
      || !source.pathname.slice(prefix.length)
      || !source.searchParams.has('token')
    ) return null;
    return source;
  } catch {
    return null;
  }
}

function createMediaProxyHandler({
  supabaseUrl = process.env.SUPABASE_URL,
  bucket = DEFAULT_BUCKET,
  maxBytes = DEFAULT_MAX_BYTES,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  fetchImpl = globalThis.fetch,
} = {}) {
  return async function mediaProxyHandler(req, res) {
    const source = parseSignedUploadUrl(req.query?.url, { supabaseUrl, bucket });
    if (!source) return res.status(400).json({ error: '图片地址无效' });
    if (typeof fetchImpl !== 'function') return res.status(503).json({ error: '图片服务暂不可用' });

    let upstream;
    try {
      upstream = await fetchImpl(source.toString(), {
        method: 'GET',
        headers: { Accept: 'image/avif,image/webp,image/png,image/jpeg,image/gif' },
        redirect: 'manual',
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      return res.status(502).json({ error: '图片暂时无法读取' });
    }

    if (upstream.status >= 300 && upstream.status < 400) {
      upstream.body?.cancel?.().catch(() => {});
      return res.status(502).json({ error: '图片服务返回了无效跳转' });
    }
    if (!upstream.ok) {
      upstream.body?.cancel?.().catch(() => {});
      return res.status(upstream.status === 404 ? 404 : 502).json({ error: '图片暂时无法读取' });
    }

    const contentType = String(upstream.headers.get('content-type') || '').toLowerCase();
    if (!contentType.startsWith('image/')) {
      upstream.body?.cancel?.().catch(() => {});
      return res.status(415).json({ error: '目标资源不是图片' });
    }

    const declaredLength = Number(upstream.headers.get('content-length') || 0);
    if (declaredLength > maxBytes) {
      upstream.body?.cancel?.().catch(() => {});
      return res.status(413).json({ error: '图片文件过大' });
    }

    res.status(200);
    res.set('Content-Type', contentType);
    res.set('Cache-Control', 'private, max-age=900');
    res.set('X-Content-Type-Options', 'nosniff');
    if (declaredLength > 0) res.set('Content-Length', String(declaredLength));
    const etag = upstream.headers.get('etag');
    if (etag) res.set('ETag', etag);
    const lastModified = upstream.headers.get('last-modified');
    if (lastModified) res.set('Last-Modified', lastModified);

    if (!upstream.body) {
      const body = Buffer.from(await upstream.arrayBuffer());
      if (body.length > maxBytes) return res.status(413).end();
      return res.end(body);
    }

    let received = 0;
    const limiter = new Transform({
      transform(chunk, encoding, callback) {
        received += chunk.length;
        if (received > maxBytes) {
          const error = new Error('media proxy size limit exceeded');
          error.code = 'MEDIA_PROXY_TOO_LARGE';
          callback(error);
          return;
        }
        callback(null, chunk);
      },
    });
    const body = Readable.fromWeb(upstream.body);
    limiter.on('error', error => {
      body.destroy();
      if (error.code === 'MEDIA_PROXY_TOO_LARGE' && !res.headersSent) {
        res.status(413).end();
      } else if (!res.destroyed) {
        res.destroy(error);
      }
    });
    body.on('error', error => {
      if (!res.headersSent) res.status(502).end();
      else if (!res.destroyed) res.destroy(error);
    });
    body.pipe(limiter).pipe(res);
    return undefined;
  };
}

module.exports = {
  DEFAULT_BUCKET,
  DEFAULT_MAX_BYTES,
  DEFAULT_TIMEOUT_MS,
  parseSignedUploadUrl,
  createMediaProxyHandler,
};
