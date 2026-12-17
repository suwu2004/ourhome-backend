'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { maybeEnableThinking, modelSupportsNativeThinking, enrichResponseBody } = require('../theaterThinkingPatch');


test('Theater compatibility wrapper does not resend a provider request after AbortError', async () => {
  const { createTheaterThinkingFetch } = require('../theaterThinkingPatch');
  let attempts = 0;
  const abort = new Error('This operation was aborted');
  abort.name = 'AbortError';
  const wrapped = createTheaterThinkingFetch(async () => {
    attempts += 1;
    throw abort;
  });
  const body = {
    model: 'claude-hybrid2',
    system: '普通日记生成',
    messages: [{ role: 'user', content: '请写日记。' }],
  };

  await assert.rejects(
    wrapped('https://provider.example/v1/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
    error => error === abort,
  );
  assert.equal(attempts, 1);
});

test('Theater compatibility wrapper sends the original request once when local JSON preparation fails', async () => {
  const { createTheaterThinkingFetch } = require('../theaterThinkingPatch');
  let attempts = 0;
  let receivedInit = null;
  const wrapped = createTheaterThinkingFetch(async (_input, init) => {
    attempts += 1;
    receivedInit = init;
    return new Response('ok', { status: 200 });
  });
  const init = { method: 'POST', body: '{invalid-json' };
  const response = await wrapped('https://provider.example/v1/messages', init);

  assert.equal(response.status, 200);
  assert.equal(attempts, 1);
  assert.equal(receivedInit, init);
});

test('Theater keeps native thinking disabled even for thinking-capable model names', () => {
  const body = {
    model: 'claude-opus-4-6',
    system: 'OurHome 的“小剧场”互动写作引擎',
    messages: [{ role: 'user', content: '接着演。' }],
    max_tokens: 1000,
  };
  assert.equal(modelSupportsNativeThinking(body.model), true);
  assert.equal(maybeEnableThinking(body).thinking, undefined);
  assert.equal(maybeEnableThinking(body), body);
});

test('Theater does not force thinking onto ordinary models', () => {
  const body = {
    model: 'claude-haiku-3-5',
    system: 'OurHome 的“小剧场”互动写作引擎',
    messages: [{ role: 'user', content: '接着演。' }],
  };
  assert.equal(modelSupportsNativeThinking(body.model), false);
  assert.equal(maybeEnableThinking(body).thinking, undefined);
});

test('Theater response exposes native reasoning without changing the visible reply text', () => {
  const body = {
    assistant_message: { role: 'assistant', content: '他抬眼看向你。' },
  };
  const patch = require('../theaterThinkingPatch');
  patch.remember(body.assistant_message.content, '我先接住她刚才的动作，再自然推进。');
  const result = enrichResponseBody(body);
  assert.equal(result.assistant_message.reasoning_content, '我先接住她刚才的动作，再自然推进。');
  assert.equal(result.assistant_message.content, body.assistant_message.content);
});
