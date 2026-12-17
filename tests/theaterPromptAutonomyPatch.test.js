'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { createTheaterPromptAutonomyFetch, MARKER } = require('../theaterPromptAutonomyPatch');

test('Theater prompt preparation does not resend a provider POST after AbortError', async () => {
  let attempts = 0;
  const abort = new Error('This operation was aborted');
  abort.name = 'AbortError';
  const wrapped = createTheaterPromptAutonomyFetch(async () => {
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

test('Theater prompt preparation sends the original request once when local JSON parsing fails', async () => {
  let attempts = 0;
  let receivedInit = null;
  const wrapped = createTheaterPromptAutonomyFetch(async (_input, init) => {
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

test('Theater body is prepared before a single provider attempt', async () => {
  let attempts = 0;
  let sentBody = null;
  const wrapped = createTheaterPromptAutonomyFetch(async (_input, init) => {
    attempts += 1;
    sentBody = JSON.parse(init.body);
    return new Response('ok', { status: 200 });
  });
  const body = {
    model: 'claude-sonnet-4-5',
    system: 'OurHome 的“小剧场”互动写作引擎',
    messages: [{ role: 'user', content: '接着演。' }],
  };
  await wrapped('https://provider.example/v1/messages', {
    method: 'POST',
    body: JSON.stringify(body),
  });

  assert.equal(attempts, 1);
  assert.match(sentBody.system, new RegExp(MARKER));
});
