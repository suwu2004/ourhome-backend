'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const migration = fs.readFileSync(
  path.join(__dirname, '..', 'supabase', 'migrations', '20261208100000_harden_memory_rank_search_path.sql'),
  'utf8',
);

test('memory rank score function pins an empty search_path without changing its inputs', () => {
  assert.match(migration, /create or replace function public\.ourhome_memory_rank_score\([\s\S]*?\)\s*returns double precision\s*language sql\s*stable\s*set search_path = ''/i);
  assert.match(migration, /least\(6\.0, greatest\(0\.0, coalesce\(p_weight, 1\.0\)\)\)/i);
  assert.match(migration, /public\.ourhome_memory_rank_score/);
});

test('memory rank trigger function pins an empty search_path and calls the qualified rank function', () => {
  const trigger = migration.split('create or replace function public.ourhome_memory_rank_weight_trigger()')[1] || '';
  assert.match(trigger, /language plpgsql\s*set search_path = ''/i);
  assert.match(trigger, /new\.weight := public\.ourhome_memory_rank_score\(/);
  assert.match(trigger, /new\.confirmation_count/);
});
