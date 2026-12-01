'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const {
  sourceMessageIds,
  hasSourceMessageId,
  appendSourceMessageId,
  withSourceMessageId,
} = require('../memoryProvenance');

test('source message IDs are normalized and deduplicated', () => {
  const metadata = { source_message_ids: [' 100 ', '100', null, '101'] };
  assert.deepEqual(sourceMessageIds(metadata), ['100', '101']);
  assert.equal(hasSourceMessageId(metadata, '100'), true);
  assert.equal(hasSourceMessageId(metadata, '099'), false);
});

test('the legacy latest source_id is honored when old metadata has no source list', () => {
  assert.equal(hasSourceMessageId({}, 'message-1', 'message-1'), true);
  assert.equal(hasSourceMessageId({}, 'message-2', 'message-1'), false);
});

test('retries of earlier source messages do not add a duplicate confirmation source', () => {
  const metadata = { source_message_ids: ['m1', 'm2', 'm3'] };
  assert.deepEqual(appendSourceMessageId(metadata, 'm1'), ['m1', 'm2', 'm3']);
  assert.deepEqual(appendSourceMessageId(metadata, 'm4'), ['m1', 'm2', 'm3', 'm4']);
});

test('source history retains only the newest bounded set of source IDs', () => {
  const metadata = withSourceMessageId(
    { source_message_ids: Array.from({ length: 20 }, (_, index) => 'm' + index) },
    'm20',
    20,
  );
  assert.equal(metadata.source_message_ids.length, 20);
  assert.equal(metadata.source_message_ids[0], 'm1');
  assert.equal(metadata.source_message_ids.at(-1), 'm20');
});
