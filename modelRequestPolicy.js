'use strict';

const MAX_MODEL_RETRY_AFTER_MS = 3000;
const DEFAULT_MODEL_RATE_LIMIT_RETRY_MS = 900;
const DEFAULT_MODEL_NO_ACCOUNT_RETRY_MS = 1200;

function parseRetryAfterMs(value, now = Date.now()) {
  const raw = String(value?.get?.('retry-after') || value?.['retry-after'] || value || '').trim();
  if (!raw) return null;

  if (/^\d+(?:\.\d+)?$/.test(raw)) {
    return Math.max(0, Math.round(Number(raw) * 1000));
  }

  const retryAt = Date.parse(raw);
  if (!Number.isFinite(retryAt)) return null;
  return Math.max(0, Math.round(retryAt - Number(now)));
}

function getModelRetryDelayMs({ status, retryAfter, body, attempt = 1, now = Date.now() } = {}) {
  if (Number(attempt) !== 1) return null;

  const code = Number(status);
  const message = String(body || '').toLowerCase();

  // A hard quota/billing failure will not recover by immediately repeating
  // the same billable generation request.
  if (/(insufficient[_ -]?quota|quota[_ -]?exceeded|billing|payment required|余额不足|额度不足|欠费|账户已停用)/i.test(message)) {
    return null;
  }

  let fallbackDelay = null;
  if (code === 429) {
    fallbackDelay = DEFAULT_MODEL_RATE_LIMIT_RETRY_MS;
  } else if (code === 503 && /(no available accounts?|no available channel|temporarily unavailable|服务繁忙|文本服务繁忙|overloaded)/i.test(message)) {
    fallbackDelay = DEFAULT_MODEL_NO_ACCOUNT_RETRY_MS;
  } else {
    return null;
  }

  const hintedDelay = parseRetryAfterMs(retryAfter, now);
  const delay = hintedDelay === null ? fallbackDelay : hintedDelay;
  if (delay > MAX_MODEL_RETRY_AFTER_MS) return null;
  return Math.max(250, delay);
}

function getModelRetryAfterMs({ status, retryAfter, body, now = Date.now() } = {}) {
  const hintedDelay = parseRetryAfterMs(retryAfter, now);
  if (hintedDelay !== null) return hintedDelay;

  const code = Number(status);
  const message = String(body || '').toLowerCase();
  if (code === 429) return DEFAULT_MODEL_RATE_LIMIT_RETRY_MS;
  if (code === 503 && /(no available accounts?|no available channel|temporarily unavailable|服务繁忙|文本服务繁忙|overloaded)/i.test(message)) {
    return DEFAULT_MODEL_NO_ACCOUNT_RETRY_MS;
  }
  return null;
}

module.exports = {
  MAX_MODEL_RETRY_AFTER_MS,
  DEFAULT_MODEL_RATE_LIMIT_RETRY_MS,
  DEFAULT_MODEL_NO_ACCOUNT_RETRY_MS,
  parseRetryAfterMs,
  getModelRetryDelayMs,
  getModelRetryAfterMs,
};
