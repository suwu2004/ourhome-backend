'use strict';

const { selectRecentHistory } = require('./chatContextWindow');

const MAX_CONTEXT_ROUNDS = 500;
const DEFAULT_CONTEXT_ROUNDS = 48;
// Keep a wider cheap candidate window than the final prompt slice. A busy day can
// easily push a recent-life fact beyond the normal 48-round window.
const RECENT_LIFE_CANDIDATE_MESSAGES = 320;
const MESSAGE_COLUMNS = 'id, role, content, attachment_url, attachment_type, attachment_name, attachment_summary, reasoning_content, input_tokens, output_tokens, created_at';

function normalizeContextRounds(value, fallback = DEFAULT_CONTEXT_ROUNDS) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return Math.min(MAX_CONTEXT_ROUNDS, parsed);
}

function recentHistoryCandidateLimit({ maxRounds, extraRows = 0 } = {}) {
  const rounds = normalizeContextRounds(maxRounds);
  const extra = Math.max(0, Math.min(8, Number.parseInt(extraRows, 10) || 0));
  return Math.max(rounds * 2 + extra, RECENT_LIFE_CANDIDATE_MESSAGES);
}

// A single Chat request can need the same candidate window for both the
// visible prompt and the rolling context ledger. Share the in-flight/completed
// query only within that Express request; never share rows across users/requests.
const requestHistoryCache = new WeakMap();

async function queryVisibleHistoryCandidates(supabase, sessionId, columns, limit) {
  const { data, error } = await supabase.from('messages')
    .select(columns)
    .eq('session_id', sessionId)
    .eq('visible', true)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return [...(data || [])].reverse();
}

async function loadVisibleHistoryCandidates(supabase, sessionId, options = {}) {
  if (!supabase || !sessionId) return [];
  const limit = recentHistoryCandidateLimit(options);
  const request = options.request;
  const canShare = request && (typeof request === 'object' || typeof request === 'function');

  if (!canShare) {
    return queryVisibleHistoryCandidates(
      supabase,
      sessionId,
      String(options.columns || MESSAGE_COLUMNS),
      limit,
    );
  }

  let requestCache = requestHistoryCache.get(request);
  if (!requestCache) {
    requestCache = new Map();
    requestHistoryCache.set(request, requestCache);
  }

  const cacheKey = String(sessionId) + ':' + limit;
  const existing = requestCache.get(cacheKey);
  if (existing) return existing;

  // Use the full prompt-facing projection so both consumers receive the fields
  // they need even if the ledger originally requested a narrower column list.
  const pending = queryVisibleHistoryCandidates(supabase, sessionId, MESSAGE_COLUMNS, limit);
  requestCache.set(cacheKey, pending);
  try {
    return await pending;
  } catch (error) {
    if (requestCache.get(cacheKey) === pending) requestCache.delete(cacheKey);
    if (!requestCache.size) requestHistoryCache.delete(request);
    throw error;
  }
}

// There must be exactly one place that owns the final history budget. Keeping the
// recent-life protection inside selectRecentHistory prevents a second merge pass
// from shrinking the normal context and then shrinking it again.
function mergeRecentLifeHistory(history, options = {}) {
  return selectRecentHistory(history, options);
}

async function loadRecentVisibleHistory(supabase, sessionId, options = {}) {
  const candidates = await loadVisibleHistoryCandidates(supabase, sessionId, options);
  return mergeRecentLifeHistory(candidates, options);
}

module.exports = {
  MAX_CONTEXT_ROUNDS,
  DEFAULT_CONTEXT_ROUNDS,
  MESSAGE_COLUMNS,
  normalizeContextRounds,
  recentHistoryCandidateLimit,
  loadVisibleHistoryCandidates,
  loadRecentVisibleHistory,
  mergeRecentLifeHistory,
};