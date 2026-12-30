'use strict';

const { isMainChatRequest } = require('./intimacyFlowSupport');
const { loadAutonomyPromptBlock } = require('./luzeAutonomyCore');

const previousFetch = globalThis.fetch;
const MARKER = '【陆泽的自主性与对话连续性 v1】';

function requestUrl(input) {
  return typeof input === 'string' || input instanceof URL
    ? String(input)
    : String(input?.url || '');
}

function appendSystemBlock(system, block) {
  if (typeof system === 'string') {
    if (system.includes(MARKER)) return system;
    return system.trimEnd() + '\n\n' + block;
  }
  if (Array.isArray(system)) {
    const exists = system.some(item => {
      if (typeof item === 'string') return item.includes(MARKER);
      return String(item?.text || item?.content || '').includes(MARKER);
    });
    return exists ? system : [...system, { type: 'text', text: block }];
  }
  return system;
}

function patchMainChatBody(body, block) {
  if (!isMainChatRequest('/v1/messages', body)) return body;
  const system = appendSystemBlock(body.system, block);
  if (system === body.system) return body;
  return { ...body, system };
}

function createAutonomyPromptFetch(fetchImpl) {
  if (typeof fetchImpl !== 'function') throw new TypeError('fetchImpl must be a function');

  return async function autonomyPromptFetch(input, init = {}) {
    if (typeof init?.body !== 'string' || !/\/messages(?:\?|$)/i.test(requestUrl(input))) {
      return fetchImpl(input, init);
    }

    let body;
    try {
      body = JSON.parse(init.body);
    } catch {
      return fetchImpl(input, init);
    }

    if (!isMainChatRequest(requestUrl(input), body)) return fetchImpl(input, init);
    if (String(Array.isArray(body.system) ? body.system.map(item => item?.text || item?.content || '').join('\n') : body.system || '').includes(MARKER)) {
      return fetchImpl(input, init);
    }

    const block = await loadAutonomyPromptBlock();
    const patched = patchMainChatBody(body, block);
    if (patched === body) return fetchImpl(input, init);

    return fetchImpl(input, { ...init, body: JSON.stringify(patched) });
  };
}

if (typeof previousFetch === 'function') {
  globalThis.fetch = createAutonomyPromptFetch(previousFetch);
}

module.exports = {
  MARKER,
  requestUrl,
  appendSystemBlock,
  patchMainChatBody,
  createAutonomyPromptFetch,
};
