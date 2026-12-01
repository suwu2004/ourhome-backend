'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  formatModelRoundEvent,
  formatToolExecutionEvent,
  formatToolTransportFallbackEvent,
} = require('../modelCallDiagnostics');

test('model round log contains only request metadata and tool count', () => {
  const line = formatModelRoundEvent({
    requestId: '123e4567-e89b-12d3-a456-426614174000',
    purpose: 'chat',
    phase: 'continuation',
    round: 1,
    stopReason: 'end_turn',
    toolCount: 0,
    messages: 'private chat content',
  });
  assert.match(line, /request_id=123e4567-e89b-12d3-a456-426614174000/);
  assert.match(line, /phase=continuation round=1 stop_reason=end_turn tool_count=0/);
  assert.doesNotMatch(line, /private chat content|messages=/);
});

test('tool execution log identifies tool, round, transport, outcome and duration without payloads', () => {
  const line = formatToolExecutionEvent({
    requestId: 'req-123',
    purpose: 'chat',
    round: 2,
    index: 1,
    toolName: 'write_whisper',
    transport: 'native',
    outcome: 'failure',
    durationMs: 37,
    input: { content: 'private letter text' },
    result: { error: 'private provider response' },
  });
  assert.match(line, /name=write_whisper/);
  assert.match(line, /round=2 index=1 name=write_whisper transport=native outcome=failure duration_ms=37/);
  assert.doesNotMatch(line, /private letter text|private provider response|content=|result=/);
});

test('tool transport fallback log makes compatibility retries distinguishable', () => {
  const line = formatToolTransportFallbackEvent({
    requestId: 'req-456',
    purpose: 'chat',
    model: 'claude-opus-4-5',
    error: 'provider rejection with private details',
  });
  assert.match(line, /from=native to=text/);
  assert.doesNotMatch(line, /private details|error=/);
});

test('diagnostic labels are sanitized and bounded', () => {
  const line = formatToolExecutionEvent({
    requestId: 'id with spaces',
    toolName: 'bad name\nwith content',
    purpose: 'chat task',
    durationMs: -1,
  });
  assert.match(line, /request_id=id_with_spaces/);
  assert.match(line, /purpose=chat_task/);
  assert.match(line, /name=bad_name_with_content/);
  assert.match(line, /duration_ms=0/);
});
