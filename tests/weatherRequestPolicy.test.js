'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  DEFAULT_RATE_LIMIT_COOLDOWN_MS,
  MAX_RATE_LIMIT_COOLDOWN_MS,
  isRetryableWeatherStatus,
  getWeatherRateLimitDelayMs,
} = require('../weatherRequestPolicy');

test('weather rate limits are not immediately retried but temporary upstream failures are', () => {
  assert.equal(isRetryableWeatherStatus(429), false);
  assert.equal(isRetryableWeatherStatus(503), true);
  assert.equal(isRetryableWeatherStatus(500), true);
  assert.equal(isRetryableWeatherStatus(401), false);
  assert.equal(isRetryableWeatherStatus(404), false);
});

test('weather Retry-After seconds are converted to milliseconds and bounded', () => {
  assert.equal(getWeatherRateLimitDelayMs({ get: () => '45' }, 1_000), 45_000);
  assert.equal(getWeatherRateLimitDelayMs({ get: () => '0' }, 1_000), 1_000);
  assert.equal(getWeatherRateLimitDelayMs({ get: () => '999999' }, 1_000), MAX_RATE_LIMIT_COOLDOWN_MS);
});

test('weather Retry-After HTTP dates are parsed relative to the current time', () => {
  const now = Date.UTC(2026, 11, 19, 12, 0, 0);
  const after = new Date(now + 30_000).toUTCString();
  assert.equal(getWeatherRateLimitDelayMs({ get: () => after }, now), 30_000);
});

test('invalid or absent Retry-After falls back to a one-minute cooldown', () => {
  assert.equal(getWeatherRateLimitDelayMs({ get: () => 'not-a-date' }), DEFAULT_RATE_LIMIT_COOLDOWN_MS);
  assert.equal(getWeatherRateLimitDelayMs({ get: () => null }), DEFAULT_RATE_LIMIT_COOLDOWN_MS);
});
