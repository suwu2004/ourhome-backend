'use strict';

function safeLabel(value, fallback = 'unknown', maxLength = 80) {
  const normalized = String(value ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9_.:-]/g, '_')
    .slice(0, maxLength);
  return normalized || fallback;
}

function safeInteger(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(0, Math.floor(number)) : fallback;
}

// These diagnostics intentionally accept only operational metadata. Never pass
// tool arguments, message text, model output, or raw tool results to this module.
function formatModelRoundEvent({
  requestId,
  purpose,
  phase,
  round,
  stopReason,
  toolCount,
} = {}) {
  return [
    '[model:round]',
    `request_id=${safeLabel(requestId, 'background', 120)}`,
    `purpose=${safeLabel(purpose, 'unspecified', 60)}`,
    `phase=${phase === 'continuation' ? 'continuation' : 'initial'}`,
    `round=${safeInteger(round)}`,
    `stop_reason=${safeLabel(stopReason, 'unknown', 32)}`,
    `tool_count=${safeInteger(toolCount)}`,
  ].join(' ');
}

function formatToolExecutionEvent({
  requestId,
  purpose,
  round,
  index,
  toolName,
  transport,
  outcome,
  durationMs,
} = {}) {
  return [
    '[model:tool]',
    `request_id=${safeLabel(requestId, 'background', 120)}`,
    `purpose=${safeLabel(purpose, 'unspecified', 60)}`,
    `round=${safeInteger(round)}`,
    `index=${safeInteger(index)}`,
    `name=${safeLabel(toolName, 'unknown', 100)}`,
    `transport=${transport === 'native' ? 'native' : 'text'}`,
    `outcome=${outcome === 'failure' ? 'failure' : 'success'}`,
    `duration_ms=${safeInteger(durationMs)}`,
  ].join(' ');
}

function formatToolTransportFallbackEvent({ requestId, purpose, model } = {}) {
  return [
    '[model:tool-transport-fallback]',
    `request_id=${safeLabel(requestId, 'background', 120)}`,
    `purpose=${safeLabel(purpose, 'unspecified', 60)}`,
    `model=${safeLabel(model, 'unknown', 100)}`,
    'from=native',
    'to=text',
  ].join(' ');
}

module.exports = {
  formatModelRoundEvent,
  formatToolExecutionEvent,
  formatToolTransportFallbackEvent,
};
