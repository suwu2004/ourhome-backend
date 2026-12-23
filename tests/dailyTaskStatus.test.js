'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');

const serverSource = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
const statusReaderStart = serverSource.indexOf("async function readDailyAssistantWhisperStatus");
const statusReaderEnd = serverSource.indexOf(String.fromCharCode(10) + '}' + String.fromCharCode(10), statusReaderStart) + 3;
const statusReaderSource = statusReaderStart >= 0 && statusReaderEnd > statusReaderStart ? serverSource.slice(statusReaderStart, statusReaderEnd) : '';
const { buildDailyTaskStatusBlock } = require('../dailyTaskStatus');

test('already-written daily whisper is reported complete and explicitly suppresses another write', () => {
  const block = buildDailyTaskStatusBlock({ date: '2026-12-01', whisperCount: 1 });
  assert.match(block, /北京时间 2026-12-01/);
  assert.match(block, /今日唯一名额已使用/);
  assert.match(block, /今日已完成/);
  assert.match(block, /不要再调用 write_whisper/);
  assert.match(block, /留到明天/);
});

test('unwritten daily whisper stays available but is not turned into a forced checklist task', () => {
  const block = buildDailyTaskStatusBlock({ date: '2026-12-01', whisperCount: 0 });
  assert.match(block, /今日名额仍可用/);
  assert.match(block, /自主选择，不是强制打卡/);
  assert.match(block, /自然想到值得单独留给叶檀的话/);
  assert.doesNotMatch(block, /必须写|务必完成/);
});

test('unknown status fails closed instead of causing the model to probe by writing', () => {
  const block = buildDailyTaskStatusBlock({ date: '2026-12-01', status: 'unknown' });
  assert.match(block, /暂时无法核实/);
  assert.match(block, /不要调用 write_whisper/);
  assert.match(block, /不要把写入工具当作查询状态/);
});

test('invalid counts are treated as unknown, not as an available quota', () => {
  const block = buildDailyTaskStatusBlock({ date: '2026-12-01', whisperCount: null });
  assert.match(block, /暂时无法核实/);
  assert.match(block, /不要调用 write_whisper/);
});

test('daily status scope stays consistent with the atomic category-wide database quota', () => {
  assert.ok(statusReaderSource.includes(".eq('category', '悄悄话')"));
  assert.ok(statusReaderSource.includes(".eq('author', '泽')"));
  assert.ok(statusReaderSource.includes(".gte('created_at', day.start)"));
  assert.ok(statusReaderSource.includes(".lt('created_at', day.end)"));
  assert.doesNotMatch(statusReaderSource, /parent_id/);
});
