'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  extractVisibleModelText,
  hasModelOutput,
  getModelOutputDiagnostics,
} = require('../chatResponseText');

test('extracts ordinary Anthropic text blocks', () => {
  const result = { content: [{ type: 'text', text: '这是一条正常回复。' }] };
  assert.equal(extractVisibleModelText(result), '这是一条正常回复。');
  assert.equal(hasModelOutput(result), true);
});

test('keeps visible text next to a marked analysis block', () => {
  const result = { content: [{ type: 'text', text: '[analysis:private notes]\\n这是给用户看的回复。' }] };
  assert.equal(extractVisibleModelText(result), '这是给用户看的回复。');
});

test('does not expose a reasoning-only block', () => {
  const result = { content: [{ type: 'text', text: '<analysis>private reasoning</analysis>' }] };
  assert.equal(extractVisibleModelText(result), '');
  assert.equal(hasModelOutput(result), false);
});

test('counts a valid text-protocol tool request as model output', () => {
  const result = {
    content: [{
      type: 'text',
      text: '<ourhome_tool>{"name":"update_luze_autonomy_state","input":{"action":"complete","kind":"topic","id":"123"}}</ourhome_tool>',
    }],
  };
  assert.equal(extractVisibleModelText(result), '');
  assert.equal(hasModelOutput(result), true);
  assert.equal(getModelOutputDiagnostics(result).textToolCount, 1);
});

test('counts native tool-use blocks as model output', () => {
  const result = { content: [{ type: 'tool_use', name: 'example', input: {} }] };
  assert.equal(hasModelOutput(result), true);
});

test('supports OpenAI-style choices and string content', () => {
  assert.equal(
    extractVisibleModelText({ choices: [{ message: { content: 'choices reply' } }] }),
    'choices reply',
  );
  assert.equal(extractVisibleModelText({ content: 'string reply' }), 'string reply');
});

