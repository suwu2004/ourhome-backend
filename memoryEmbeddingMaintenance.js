'use strict';

const DEFAULT_BATCH_SIZE = 12;
const DEFAULT_INTERVAL_MS = 6 * 60 * 60 * 1000;
const DEFAULT_INITIAL_DELAY_MS = 60 * 1000;
const EXPECTED_EMBEDDING_DIMENSIONS = 1024;

function validEmbedding(value, expectedDimensions = EXPECTED_EMBEDDING_DIMENSIONS) {
  return Array.isArray(value)
    && value.length === expectedDimensions
    && value.every(item => Number.isFinite(Number(item)));
}

async function backfillMissingMemoryEmbeddings({
  supabase,
  getEmbeddings,
  apiKey = process.env.JINA_API_KEY,
  batchSize = DEFAULT_BATCH_SIZE,
  expectedDimensions = EXPECTED_EMBEDDING_DIMENSIONS,
} = {}) {
  if (!apiKey) return { status: 'skipped', reason: 'missing_api_key', selected: 0, embedded: 0, failed: 0 };
  if (!supabase || typeof getEmbeddings !== 'function') {
    throw new TypeError('supabase and getEmbeddings are required');
  }

  const limit = Math.max(1, Math.min(24, Math.round(Number(batchSize) || DEFAULT_BATCH_SIZE)));
  const { data, error } = await supabase.from('memories')
    .select('id, summary')
    .is('embedding', null)
    .neq('memory_tier', 'archived')
    .order('timestamp', { ascending: true })
    .limit(limit);
  if (error) throw error;

  const rows = (Array.isArray(data) ? data : [])
    .filter(row => row?.id !== undefined && row?.id !== null && String(row?.summary || '').trim());
  if (!rows.length) return { status: 'complete', selected: 0, embedded: 0, failed: 0 };

  const vectors = await getEmbeddings(rows.map(row => String(row.summary).slice(0, 2000)));
  if (!Array.isArray(vectors)) {
    return { status: 'unavailable', selected: rows.length, embedded: 0, failed: rows.length };
  }

  let embedded = 0;
  let failed = 0;
  const results = await Promise.all(rows.map(async (row, index) => {
    const vector = vectors[index];
    if (!validEmbedding(vector, expectedDimensions)) return { ok: false, reason: 'invalid_vector' };
    const response = await supabase.from('memories')
      .update({ embedding: vector })
      .eq('id', row.id)
      .is('embedding', null);
    return response?.error ? { ok: false, reason: 'update_failed' } : { ok: true };
  }));

  for (const result of results) {
    if (result.ok) embedded += 1;
    else failed += 1;
  }
  return {
    status: failed > 0 ? 'partial' : 'completed',
    selected: rows.length,
    embedded,
    failed,
  };
}

function scheduleMemoryEmbeddingBackfill({
  supabase,
  getEmbeddings,
  apiKey = process.env.JINA_API_KEY,
  batchSize = DEFAULT_BATCH_SIZE,
  intervalMs = DEFAULT_INTERVAL_MS,
  initialDelayMs = DEFAULT_INITIAL_DELAY_MS,
  logger = console,
} = {}) {
  if (!apiKey) {
    logger.warn?.('[memory:embedding-backfill] skipped reason=missing_jina_api_key');
    return () => {};
  }
  let running = false;
  let stopped = false;

  const run = () => {
    if (running || stopped) return;
    running = true;
    setImmediate(async () => {
      try {
        const result = await backfillMissingMemoryEmbeddings({
          supabase, getEmbeddings, apiKey, batchSize,
        });
        if (result.status !== 'complete') {
          logger.info?.('[memory:embedding-backfill] status=' + result.status
            + ' selected=' + result.selected
            + ' embedded=' + result.embedded
            + ' failed=' + result.failed);
        }
      } catch (error) {
        logger.warn?.('[memory:embedding-backfill] batch failed:', error.message);
      } finally {
        running = false;
      }
    });
  };

  const firstTimer = setTimeout(run, Math.max(0, Number(initialDelayMs) || 0));
  const intervalTimer = setInterval(run, Math.max(60_000, Number(intervalMs) || DEFAULT_INTERVAL_MS));
  firstTimer.unref?.();
  intervalTimer.unref?.();

  return () => {
    stopped = true;
    clearTimeout(firstTimer);
    clearInterval(intervalTimer);
  };
}

module.exports = {
  DEFAULT_BATCH_SIZE,
  DEFAULT_INTERVAL_MS,
  EXPECTED_EMBEDDING_DIMENSIONS,
  validEmbedding,
  backfillMissingMemoryEmbeddings,
  scheduleMemoryEmbeddingBackfill,
};
