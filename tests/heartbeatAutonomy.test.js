'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
const migration = fs.readFileSync(
  path.join(__dirname, '..', 'supabase', 'migrations', '20261230165256_add_proactive_messages_enabled.sql'),
  'utf8',
);

test('background diary and proactive messages receive Luze persona continuity', () => {
  assert.match(server, /const \{ loadAutonomyPromptBlock \} = require\('\.\/luzeAutonomyCore'\)/);
  assert.match(server, /const autonomyBlock = await loadAutonomyPromptBlock\(\);[\s\S]{0,260}projectBackgroundPersona\(settings\?\.system_prompt, '自主幸福日记'\)[\s\S]{0,100}autonomyBlock/);
  assert.match(server, /const autonomyBlock = await loadAutonomyPromptBlock\(\);[\s\S]{0,300}projectBackgroundPersona\(settings\?\.system_prompt, '主动问候'\)[\s\S]{0,100}autonomyBlock/);
});

test('proactive sends have an independent disable setting without disabling other heartbeat work', () => {
  assert.match(server, /await maybeWriteDailyHomeMemo\(settings, now\);[\s\S]{0,120}await maybeAutoWriteLetter\(settings, now\);/);
  assert.match(server, /settings\?\.proactive_messages_enabled === false/);
  assert.match(server, /'proactive_messages_enabled'/);
  assert.match(server, /updates\.proactive_messages_enabled !== undefined && typeof updates\.proactive_messages_enabled !== 'boolean'/);
  assert.match(migration, /proactive_messages_enabled boolean NOT NULL DEFAULT true/);
});

test('heartbeat has no quiet-hours or recent-user-activity filter', () => {
  const start = server.indexOf('async function runHeartbeatAutomation');
  const end = server.indexOf("app.get('/heartbeat'", start);
  const source = server.slice(start, end);
  assert.doesNotMatch(source, /shouldSuppressProactiveMessage|latestUserMessage|activityGate|quietGate|recent user activity lookup failed/);
  assert.match(source, /const gapHours = settings\?\.next_auto_gap_hours/);
  assert.match(source, /const newGap = 3 \+ Math\.random\(\) \* 5/);
  assert.match(source, /const result = await callClaude/);
});

test('heartbeat requires an explicit send decision and never pushes a model skip', () => {
  const start = server.indexOf('async function runHeartbeatAutomation');
  const end = server.indexOf("app.get('/heartbeat'", start);
  const source = server.slice(start, end);
  assert.match(source, /parseProactiveDecision\(extractText\(result\)\)/);
  assert.match(source, /if \(decision\.decision !== 'send'\)/);
  assert.ok(source.indexOf("if (decision.decision !== 'send')") < source.indexOf(".insert({ session_id: target.id, role: 'assistant'"));
  assert.ok(source.indexOf("if (decision.decision !== 'send')") < source.indexOf("sendPushToAll('陆泽'"));
  assert.equal((source.match(/await callClaude\(/g) || []).length, 1);
});
