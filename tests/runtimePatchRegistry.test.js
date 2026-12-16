'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  RUNTIME_BOOTSTRAP_SEQUENCE,
  SERVER_ENTRY_SIDE_EFFECT_MODULES,
} = require('../runtimePatchRegistry');

const repoRoot = path.resolve(__dirname, '..');
const bootstrapSource = fs.readFileSync(path.join(repoRoot, 'runtimeBootstrap.js'), 'utf8');
const serverSource = fs.readFileSync(path.join(repoRoot, 'server.js'), 'utf8');
const runtimeConfigSource = fs.readFileSync(path.join(repoRoot, 'runtimeConfig.js'), 'utf8');
const packageJson = JSON.parse(fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf8'));
const sourceCheckRunner = fs.readFileSync(path.join(repoRoot, 'scripts/check-source.mjs'), 'utf8');

function relativeRequires(source) {
  return [...source.matchAll(/require\(['"]\.\/([^'"]+)['"]\)/g)].map(match => match[1]);
}

test('runtime registry exactly mirrors bootstrap imports without changing their order', () => {
  const actual = relativeRequires(bootstrapSource);
  assert.deepEqual(actual, [...RUNTIME_BOOTSTRAP_SEQUENCE]);
  assert.equal(new Set(RUNTIME_BOOTSTRAP_SEQUENCE).size, RUNTIME_BOOTSTRAP_SEQUENCE.length);
});

test('all production entry points preserve the canonical bootstrap', () => {
  assert.equal(packageJson.scripts.start, 'node -r ./runtimeBootstrap server.js');
  assert.match(serverSource, /^\/\/ Load the canonical runtime patch chain[^\n]*\n\/\/ npm start preloads[^\n]*\nrequire\('\.\/runtimeBootstrap'\);/);
  assert.match(runtimeConfigSource, /^require\('\.\/runtimeBootstrap'\);/);
});

test('syntax-check child processes do not inherit runtime preloads', () => {
  assert.match(sourceCheckRunner, /NODE_OPTIONS:\s*''/);
});

test('server-entry side effects are explicitly inventoried after the bootstrap', () => {
  const bootstrapIndex = serverSource.indexOf("require('./runtimeBootstrap')");
  assert.ok(bootstrapIndex >= 0, 'server.js must load the bootstrap');

  for (const moduleName of SERVER_ENTRY_SIDE_EFFECT_MODULES) {
    const moduleIndex = serverSource.indexOf(`require('./${moduleName}')`);
    assert.ok(moduleIndex > bootstrapIndex, `${moduleName} must remain after the bootstrap`);
  }
});
