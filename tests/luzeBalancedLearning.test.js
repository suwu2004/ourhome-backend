'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '..', 'luzePrivateRoomPatch.js'), 'utf8');

test('Luze learning alternates across completed days even with a one-run daily limit', () => {
  assert.match(source, /const learningMode = nextLearningMode\\(previousMode\\)/);
  assert.match(source, /async function latestAutonomousLearningMode\\(\\)/);
  assert.match(source, /function nextLearningMode\\(previousMode = ''\\)/);
  assert.doesNotMatch(source, /runsToday % 2/);
  assert.match(source, /LEARNING_INTERVAL_MS = 12 \\* 60 \\* 60 \\* 1000/);
});

test('OurHome research filters recent context to product topics and excludes personal or sensitive subjects', () => {
  assert.match(source, /async function recentOurHomeContext\\(\\)/);
  assert.match(source, /isSafeOurHomeContextText/);
  assert.match(source, /const personalOrSensitive = \//);
  assert.match(source, /不要研究叶檀或陆泽的个人身体、健康、关系、家庭/);
  assert.match(source, /不要把私人聊天原句、个人经历或敏感信息变成搜索词/);
});

test('balanced planning adds no second planning model call', () => {
  assert.equal((source.match(/purpose: 'luze-learning-plan'/g) || []).length, 1);
  assert.equal((source.match(/async function recentOurHomeContext/g) || []).length, 1);
});

test('learning mode follows trails notes and ideas into the private room', () => {
  assert.ok((source.match(/learning_mode: learningMode/g) || []).length >= 3);
  assert.match(source, /complete mode=\$\{learningMode\}/);
});

test('curiosity notes prepare one cited share candidate for the existing heartbeat', () => {
  assert.match(source, /share_candidate: note\\.shareCandidate/);
  assert.match(source, /share_source_url: note\\.shareSourceUrl/);
  assert.match(source, /share_status: 'pending'/);
  assert.match(source, /function selectPendingLearningShare/);
});

test('share candidates require a pending curiosity note and an http or https source', () => {
  assert.match(source, /metadata\\.learning_mode !== 'curiosity'/);
  assert.match(source, /metadata\\.share_status !== 'pending'/);
  assert.match(source, /function safeHttpUrl/);
});
