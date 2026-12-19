'use strict';

const DEFAULT_RATE_LIMIT_COOLDOWN_MS = 60_000;
const MAX_RATE_LIMIT_COOLDOWN_MS = 6 * 60 * 60 * 1000;

function isRetryableWeatherStatus(status) {
  const code = Number(status);
  return Number.isInteger(code) && code >= 500 && code <= 599;
}

function getWeatherRateLimitDelayMs(headers, now = Date.now()) {
  const raw = String(headers?.get?.('retry-after') || headers?.['retry-after'] || '').trim();
  if (!raw) return DEFAULT_RATE_LIMIT_COOLDOWN_MS;

  let delay = Number.NaN;
  if (/^\d+(?:\.\d+)?$/.test(raw)) {
    delay = Number(raw) * 1000;
  } else {
    const retryAt = Date.parse(raw);
    if (Number.isFinite(retryAt)) delay = retryAt - Number(now);
  }

  if (!Number.isFinite(delay)) return DEFAULT_RATE_LIMIT_COOLDOWN_MS;
  return Math.min(MAX_RATE_LIMIT_COOLDOWN_MS, Math.max(1000, Math.round(delay)));
}

module.exports = {
  DEFAULT_RATE_LIMIT_COOLDOWN_MS,
  MAX_RATE_LIMIT_COOLDOWN_MS,
  isRetryableWeatherStatus,
  getWeatherRateLimitDelayMs,
};
