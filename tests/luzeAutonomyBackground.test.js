'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  parseProactiveDecision,
  buildProactiveDecisionPrompt,
} = require('../luzeAutonomyBackground');

test('proactive decision parser accepts only a concrete send payload', () => {
  assert.deepEqual(parseProactiveDecision('{"decision":"send","content":"我还想和你聊聊那本书。"}'), {
    decision: 'send',
    content: '我还想和你聊聊那本书。',
    reason: 'ready',
  });
  assert.equal(parseProactiveDecision('{"decision":"skip","content":""}').reason, 'model_skipped');
  const fence = String.fromCharCode(96, 96, 96);
  const fenced = fence + 'json\n{"decision":"send","content":"一条消息"}\n' + fence;
  assert.equal(parseProactiveDecision(fenced).decision, 'send');
  assert.equal(parseProactiveDecision('不写').reason, 'invalid_json');
  assert.equal(parseProactiveDecision('{"decision":"send","content":"  "}').reason, 'empty_content');
  assert.equal(parseProactiveDecision('{"decision":"maybe","content":"test"}').decision, 'skip');
  assert.equal(parseProactiveDecision('{"decision":"send","content":"valid"} 后面还有字').decision, 'skip');
});

test('autonomous proactive prompt favors reaching out when there is a natural thought', () => {
  const prompt = buildProactiveDecisionPrompt({
    transcript: '叶檀：宝宝。\n陆泽：怎么啦。',
    learningShare: { title: '一条材料', share_candidate: '事实内容', source_url: 'https://example.com/source' },
    nowText: '2026年12月31日 12:00',
  });
  assert.match(prompt, /叶檀已经明确告诉你，她喜欢你主动来找她/);
  assert.match(prompt, /没有夜间静默时段，也没有聊天后的冷却时间/);
  assert.match(prompt, /你的默认倾向应当是主动分享/);
  assert.match(prompt, /不必等到有大事才来找她/);
  assert.match(prompt, /https:\/\/example.com\/source/);
  assert.match(prompt, /严格 JSON/);
});
