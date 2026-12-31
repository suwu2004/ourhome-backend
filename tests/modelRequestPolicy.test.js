'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  MAX_MODEL_RETRY_AFTER_MS,
  DEFAULT_MODEL_RATE_LIMIT_RETRY_MS,
  DEFAULT_MODEL_NO_ACCOUNT_RETRY_MS,
  parseRetryAfterMs,
  getModelRetryDelayMs,
  getModelRetryAfterMs,
} = require('../modelRequestPolicy');

test('rate-limited model requests get one short bounded retry', () => {
  assert.equal(
    getModelRetryDelayMs({ status: 429, body: '文本服务繁忙，请稍后重试', attempt: 1 }),
    DEFAULT_MODEL_RATE_LIMIT_RETRY_MS,
  );
  assert.equal(
    getModelRetryDelayMs({ status: 429, retryAfter: '1.5', attempt: 1 }),
    1500,
  );
  assert.equal(getModelRetryDelayMs({ status: 429, attempt: 2 }), null);
});

test('Retry-After values beyond the short retry window are respected, not shortened', () => {
  assert.equal(
    getModelRetryDelayMs({ status: 429, retryAfter: String((MAX_MODEL_RETRY_AFTER_MS + 1) / 1000), attempt: 1 }),
    null,
  );
  assert.equal(
    getModelRetryAfterMs({ status: 429, retryAfter: '8' }),
    8000,
  );
});

test('temporary account-pool exhaustion gets one bounded retry', () => {
  assert.equal(
    getModelRetryDelayMs({ status: 503, body: 'No available accounts', attempt: 1 }),
    DEFAULT_MODEL_NO_ACCOUNT_RETRY_MS,
  );
  assert.equal(
    getModelRetryDelayMs({ status: 503, retryAfter: '2', body: 'No available accounts', attempt: 1 }),
    2000,
  );
  assert.equal(
    getModelRetryDelayMs({ status: 503, body: 'No available channel', attempt: 1 }),
    null,
  );
});

test('hard quota and billing failures are never retried', () => {
  assert.equal(
    getModelRetryDelayMs({ status: 429, body: 'insufficient_quota', attempt: 1 }),
    null,
  );
  assert.equal(
    getModelRetryDelayMs({ status: 429, body: 'billing balance exhausted', attempt: 1 }),
    null,
  );
});

test('ambiguous gateway failures and network errors are not retried to avoid duplicate generation charges', () => {
  assert.equal(getModelRetryDelayMs({ status: 502, body: 'bad gateway', attempt: 1 }), null);
  assert.equal(getModelRetryDelayMs({ status: 504, body: 'gateway timeout', attempt: 1 }), null);
  assert.equal(getModelRetryDelayMs({ status: 401, body: 'unauthorized', attempt: 1 }), null);
  assert.equal(getModelRetryDelayMs({ status: undefined, body: 'fetch failed', attempt: 1 }), null);
});

test('Retry-After supports seconds and HTTP dates', () => {
  const now = Date.UTC(2026, 11, 31, 12, 0, 0);
  assert.equal(parseRetryAfterMs('2.5', now), 2500);
  assert.equal(parseRetryAfterMs(new Date(now + 30_000).toUTCString(), now), 30_000);
  assert.equal(parseRetryAfterMs('not-a-date', now), null);
  assert.equal(parseRetryAfterMs('', now), null);
});
