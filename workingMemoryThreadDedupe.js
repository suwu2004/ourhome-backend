'use strict';

const { WORKING_MEMORY_WINDOW_HOURS } = require('./memoryJournalPolicy');

const THREAD_WINDOW_MS = 90 * 60 * 1000;
const EXACT_THREAD_WINDOW_MS = WORKING_MEMORY_WINDOW_HOURS * 60 * 60 * 1000;
const RECENT_THREAD_LIMIT = 48;

const GENERIC_TOPIC_BIGRAMS = new Set([
  '叶檀', '陆泽', '今天', '现在', '晚上', '继续', '回应', '确认', '表达', '互动', '情感',
  '主动', '具体', '进行', '已经', '这个', '自己', '两人', '话题', '等待', '要求', '承诺',
  '真实', '明确', '设定', '角色', '中的', '框架', '情况', '状态', '问题', '需要',
]);

function normalizeMemoryText(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}]+/gu, '')
    .trim();
}

function ngrams(value, size) {
  const normalized = normalizeMemoryText(value);
  if (normalized.length < size) return new Set();
  const output = new Set();
  for (let index = 0; index <= normalized.length - size; index += 1) {
    const gram = normalized.slice(index, index + size);
    if (gram.includes('叶檀') || gram.includes('陆泽')) continue;
    if (size === 2 && GENERIC_TOPIC_BIGRAMS.has(gram)) continue;
    output.add(gram);
  }
  return output;
}

function intersectionSize(left, right) {
  if (!left.size || !right.size) return 0;
  let count = 0;
  const [small, large] = left.size <= right.size ? [left, right] : [right, left];
  for (const value of small) if (large.has(value)) count += 1;
  return count;
}

function timestampOf(mark) {
  const value = mark?.updated_at || mark?.created_at;
  const parsed = Date.parse(value || '');
  return Number.isFinite(parsed) ? parsed : 0;
}

function sameSession(candidate, existing) {
  const left = String(candidate?.session_id || '').trim();
  const right = String(existing?.session_id || '').trim();
  return Boolean(left && right && left === right);
}

function previousMessageIds(mark) {
  const metadata = mark?.metadata && typeof mark.metadata === 'object' ? mark.metadata : {};
  return [
    mark?.message_id,
    metadata.first_message_id,
    metadata.last_message_id,
    ...(Array.isArray(metadata.merged_message_ids) ? metadata.merged_message_ids : []),
  ].map(value => String(value || '').trim()).filter(Boolean);
}

function numericMessageId(value) {
  const text = String(value || '').trim();
  if (!/^\d+$/.test(text)) return null;
  try {
    return BigInt(text);
  } catch {
    return null;
  }
}

function isOlderSource(candidate, existing) {
  const candidateId = numericMessageId(candidate?.message_id);
  const metadata = existing?.metadata && typeof existing.metadata === 'object' ? existing.metadata : {};
  const existingId = numericMessageId(metadata.last_message_id || existing?.message_id);
  return candidateId !== null && existingId !== null && candidateId < existingId;
}

function workingMemoryThreadMatch(candidate, existing, now = Date.now()) {
  if (!candidate || !existing) return null;
  if (!['active', 'continued'].includes(String(existing.status || 'active'))) return null;

  const candidateMessageId = String(candidate.message_id || '').trim();
  if (candidateMessageId && previousMessageIds(existing).includes(candidateMessageId)) {
    return 'same-source';
  }

  const candidateSummary = normalizeMemoryText(candidate.summary);
  const existingSummary = normalizeMemoryText(existing.summary);
  if (candidateSummary && candidateSummary === existingSummary) return 'exact-summary';

  const existingAt = timestampOf(existing);
  if (!existingAt) return null;
  const age = Math.abs(now - existingAt);
  if (age > EXACT_THREAD_WINDOW_MS) return null;

  // A real follow-up should keep updating the same working note even if the user
  // opened a new Chat session. Exact stable topic continuity is safe across sessions
  // inside the working-memory window; fuzzy similarity is intentionally not.
  const candidateTopic = normalizeMemoryText(candidate.topic);
  const existingTopic = normalizeMemoryText(existing.topic);
  if (candidateTopic.length >= 4 && candidateTopic === existingTopic) {
    return sameSession(candidate, existing) ? 'same-topic' : 'same-topic-cross-session';
  }

  // Fuzzy overlap remains session-local and short-lived so unrelated recurring
  // subjects are not accidentally collapsed together.
  if (!sameSession(candidate, existing) || age > THREAD_WINDOW_MS) return null;

  const topicOverlap = intersectionSize(ngrams(candidate.topic, 2), ngrams(existing.topic, 2));
  const candidateCombined = `${candidate.topic || ''}\n${candidate.summary || ''}`;
  const existingCombined = `${existing.topic || ''}\n${existing.summary || ''}`;
  const phraseOverlap = intersectionSize(ngrams(candidateCombined, 4), ngrams(existingCombined, 4));
  const detailOverlap = intersectionSize(ngrams(candidateCombined, 2), ngrams(existingCombined, 2));

  if (phraseOverlap >= 3) return 'rolling-phrase';
  if (phraseOverlap >= 1 && topicOverlap >= 2) return 'rolling-topic';
  if (topicOverlap >= 1 && detailOverlap >= 7) return 'rolling-details';
  return null;
}

function findWorkingMemoryThreadMatch(candidate, recentMarks = [], now = Date.now()) {
  const sorted = [...recentMarks].sort((left, right) => timestampOf(right) - timestampOf(left));
  for (const row of sorted) {
    const reason = workingMemoryThreadMatch(candidate, row, now);
    if (reason) return { row, reason };
  }
  return null;
}

function uniqueStrings(values, limit = 12) {
  const output = [];
  for (const value of values) {
    const text = String(value || '').trim();
    if (!text || output.includes(text)) continue;
    output.push(text);
  }
  return output.slice(-limit);
}

const MEMORY_VERSION_HISTORY_LIMIT = 8;

function memoryVersionSnapshot(mark) {
  const summary = String(mark?.summary || '').replace(/\s+/g, ' ').trim().slice(0, 620);
  if (!summary) return null;
  const metadata = mark?.metadata && typeof mark.metadata === 'object' ? mark.metadata : {};
  return {
    message_id: String(mark?.message_id || metadata.last_message_id || '').trim() || null,
    assistant_message_id: String(metadata.assistant_message_id || '').trim() || null,
    session_id: String(mark?.session_id || '').trim() || null,
    topic: String(mark?.topic || '').replace(/\s+/g, ' ').trim().slice(0, 80) || null,
    summary,
    event_chain: mark?.metadata?.event_chain && typeof mark.metadata.event_chain === 'object'
      ? Object.fromEntries(Object.entries(mark.metadata.event_chain)
        .filter(([key, value]) => ['trigger', 'context', 'user_action', 'assistant_action', 'outcome', 'next_step'].includes(key) && String(value || '').trim())
        .map(([key, value]) => [key, String(value).replace(/\s+/g, ' ').trim().slice(0, 180)]))
      : null,
    recorded_at: String(mark?.updated_at || mark?.created_at || '').trim() || null,
  };
}

function appendMemoryVersion(history, mark) {
  const versions = (Array.isArray(history) ? history : [])
    .filter(version => version && typeof version.summary === 'string' && version.summary.trim())
    .slice(-MEMORY_VERSION_HISTORY_LIMIT);
  const snapshot = memoryVersionSnapshot(mark);
  if (!snapshot) return versions;

  const duplicate = versions.some(version => {
    if (snapshot.message_id && version.message_id) {
      return String(version.message_id) === snapshot.message_id;
    }
    return String(version.summary || '').trim() === snapshot.summary
      && String(version.recorded_at || '') === String(snapshot.recorded_at || '');
  });
  return duplicate ? versions : [...versions, snapshot].slice(-MEMORY_VERSION_HISTORY_LIMIT);
}

function mergeWorkingMemoryThread(existing, candidate, { reason = 'rolling', now = new Date() } = {}) {
  const metadata = existing?.metadata && typeof existing.metadata === 'object' ? existing.metadata : {};
  const candidateMetadata = candidate?.metadata && typeof candidate.metadata === 'object' ? candidate.metadata : {};
  const sameSource = reason === 'same-source';
  const staleSource = isOlderSource(candidate, existing);
  const firstMessageId = String(metadata.first_message_id || existing?.message_id || candidate?.message_id || '').trim() || null;
  const newestMessageId = staleSource
    ? String(metadata.last_message_id || existing?.message_id || '').trim() || null
    : String(candidate?.message_id || metadata.last_message_id || existing?.message_id || '').trim() || null;
  const mergedMessageIds = uniqueStrings([
    ...(Array.isArray(metadata.merged_message_ids) ? metadata.merged_message_ids : []),
    existing?.message_id,
    candidate?.message_id,
  ]);
  const mergedTurnCount = Math.max(1, Number(metadata.merged_turn_count) || 1) + (sameSource ? 0 : 1);
  const useCandidateState = !staleSource;
  // Keep the summary that would otherwise be overwritten (or a late-arriving
  // older source) as a bounded, source-linked version inside this same memory row.
  const memoryVersions = sameSource
    ? (Array.isArray(metadata.memory_versions) ? metadata.memory_versions.slice(-MEMORY_VERSION_HISTORY_LIMIT) : [])
    : appendMemoryVersion(metadata.memory_versions, staleSource ? candidate : existing);

  return {
    message_id: newestMessageId,
    session_id: (useCandidateState ? candidate?.session_id : existing?.session_id) || existing?.session_id || candidate?.session_id || null,
    role: (useCandidateState ? candidate?.role : existing?.role) || 'user',
    mark_date: (useCandidateState ? candidate?.mark_date : existing?.mark_date) || existing?.mark_date || candidate?.mark_date,
    topic: (useCandidateState ? candidate?.topic : existing?.topic) || existing?.topic || candidate?.topic || null,
    emotion: (useCandidateState ? candidate?.emotion : existing?.emotion) || existing?.emotion || candidate?.emotion || null,
    summary: (useCandidateState ? candidate?.summary : existing?.summary) || existing?.summary || candidate?.summary || null,
    tags: uniqueStrings([
      ...(Array.isArray(existing?.tags) ? existing.tags : []),
      ...(Array.isArray(candidate?.tags) ? candidate.tags : []),
    ], 8),
    importance: Math.max(Number(existing?.importance) || 1, Number(candidate?.importance) || 1),
    should_continue: useCandidateState ? Boolean(candidate?.should_continue) : Boolean(existing?.should_continue),
    should_remember: Boolean(existing?.should_remember || candidate?.should_remember),
    status: 'active',
    reinforcement_count: Math.max(0, Number(existing?.reinforcement_count) || 0) + (sameSource ? 0 : 1),
    updated_at: (now instanceof Date ? now : new Date(now)).toISOString(),
    metadata: {
      ...metadata,
      ...(useCandidateState ? candidateMetadata : {}),
      memory_versions: memoryVersions,
      working_memory_rollup: 'rolling-thread-v3-cross-session',
      merge_reason: staleSource ? `${reason}:stale-source` : reason,
      first_message_id: firstMessageId,
      last_message_id: newestMessageId,
      merged_message_ids: mergedMessageIds,
      merged_turn_count: mergedTurnCount,
    },
  };
}

module.exports = {
  THREAD_WINDOW_MS,
  MEMORY_VERSION_HISTORY_LIMIT,
  EXACT_THREAD_WINDOW_MS,
  RECENT_THREAD_LIMIT,
  normalizeMemoryText,
  workingMemoryThreadMatch,
  findWorkingMemoryThreadMatch,
  mergeWorkingMemoryThread,
};
