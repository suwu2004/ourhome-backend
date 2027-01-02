'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  CHAT_MARKER,
  THEATER_MARKER,
  patchNarrativeBody,
  createLuzeNarrativeFetch,
} = require('../luzeNarrativePatch');

function mainChatBody() {
  return {
    model: 'claude-sonnet',
    system: '【回复长度】\n【OurHome 房间与入口认知（事实规则）】',
    messages: [{ role: 'user', content: '我们一起把故事写得更连贯。' }],
  };
}

test('main Chat receives style, character-thinking and continuity guidance without forcing fiction', () => {
  const original = mainChatBody();
  const patched = patchNarrativeBody(original, 'https://provider.example/v1/messages');

  assert.notEqual(patched, original);
  assert.match(patched.system, new RegExp(CHAT_MARKER));
  assert.match(patched.system, /先辨认叶檀此刻真正想表达/);
  assert.match(patched.system, /句子长短、停顿和段落密度/);
  assert.match(patched.system, /不要把推测写成事实/);
  assert.match(patched.system, /不要向叶檀展示规划过程/);
  assert.match(patched.system, /不替叶檀决定感受或行动/);
});

test('Theater receives literary prose and scene-thinking guidance', () => {
  const original = {
    model: 'claude-sonnet',
    system: '你是 OurHome 的“小剧场”互动写作引擎。',
    messages: [{ role: 'user', content: '接着演。' }],
  };
  const patched = patchNarrativeBody(original, 'https://provider.example/v1/messages');

  assert.notEqual(patched, original);
  assert.match(patched.system, new RegExp(THEATER_MARKER));
  assert.match(patched.system, /先在内部确认叙事视角/);
  assert.match(patched.system, /因果思维/);
  assert.match(patched.system, /长短句交替/);
  assert.match(patched.system, /对话要有角色自己的词汇、语气和潜台词/);
  assert.match(patched.system, /不替叶檀决定台词、思想、感受或关键选择/);
});

test('unrelated provider calls are unchanged', () => {
  const body = { model: 'claude-sonnet', system: '日记总结', messages: [{ role: 'user', content: '总结。' }] };
  assert.equal(patchNarrativeBody(body, 'https://provider.example/v1/messages'), body);
  assert.equal(patchNarrativeBody(mainChatBody(), 'https://provider.example/v1/embeddings').system, mainChatBody().system);
});

test('prompt injection is idempotent and preserves system content arrays', () => {
  const body = { ...mainChatBody(), system: [{ type: 'text', text: '【回复长度】' }, { type: 'text', text: '【OurHome 房间与入口认知（事实规则）】' }] };
  const once = patchNarrativeBody(body, 'https://provider.example/v1/messages');
  const twice = patchNarrativeBody(once, 'https://provider.example/v1/messages');

  assert.notEqual(once, body);
  assert.equal(twice, once);
  assert.equal(once.system.filter(item => String(item.text || '').includes(CHAT_MARKER)).length, 1);
});

test('the fetch wrapper sends one provider request and does not retry on abort', async () => {
  let attempts = 0;
  const abort = new Error('aborted');
  abort.name = 'AbortError';
  const wrapped = createLuzeNarrativeFetch(async (_input, init) => {
    attempts += 1;
    assert.match(JSON.parse(init.body).system, new RegExp(CHAT_MARKER));
    throw abort;
  });

  await assert.rejects(
    wrapped('https://provider.example/v1/messages', { method: 'POST', body: JSON.stringify(mainChatBody()) }),
    error => error === abort,
  );
  assert.equal(attempts, 1);
});
