'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const serverSource = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
const branchStart = serverSource.indexOf("if (name === 'write_whisper') {");
const branchEnd = serverSource.indexOf("if (name === 'write_mood_note') {", branchStart);
const whisperActionSource = branchStart >= 0 && branchEnd > branchStart
  ? serverSource.slice(branchStart, branchEnd)
  : '';

test('assistant whisper writes go through the atomic daily-claim RPC', () => {
  assert.ok(whisperActionSource.includes("supabase.rpc('ourhome_write_daily_whisper'"));
  assert.ok(whisperActionSource.includes("p_content: content"));
  assert.doesNotMatch(whisperActionSource, /\.from\(['"]letters['"]\)/);
  assert.doesNotMatch(whisperActionSource, /\.insert\(/);
});

test('atomic whisper RPC failures fail closed and never fall back to a direct insert', () => {
  assert.match(whisperActionSource, /if \(error\)/);
  assert.match(whisperActionSource, /whisper-atomic-write/);
  assert.match(whisperActionSource, /return data;/);
});
