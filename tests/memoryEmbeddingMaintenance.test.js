'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const {
  backfillMissingMemoryEmbeddings,
  validEmbedding,
} = require('../memoryEmbeddingMaintenance');

function fakeSupabase(rows) {
  const writes = [];
  return {
    writes,
    from(table) {
      assert.equal(table, 'memories');
      const query = {
        select() { return this; },
        is() { return this; },
        neq() { return this; },
        order() { return this; },
        limit(value) {
          this.limitValue = value;
          return Promise.resolve({ data: rows.slice(0, value), error: null });
        },
        update(value) {
          this.updateValue = value;
          return this;
        },
        eq(column, value) {
          this.id = value;
          return this;
        },
        then(resolve, reject) {
          writes.push({ id: this.id, value: this.updateValue });
          return Promise.resolve({ error: null }).then(resolve, reject);
        },
      };
      return query;
    },
  };
}

test('embedding validation enforces 1024 finite dimensions', () => {
  assert.equal(validEmbedding(Array(1024).fill(0.1)), true);
  assert.equal(validEmbedding(Array(1023).fill(0.1)), false);
  assert.equal(validEmbedding([NaN]), false);
});

test('missing key skips backfill without reading or calling the embedding provider', async () => {
  let providerCalls = 0;
  const result = await backfillMissingMemoryEmbeddings({
    supabase: null,
    getEmbeddings: async () => { providerCalls += 1; return []; },
    apiKey: '',
  });
  assert.equal(result.status, 'skipped');
  assert.equal(providerCalls, 0);
});

test('backfill batches rows into one embedding request and never overwrites existing vectors', async () => {
  const supabase = fakeSupabase([
    { id: 1, summary: '偏好事实一' },
    { id: 2, summary: '项目事实二' },
  ]);
  let received = null;
  const vector = Array(1024).fill(0.25);
  const result = await backfillMissingMemoryEmbeddings({
    supabase,
    apiKey: 'configured',
    getEmbeddings: async summaries => {
      received = summaries;
      return [vector, vector];
    },
  });
  assert.deepEqual(received, ['偏好事实一', '项目事实二']);
  assert.equal(result.selected, 2);
  assert.equal(result.embedded, 2);
  assert.equal(result.failed, 0);
  assert.equal(supabase.writes.length, 2);
  assert.equal(supabase.writes.every(write => write.value.embedding === vector), true);
});

test('partial or invalid vectors are skipped and reported', async () => {
  const supabase = fakeSupabase([
    { id: 1, summary: '第一条' },
    { id: 2, summary: '第二条' },
  ]);
  const result = await backfillMissingMemoryEmbeddings({
    supabase,
    apiKey: 'configured',
    getEmbeddings: async () => [Array(1024).fill(0.1), null],
  });
  assert.equal(result.embedded, 1);
  assert.equal(result.failed, 1);
  assert.equal(result.status, 'partial');
});

test('a backfill cycle is capped at 24 rows', async () => {
  const rows = Array.from({ length: 30 }, (_, id) => ({ id, summary: '记忆' + id }));
  const supabase = fakeSupabase(rows);
  let providerCount = 0;
  const result = await backfillMissingMemoryEmbeddings({
    supabase,
    apiKey: 'configured',
    batchSize: 100,
    getEmbeddings: async summaries => {
      providerCount = summaries.length;
      return summaries.map(() => Array(1024).fill(0.2));
    },
  });
  assert.equal(providerCount, 24);
  assert.equal(result.selected, 24);
  assert.equal(result.embedded, 24);
});

test('scheduler explicitly reports a missing Jina key without starting timers or provider calls', () => {
  const messages = [];
  let providerCalls = 0;
  const stop = require('../memoryEmbeddingMaintenance').scheduleMemoryEmbeddingBackfill({
    apiKey: '',
    logger: { warn: message => messages.push(message) },
    supabase: null,
    getEmbeddings: async () => { providerCalls += 1; return []; },
  });
  assert.equal(typeof stop, 'function');
  assert.deepEqual(messages, ['[memory:embedding-backfill] skipped reason=missing_jina_api_key']);
  assert.equal(providerCalls, 0);
});
