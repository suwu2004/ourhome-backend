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
  assert.match(migration, /add column if not exists confirmation_count integer not null default 0/);
  assert.match(migration, /reinforcement_count.*Legacy retrieval-derived count/s);
  assert.match(migration, /NEW.confirmation_count := greatest(0, coalesce(old.confirmation_count, 0)) + 1/);
  assert.match(migration, /_ourhome_confirmation_event/);
  assert.doesNotMatch(
    migration.slice(migration.indexOf('create or replace function public.ourhome_prepare_memory_row')),
    /new.last_referenced_at is distinct from old.last_referenced_at/,
  );
});

test('memory ranking and automatic tier promotion use confirmation_count, not retrieval frequency', () => {
  assert.match(migration, /new.confirmation_count,s*new.is_protected/);
  assert.match(migration, /confirmation_count >= 3/);
  assert.match(migration, /confirmation_count >= 2/);
  assert.doesNotMatch(migration, /reinforcement_count >= [23]/);
});

test('automatic journal long memories retain their source message provenance', () => {
  assert.match(server, /source_type: 'chat_journal'/);
  assert.match(server, /source_id: userMessageId ? String(userMessageId) : null/);
  assert.match(server, /last_confirmed_at: now.toISOString()/);
  assert.match(server, /dedupeExact: true/);
});

test('explicit duplicate memory writes do not create extra memory rows', () => {
  const duplicateBranch = server.split("if (name === 'save_memory')")[1].split("if (name === 'read_favorites')")[0];
  assert.match(duplicateBranch, /_ourhome_confirmation_event/);
  assert.match(duplicateBranch, /last_confirmed_at/);
});
