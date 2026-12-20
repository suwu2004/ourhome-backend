'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  formatMemoryJournalHistory,
  formatMemoryThreadContext,
} = require('../memoryJournalContext');

test('临时记忆分析按时间顺序补入同一聊天窗口的前几轮', () => {
  const result = formatMemoryJournalHistory([
    { id: 12, role: 'assistant', content: '我们先查看了现有的摘要规则。', created_at: '2026-12-20T08:02:00.000Z' },
    { id: 10, role: 'user', content: '昨天写入的临时记忆没有说明前因。', created_at: '2026-12-20T08:00:00.000Z' },
    { id: 11, role: 'assistant', content: '我会检查记忆提示词。', created_at: '2026-12-20T08:01:00.000Z' },
  ]);
  assert.ok(result.text.indexOf('叶檀：') < result.text.indexOf('陆泽：'));
  assert.ok(result.text.indexOf('查看了现有的摘要规则') > result.text.indexOf('检查记忆提示词'));
  assert.deepEqual(result.sourceMessageIds, ['10', '11', '12']);
  assert.match(result.text, /历史时间：2026-12-20/);
});

test('历史上下文会去掉内部控制标记并保留附件摘要', () => {
  const result = formatMemoryJournalHistory([
    {
      id: 20,
      role: 'user',
      content: '帮我看看这份文件。 <intimacy_control action="hidden" />',
      attachment_name: '教案.docx',
      attachment_summary: '一份关于《荷塘月色》的教学设计。',
      created_at: '2026-12-20T08:10:00.000Z',
    },
  ]);
  assert.match(result.text, /帮我看看这份文件/);
  assert.match(result.text, /教案\.docx/);
  assert.match(result.text, /《荷塘月色》/);
  assert.doesNotMatch(result.text, /intimacy_control/);
});

test('历史上下文有固定上限，优先保留最新消息和来源 ID', () => {
  const rows = Array.from({ length: 20 }, (_, index) => ({
    id: index + 1,
    role: index % 2 ? 'assistant' : 'user',
    content: '事件背景和处理细节。'.repeat(100),
    created_at: new Date(Date.UTC(2026, 11, 20, 8, index)).toISOString(),
  }));
  const result = formatMemoryJournalHistory(rows, { maxMessages: 8, maxChars: 1800 });
  assert.ok(result.text.length <= 1800);
  assert.equal(result.sourceMessageIds.length, 8);
  assert.equal(result.sourceMessageIds.at(-1), '20');
});

test('相关待续记忆会带入事件链与较早版本，供下一轮继续归纳', () => {
  const result = formatMemoryThreadContext([{
    topic: 'OurHome 临时记忆',
    summary: '当前摘要说明已经开始修复。',
    updated_at: '2026-12-20T08:20:00.000Z',
    metadata: {
      event_chain: {
        trigger: '发现摘要没有来龙去脉。',
        outcome: '已确认前文没有传给分析器。',
      },
      memory_versions: [{
        summary: '较早版本只写了记忆不完整。',
        recorded_at: '2026-12-20T08:10:00.000Z',
        event_chain: { user_action: '要求检查保存流程。' },
      }],
    },
  }]);
  assert.match(result, /当前事件脉络/);
  assert.match(result, /发现摘要没有来龙去脉/);
  assert.match(result, /较早版本/);
  assert.match(result, /要求检查保存流程/);
});
