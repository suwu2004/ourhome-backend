'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '..', 'luzePrivateRoomPatch.js'), 'utf8');

test('Luze learning alternates across completed days even with a one-run daily limit', () => {
  assert.ok(source.includes('const learningMode = nextLearningMode(previousMode)'));
  assert.ok(source.includes('async function latestAutonomousLearningMode()'));
  assert.ok(source.includes("function nextLearningMode(previousMode = '')"));
  assert.doesNotMatch(source, /runsToday % 2/);
  assert.ok(source.includes('LEARNING_INTERVAL_MS = 12 * 60 * 60 * 1000'));
});

test('OurHome research filters recent context to product topics and excludes personal or sensitive subjects', () => {
  assert.ok(source.includes('async function recentOurHomeContext()'));
  assert.ok(source.includes('isSafeOurHomeContextText'));
  assert.ok(source.includes('const personalOrSensitive = /'));
  assert.ok(source.includes('不要研究叶檀或陆泽的个人身体、健康、关系、家庭'));
  assert.ok(source.includes('不要把私人聊天原句、个人经历或敏感信息变成搜索词'));
});

test('curiosity research only reuses previous curiosity notes, not private chat history', () => {
  assert.ok(source.includes('async function recentCuriosityContext()'));
  assert.ok(source.includes("item.metadata?.learning_mode === 'curiosity'"));
  assert.ok(source.includes("learningMode === 'curiosity'"));
  assert.ok(source.includes('? await recentCuriosityContext()'));
});

test('balanced planning adds no second planning model call', () => {
  assert.equal((source.match(/purpose: 'luze-learning-plan'/g) || []).length, 1);
  assert.equal((source.match(/async function recentOurHomeContext/g) || []).length, 1);
});

test('learning mode follows trails notes and ideas into the private room', () => {
  assert.ok((source.match(/learning_mode: learningMode/g) || []).length >= 3);
  assert.ok(source.includes('complete mode='));
});

test('curiosity notes prepare one cited share candidate for the existing heartbeat', () => {
  assert.ok(source.includes('share_candidate: note.shareCandidate'));
  assert.ok(source.includes('share_source_url: note.shareSourceUrl'));
  assert.ok(source.includes("share_status: 'pending'"));
  assert.ok(source.includes('function selectPendingLearningShare'));
});

test('share candidates require a pending curiosity note and an http or https source', () => {
  assert.ok(source.includes("metadata.learning_mode !== 'curiosity'"));
  assert.ok(source.includes("metadata.share_status !== 'pending'"));
  assert.ok(source.includes('function safeHttpUrl'));
});
