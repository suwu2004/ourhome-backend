'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { buildTodayMemoryPromptBlock } = require('../memoryContextPresentation');

test('短期生活事实与真正待续事项分开展示', () => {
  const block = buildTodayMemoryPromptBlock({
    summary: { summary: '今天在整理 OurHome 记忆。', highlights: ['发现向量覆盖不足'], open_threads: ['完成记忆回归测试'] },
    openMarks: [
      { summary: '早餐吃了鸡蛋和面包', should_continue: false },
      { summary: 'OurHome 记忆检索优化', should_continue: true },
    ],
  });
  assert.match(block, /近期短期事实与状态/);
  assert.match(block, /早餐吃了鸡蛋和面包/);
  assert.match(block, /不是待办事项/);
  assert.match(block, /仍需接续的事项/);
  assert.match(block, /完成记忆回归测试/);
  assert.match(block, /OurHome 记忆检索优化/);
  const threadSection = block.split('【仍需接续的事项】')[1] || '';
  assert.doesNotMatch(threadSection, /早餐吃了鸡蛋和面包/);
});

test('没有未完事项时，不会把短期事实伪装成待办', () => {
  const block = buildTodayMemoryPromptBlock({
    openMarks: [{ summary: '已经到家', should_continue: false }],
  });
  assert.match(block, /已经到家/);
  assert.doesNotMatch(block, /仍需接续的事项/);
});

test('重复摘要和空白记录会去重或忽略', () => {
  const block = buildTodayMemoryPromptBlock({
    openMarks: [
      { summary: '同一件事', should_continue: false },
      { summary: ' 同一件事 ', should_continue: false },
      { summary: '   ', should_continue: true },
    ],
  });
  assert.equal((block.match(/同一件事/g) || []).length, 1);
});
