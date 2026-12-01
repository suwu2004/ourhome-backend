'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const migration = fs.readFileSync(
  path.join(__dirname, '..', 'supabase', 'migrations', '20261201120000_memory_confirmation_count.sql'),
  'utf8',
);
const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');

test('memory confirmation count is separate from legacy retrieval reinforcement count', () => {
  assert.ok(migration.includes('add column if not exists confirmation_count integer not null default 0'));
  assert.ok(migration.includes('reinforcement_count is\n  \'Legacy retrieval-derived count'));
  assert.ok(migration.includes('new.confirmation_count := greatest(0, coalesce(old.confirmation_count, 0)) + 1'));
  assert.ok(migration.includes('_ourhome_confirmation_event'));
  const prepareTrigger = migration.slice(migration.indexOf('create or replace function public.ourhome_prepare_memory_row'));
  assert.ok(!prepareTrigger.includes('new.last_referenced_at is distinct from old.last_referenced_at'));
});

test('memory ranking and automatic tier promotion use confirmation_count, not retrieval frequency', () => {
  assert.ok(migration.includes('new.confirmation_count,\n    new.is_protected'));
  assert.ok(migration.includes('confirmation_count >= 3'));
  assert.ok(migration.includes('confirmation_count >= 2'));
  assert.ok(!migration.includes('reinforcement_count >= 2'));
  assert.ok(!migration.includes('reinforcement_count >= 3'));
});

test('automatic journal long memories retain their source message provenance', () => {
  assert.ok(server.includes("source_type: 'chat_journal'"));
  assert.ok(server.includes('source_id: userMessageId ? String(userMessageId) : null'));
  assert.ok(server.includes('last_confirmed_at: now.toISOString()'));
  assert.ok(server.includes('dedupeExact: true'));
});

test('explicit duplicate memory writes do not create extra memory rows', () => {
  const duplicateBranch = server.split("if (name === 'save_memory')")[1].split("if (name === 'read_favorites')")[0];
  assert.ok(duplicateBranch.includes('_ourhome_confirmation_event'));
  assert.ok(duplicateBranch.includes('last_confirmed_at'));
});
