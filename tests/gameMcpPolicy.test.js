'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { filterGameMcpTools, canCallGameMcpTool, GAME_WRITE_TOOL_ALLOWLIST } = require('../gameMcpPolicy');

const tools = [
  { name: 'look', annotations: { readOnlyHint: true } },
  { name: 'join', annotations: {} },
  { name: 'walk_to', annotations: {} },
  { name: 'plant', annotations: {} },
  { name: 'ignite', annotations: {} },
  { name: 'catalog_add', annotations: {} },
  { name: 'unknown_write', annotations: {} },
];

test('MCP connections default to read-only', () => {
  const exposed = filterGameMcpTools({ config: { game_mode: false } }, tools);
  assert.deepEqual(exposed.map(tool => tool.name), ['look']);
});

test('game mode exposes only read-only tools and the fixed low-risk allowlist', () => {
  const exposed = filterGameMcpTools({ config: { game_mode: true } }, tools);
  assert.deepEqual(exposed.map(tool => tool.name), ['look', 'join', 'walk_to', 'plant']);
});

test('game write allowlist excludes destructive and unknown tools', () => {
  assert.equal(GAME_WRITE_TOOL_ALLOWLIST.has('ignite'), false);
  assert.equal(GAME_WRITE_TOOL_ALLOWLIST.has('catalog_add'), false);
  assert.equal(canCallGameMcpTool({ config: { game_mode: true } }, { name: 'walk_to' }), true);
  assert.equal(canCallGameMcpTool({ config: { game_mode: true } }, { name: 'ignite' }), false);
  assert.equal(canCallGameMcpTool({ config: { game_mode: false } }, { name: 'join' }), false);
  assert.equal(canCallGameMcpTool({}, { name: 'look', annotations: { readOnlyHint: true } }), true);
});
