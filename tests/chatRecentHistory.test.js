'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  recentHistoryCandidateLimit,
  loadRecentVisibleHistory,
  mergeRecentLifeHistory,
} = require('../chatRecentHistory');
const { selectRecentLifeHistory } = require('../chatContextWindow');

function fakeSupabase(rows) {
  const calls = [];
  const chain = {
    select(value) { calls.push(['select', value]); return this; },
    eq(column, value) { calls.push(['eq', column, value]); return this; },
    order(column, options) { calls.push(['order', column, options]); return this; },
    async limit(value) {
      calls.push(['limit', value]);
      return { data: rows.slice(0, value), error: null };
    },
  };
  return {
    calls,
    from(table) {
      calls.push(['from', table]);
      return chain;
    },
  };
}

test('最近历史会扩大候选读取范围，为近三天生活事实留出兜底空间', async () => {
  const descending = Array.from({ length: 420 }, (_, index) => ({
    id: 420 - index,
    role: index % 2 ? 'user' : 'assistant',
    content: `消息 ${420 - index}`,
    created_at: new Date(2026, 0, 1, 0, 420 - index).toISOString(),
  }));
  const supabase = fakeSupabase(descending);
  const recent = await loadRecentVisibleHistory(supabase, 22, { maxRounds: 10, maxTokens: 0 });

  assert.equal(recentHistoryCandidateLimit({ maxRounds: 10 }), 320);
  assert.equal(supabase.calls.find(call => call[0] === 'limit')[1], 320);
  assert.equal(recent.length, 20);
  assert.deepEqual(recent.map(item => item.id), Array.from({ length: 20 }, (_, index) => 401 + index));
  assert.deepEqual(supabase.calls.filter(call => call[0] === 'order').map(call => call[1]), ['created_at', 'id']);
  assert.equal(supabase.calls.some(call => call[0] === 'range'), false);
});


test('同一 Chat 请求的历史候选窗口会被 Chat 与滚动账本共享', async () => {
  const descending = Array.from({ length: 360 }, (_, index) => ({
    id: 360 - index,
    role: index % 2 ? 'user' : 'assistant',
    content: `消息 ${360 - index}`,
    reasoning_content: null,
    input_tokens: 1,
    output_tokens: 1,
    created_at: new Date(2026, 0, 1, 0, 360 - index).toISOString(),
  }));
  const supabase = fakeSupabase(descending);
  const request = {};
  const visibleHistory = await loadRecentVisibleHistory(supabase, 22, {
    maxRounds: 20,
    maxTokens: 0,
    request,
  });
  const ledgerCandidates = await require('../chatRecentHistory').loadVisibleHistoryCandidates(supabase, 22, {
    maxRounds: 20,
    columns: 'id,role,content,attachment_summary,created_at',
    request,
  });

  assert.equal(supabase.calls.filter(call => call[0] === 'from').length, 1);
  assert.equal(supabase.calls.filter(call => call[0] === 'limit').length, 1);
  assert.equal(supabase.calls.find(call => call[0] === 'select')[1].includes('reasoning_content'), true);
  assert.equal(ledgerCandidates.length, 320);
  assert.equal(visibleHistory.length > 0, true);
  assert.equal(ledgerCandidates[0].id, 41);
  assert.equal(ledgerCandidates.at(-1).id, 360);
});

test('不同 Chat 请求不会共享彼此的历史候选记录', async () => {
  const supabase = fakeSupabase([{ id: 1, role: 'user', content: '独立请求' }]);
  await loadRecentVisibleHistory(supabase, 22, { request: {} });
  await loadRecentVisibleHistory(supabase, 22, { request: {} });
  assert.equal(supabase.calls.filter(call => call[0] === 'from').length, 2);
});

test('共享历史查询失败后会清除请求缓存，允许本轮安全重试', async () => {
  const calls = [];
  let shouldFail = true;
  const supabase = {
    from(table) {
      calls.push(table);
      const chain = {
        select() { return this; },
        eq() { return this; },
        order() { return this; },
        async limit() {
          if (shouldFail) {
            shouldFail = false;
            return { data: null, error: new Error('temporary read failure') };
          }
          return { data: [{ id: 1, role: 'user', content: '重试成功' }], error: null };
        },
      };
      return chain;
    },
  };
  const request = {};
  await assert.rejects(
    loadRecentVisibleHistory(supabase, 22, { request }),
    /temporary read failure/,
  );
  const rows = await loadRecentVisibleHistory(supabase, 22, { request });
  assert.equal(rows.length, 1);
  assert.equal(calls.length, 2);
});

test('重新生成可以多取一条候选消息，同时仍受安全上限约束', () => {
  assert.equal(recentHistoryCandidateLimit({ maxRounds: 20, extraRows: 1 }), 320);
  assert.equal(recentHistoryCandidateLimit({ maxRounds: 900, extraRows: 99 }), 1008);
});

test('最近三天的生活事实会从普通历史之外补回来', () => {
  const now = Date.now();
  const history = [];
  for (let index = 0; index < 100; index += 1) {
    history.push({
      id: `old-${index}`,
      role: index % 2 ? 'user' : 'assistant',
      content: `旧消息 ${index}`,
      created_at: new Date(now - (96 - index) * 60 * 60 * 1000).toISOString(),
    });
  }
  history.push({
    id: 'lunch-yesterday',
    role: 'user',
    content: '昨天中午我吃了番茄鸡蛋面。',
    created_at: new Date(now - 26 * 60 * 60 * 1000).toISOString(),
  });
  history.push({
    id: 'latest',
    role: 'assistant',
    content: '现在正在继续聊天。',
    created_at: new Date(now - 10 * 60 * 60 * 1000).toISOString(),
  });

  const merged = mergeRecentLifeHistory(history, { maxRounds: 10, maxTokens: 5000 });
  assert.equal(merged.some(item => item.id === 'lunch-yesterday'), true);
  assert.match(merged.find(item => item.id === 'lunch-yesterday').content, /历史时间：/);
});

test('更忙的聊天里，夹在大量项目消息中的昨天午饭也会被事实候选单独保留', () => {
  const now = Date.now();
  const history = Array.from({ length: 140 }, (_, index) => ({
    id: `busy-${index}`,
    role: index % 2 ? 'user' : 'assistant',
    content: `项目讨论 ${index}`,
    created_at: new Date(now - (50 - (index * 0.2)) * 60 * 60 * 1000).toISOString(),
  }));
  history.push({
    id: 'important-lunch',
    role: 'user',
    content: '昨天中午我吃了酸辣粉。',
    created_at: new Date(now - 26 * 60 * 60 * 1000).toISOString(),
  });
  history.push(...Array.from({ length: 60 }, (_, index) => ({
    id: `newer-${index}`,
    role: index % 2 ? 'user' : 'assistant',
    content: `后续项目消息 ${index}`,
    created_at: new Date(now - (20 - index * 0.2) * 60 * 60 * 1000).toISOString(),
  })));

  const life = selectRecentLifeHistory(history, { recentHours: 72, maxMessages: 24, factMessages: 8, now });
  assert.equal(life.some(item => item.id === 'important-lunch'), true);
  const merged = mergeRecentLifeHistory(history, { maxRounds: 10, maxTokens: 8000 });
  assert.equal(merged.some(item => item.id === 'important-lunch'), true);
});
