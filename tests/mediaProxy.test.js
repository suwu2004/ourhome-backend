'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { Writable } = require('node:stream');
const { parseSignedUploadUrl, createMediaProxyHandler } = require('../mediaProxy');

const SUPABASE_URL = 'https://fhaafhjelthfiitoaqpz.supabase.co';
const SIGNED_URL = `${SUPABASE_URL}/storage/v1/object/sign/uploads/backgrounds/day.jpg?token=secret`;

class TestResponse extends Writable {
  constructor() {
    super();
    this.statusCode = 200;
    this.headers = {};
    this.chunks = [];
    this.payload = null;
  }
  _write(chunk, encoding, callback) {
    this.chunks.push(Buffer.from(chunk));
    callback();
  }
  status(code) {
    this.statusCode = code;
    return this;
  }
  set(name, value) {
    this.headers[name.toLowerCase()] = value;
    return this;
  }
  json(value) {
    this.payload = value;
    this.end();
    return this;
  }
  get body() {
    return Buffer.concat(this.chunks);
  }
}

function invoke(handler, url) {
  const req = { query: { url } };
  const res = new TestResponse();
  return new Promise((resolve, reject) => {
    res.on('finish', () => resolve(res));
    res.on('error', reject);
    Promise.resolve(handler(req, res)).catch(reject);
  });
}

test('only signed images from the configured private uploads bucket are accepted', () => {
  assert.equal(parseSignedUploadUrl(SIGNED_URL, { supabaseUrl: SUPABASE_URL }).pathname, '/storage/v1/object/sign/uploads/backgrounds/day.jpg');
  assert.equal(parseSignedUploadUrl(SIGNED_URL.replace('?token=secret', ''), { supabaseUrl: SUPABASE_URL }), null);
  assert.equal(parseSignedUploadUrl(SIGNED_URL.replace('/sign/uploads/', '/public/uploads/'), { supabaseUrl: SUPABASE_URL }), null);
  assert.equal(parseSignedUploadUrl(SIGNED_URL.replace(SUPABASE_URL, 'https://attacker.example'), { supabaseUrl: SUPABASE_URL }), null);
  assert.equal(parseSignedUploadUrl('http://fhaafhjelthfiitoaqpz.supabase.co/storage/v1/object/sign/uploads/a.jpg?token=x', { supabaseUrl: SUPABASE_URL }), null);
});

test('media proxy streams an image and applies private caching headers', async () => {
  const handler = createMediaProxyHandler({
    supabaseUrl: SUPABASE_URL,
    fetchImpl: async url => {
      assert.equal(url, SIGNED_URL);
      return new Response(Buffer.from('image-bytes'), {
        status: 200,
        headers: { 'Content-Type': 'image/jpeg', 'Content-Length': '11', ETag: '"abc"' },
      });
    },
  });
  const res = await invoke(handler, SIGNED_URL);
  assert.equal(res.statusCode, 200);
  assert.equal(res.headers['content-type'], 'image/jpeg');
  assert.equal(res.headers['cache-control'], 'private, max-age=900');
  assert.equal(res.headers.etag, '"abc"');
  assert.equal(res.body.toString(), 'image-bytes');
});

test('media proxy rejects non-image responses and oversized content', async () => {
  const notImage = createMediaProxyHandler({
    supabaseUrl: SUPABASE_URL,
    fetchImpl: async () => new Response('not an image', { headers: { 'Content-Type': 'text/plain' } }),
  });
  const badType = await invoke(notImage, SIGNED_URL);
  assert.equal(badType.statusCode, 415);

  const tooLarge = createMediaProxyHandler({
    supabaseUrl: SUPABASE_URL,
    maxBytes: 4,
    fetchImpl: async () => new Response(Buffer.from('12345'), {
      headers: { 'Content-Type': 'image/jpeg', 'Content-Length': '5' },
    }),
  });
  const large = await invoke(tooLarge, SIGNED_URL);
  assert.equal(large.statusCode, 413);
});

test('media proxy rejects arbitrary URLs before making an upstream request', async () => {
  let called = false;
  const handler = createMediaProxyHandler({
    supabaseUrl: SUPABASE_URL,
    fetchImpl: async () => { called = true; throw new Error('should not be called'); },
  });
  const res = await invoke(handler, 'https://example.com/private');
  assert.equal(res.statusCode, 400);
  assert.equal(called, false);
});
