'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));

test('only win-release receives the semver 5.x security override', () => {
  assert.deepEqual(manifest.overrides['win-release'], { semver: '5.7.3' });
  assert.equal(manifest.overrides.qs, '6.17.1');
  assert.equal(manifest.overrides['@xmldom/xmldom'], '0.8.15');
  assert.equal(manifest.overrides.semver, undefined);
});

test('the vulnerable nested win-release semver lock entry is patched and integrity-pinned', () => {
  const entry = lock.packages['node_modules/win-release/node_modules/semver'];
  assert.ok(entry);
  assert.equal(entry.version, '5.7.3');
  assert.equal(entry.resolved, 'https://registry.npmjs.org/semver/-/semver-5.7.3.tgz');
  assert.equal(
    entry.integrity,
    'sha512-kM18BPOqTi0+TB68703/GJRpAML5Me+IDQsR1J26YB3EFKKNEyHIVZuWDX7+WKQB3tHwDwgk24BfhdpWUbytvQ==',
  );
  assert.equal(lock.packages['node_modules/win-release'].dependencies.semver, '^5.0.1');
});
