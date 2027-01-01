'use strict';

const { stripThinkingMarkup } = require('./thinkingSupport');
const { stripTextToolMarkup, parseTextToolCalls } = require('./modelCompatibility');

const PRIVATE_THINKING_MARKUP = /<(?:thinking_summary|reasoning_summary|thinking|think|analysis)\b|<\/(?:thinking_summary|reasoning_summary|thinking|think|analysis)\s*>|[\[［【]\s*(?:思考摘要|思考链|思考过程|思考记录|可见思考|想了想|thinking|reasoning|analysis)\s*[:：]|【(?:思考摘要|思考记录|思考轨迹|思考链|思考过程)(?:开始|结束)】/i;
const TOOL_PROTOCOL_MARKUP = /<\/?ourhome_tool(?:_result)?\s*>/i;

function sanitizeCandidate(value) {
  if (typeof value !== 'string') return '';
  const raw = value.trim();
  if (!raw) return '';

  const cleaned = stripTextToolMarkup(stripThinkingMarkup(raw)).trim();
  if (cleaned) return cleaned;

  // Do not leak marked reasoning or tool transport when the sanitizer removes
  // the complete block. Plain text from a compatible relay should not vanish
  // merely because an upstream wrapper produced an unexpected text shape.
  if (PRIVATE_THINKING_MARKUP.test(raw) || TOOL_PROTOCOL_MARKUP.test(raw)) return '';
  return raw;
}

function collectTextCandidates(result) {
  const candidates = [];
  const add = value => {
    if (typeof value === 'string' && value.trim()) candidates.push(value);
    else if (Array.isArray(value)) {
      for (const item of value) {
        if (typeof item === 'string') add(item);
        else if (item && typeof item === 'object') {
          if (typeof item.text === 'string' && (!item.type || ['text', 'output_text'].includes(item.type))) add(item.text);
          else if (typeof item.content === 'string' && ['text', 'output_text'].includes(item.type)) add(item.content);
        }
      }
    } else if (value && typeof value === 'object') {
      if (typeof value.text === 'string') add(value.text);
      else if (typeof value.content === 'string') add(value.content);
    }
  };

  if (Array.isArray(result?.content)) {
    for (const block of result.content) {
      if (block?.type === 'text' || block?.type === 'output_text') add(block.text ?? block.content);
    }
  } else {
    add(result?.content);
  }
  add(result?.message?.content);

  for (const choice of Array.isArray(result?.choices) ? result.choices : []) {
    add(choice?.message?.content);
    add(choice?.delta?.content);
    add(choice?.text);
  }
  for (const item of Array.isArray(result?.output) ? result.output : []) {
    if (item?.type === 'message') add(item.content);
    else if (item?.type === 'output_text') add(item.text);
  }
  return candidates;
}

function extractVisibleModelText(result) {
  return collectTextCandidates(result)
    .map(sanitizeCandidate)
    .filter(Boolean)
    .join('\n')
    .trim();
}

function hasModelOutput(result) {
  if (extractVisibleModelText(result)) return true;
  const blocks = Array.isArray(result?.content) ? result.content : [];
  if (blocks.some(block => block?.type === 'tool_use')) return true;
  try {
    return parseTextToolCalls(result).length > 0;
  } catch {
    return false;
  }
}

function getModelOutputDiagnostics(result) {
  const candidates = collectTextCandidates(result);
  const rawTextChars = candidates.reduce((sum, value) => sum + value.length, 0);
  const visibleTextChars = extractVisibleModelText(result).length;
  const blocks = Array.isArray(result?.content) ? result.content : [];
  let textToolCount = 0;
  try { textToolCount = parseTextToolCalls(result).length; } catch {}
  return {
    textBlockCount: candidates.length,
    rawTextChars,
    visibleTextChars,
    nativeToolCount: blocks.filter(block => block?.type === 'tool_use').length,
    textToolCount,
    hasPrivateThinkingMarkup: candidates.some(value => PRIVATE_THINKING_MARKUP.test(value)),
    hasToolProtocolMarkup: candidates.some(value => TOOL_PROTOCOL_MARKUP.test(value)),
  };
}

module.exports = {
  collectTextCandidates,
  extractVisibleModelText,
  hasModelOutput,
  getModelOutputDiagnostics,
};
