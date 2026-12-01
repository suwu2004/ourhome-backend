'use strict';

const DEFAULT_SOURCE_HISTORY_LIMIT = 20;

function normalizeSourceId(value) {
  const id = String(value ?? '').trim();
  return id ? id.slice(0, 160) : '';
}

function sourceMessageIds(metadata) {
  const values = Array.isArray(metadata?.source_message_ids) ? metadata.source_message_ids : [];
  return [...new Set(values.map(normalizeSourceId).filter(Boolean))];
}

function hasSourceMessageId(metadata, sourceId, fallbackSourceId = null) {
  const id = normalizeSourceId(sourceId);
  if (!id) return false;
  return sourceMessageIds(metadata).includes(id)
    || normalizeSourceId(fallbackSourceId) === id;
}

function appendSourceMessageId(metadata, sourceId, limit = DEFAULT_SOURCE_HISTORY_LIMIT) {
  const id = normalizeSourceId(sourceId);
  const current = sourceMessageIds(metadata);
  if (!id || current.includes(id)) return current.slice(-Math.max(1, limit));
  const max = Math.max(1, Math.min(100, Math.round(Number(limit) || DEFAULT_SOURCE_HISTORY_LIMIT)));
  return [...current, id].slice(-max);
}

function withSourceMessageId(metadata, sourceId, limit = DEFAULT_SOURCE_HISTORY_LIMIT) {
  const base = metadata && typeof metadata === 'object' && !Array.isArray(metadata)
    ? { ...metadata }
    : {};
  const ids = appendSourceMessageId(base, sourceId, limit);
  if (ids.length) base.source_message_ids = ids;
  return base;
}

module.exports = {
  DEFAULT_SOURCE_HISTORY_LIMIT,
  normalizeSourceId,
  sourceMessageIds,
  hasSourceMessageId,
  appendSourceMessageId,
  withSourceMessageId,
};
