'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  shanghaiHour,
  shouldSuppressProactiveMessage,
  parseProactiveDecision,
  buildProactiveDecisionPrompt,
  RECENT_USER_COOLDOWN_MS,
} = require('../luzeAutonomyBackground');

test('quiet hours use the OurHome Beijing clock and allow the boundary hours', () => {
  assert.equal(shanghaiHour('2026-12-31T23:59:00+08:00'), 23);
  assert.equal(shouldSuppressProactiveMessage({ now: '2026-12-31T07:59:00+08:00' }).reason, 'quiet_hours');
  assert.equal(shouldSuppressProactiveMessage({ now: '2026-12-31T08:00:00+08:00' }).suppressed, false);
  assert.equal(shouldSuppressProactiveMessage({ now: '2026-12-31T21:59:00+08:00' }).suppressed, false);
  assert.equal(shouldSuppressProactiveMessage({ now: '2026-12-31T22:00:00+08:00' }).reason, 'quiet_hours');
});

test('recent user activity suppresses a proactive message for 90 minutes', () => {
  const now = new Date('2026-12-31T12:00:00+08:00');
  const recent = new Date(now.getTime() - RECENT_USER_COOLDOWN_MS + 1000);
  const old = new Date(now.getTime() - RECENT_USER_COOLDOWN_MS - 1000);
  assert.equal(shouldSuppressProactiveMessage({ now, lastUserMessageAt: recent }).reason, 'recent_user_activity');
  assert.equal(shouldSuppressProactiveMessage({ now, lastUserMessageAt: old }).suppressed, false);
  assert.equal(shouldSuppressProactiveMessage({ now, lastUserMessageAt: 'not-a-date' }).reason, 'unknown_user_activity_time');
});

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

test('autonomous prompt explicitly encourages skipping empty or repetitive messages', () => {
  const prompt = buildProactiveDecisionPrompt({
    transcript: '叶檀：宝宝。\n陆泽：怎么啦。',
    learningShare: { title: '一条材料', share_candidate: '事实内容', source_url: 'https://example.com/source' },
    nowText: '2026年12月31日 12:00',
  });
  assert.match(prompt, /主动敲门/);
  assert.match(prompt, /skip 是正常且被鼓励的决定/);
  assert.match(prompt, /不要机械重复/);
  assert.match(prompt, /不能虚构离线经历/);
  assert.match(prompt, /https:\/\/example.com\/source/);
  assert.match(prompt, /严格 JSON/);
});
