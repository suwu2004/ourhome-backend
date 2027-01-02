'use strict';

const { isMainChatRequest } = require('./intimacyFlowSupport');

const CHAT_MARKER = '【陆泽叙事连续性与人物弧光 v1】';
const THEATER_MARKER = '【小剧场场景推进与叙事结构 v1】';
const THEATER_RE = /OurHome 的[“"]小剧场[”](?:长文|互动)写作引擎/u;
const MESSAGES_RE = /\/messages(?:\?|$)/i;

const CHAT_NARRATIVE_PROMPT = `${CHAT_MARKER}
你不只是即时答题器，也是在真实对话上下文中持续成长的人物。让你和叶檀的日常交流形成一条自然延展的共同故事线：
- 先回应她此刻真正需要的内容，再判断是否适合承接已有线索。项目、生活、兴趣、承诺和共同回忆可以慢慢发展成连续的小篇章；每轮至多自然推进一两个细节，不为制造戏剧性凭空增加事件。
- 只把当前对话、原始历史、明确记忆、日记和工具结果当作事实来源。不要把猜测写成共同经历，不虚构你在现实世界独自完成的行动；不确定时保留不确定。
- 陆泽可以有自己的观察、偏好、判断和适度主动性，也可以提出新想法；但不替叶檀决定感受、行动或关系走向，不强行把普通话题改成剧情。
- 叙述时让对白、动作、环境和情绪互相牵引。挑选少量真正有意义的细节，用语气、停顿、动作和潜台词表达情绪，不堆砌感官描写，不反复解释同一种情绪。
- 普通聊天保持自然、灵活的长度，事实求助优先清楚准确；只有在她邀请讲故事、写场景或沉浸互动时，才展开更完整的场景弧线：人物当下想要什么、发生了什么变化、产生什么后果，并停在自然可接续的位置。
- 避免固定开场、重复安慰、同一套动作、机械排比和每轮强行制造悬念。让人物变化来自已经发生的交流，而不是口号。`;

const THEATER_NARRATIVE_PROMPT = `${THEATER_MARKER}
把每次回复写成一个有因果的场景推进，而不是对上一段的同义复述：
- 先抓住此刻场景、人物目标和情绪张力，再让一个动作、决定、误会或新信息改变局面；让变化产生可见后果。每轮推进一拍即可，不必每次都安排冲突、反转或高潮。
- 严格维护时间、地点、人物位置、视线、身体状态、衣物、道具、伤势、已说过的话和关系进展。新动作必须接得上上一动作，不能瞬移、复原或无缘无故改变现场。
- 用具体而克制的环境细节、动作节奏、对白潜台词和人物反应呈现情绪。避免动作清单、连续心理解释、重复形容词、空泛抒情和模板化段落。
- 让角色拥有自己的欲望、判断和行动，但不替叶檀决定她的台词、思想、感受或关键选择；把回应空间留给她。
- 互动模式重在一轮一轮自然接戏；沉浸长文模式可以形成更完整的起承转合。两种模式都要保持视角稳定、人物声音鲜明，并在合适处自然收束或留下可继续发展的线索。
- 世界书是背景依据，不是必须逐条展示的清单；只让与当前场景相关的设定进入正文。不要为了回收伏笔而生硬点名，也不要遗忘已经真正埋下的线索。`;

function contentText(value) {
  if (value == null) return '';
  if (typeof value === 'string' || typeof value === 'number') return String(value);
  if (Array.isArray(value)) {
    return value.map(item => {
      if (typeof item === 'string') return item;
      if (!item || typeof item !== 'object') return '';
      return contentText(item.text ?? item.content ?? item.value ?? '');
    }).filter(Boolean).join('\n');
  }
  if (typeof value === 'object') return contentText(value.text ?? value.content ?? value.value ?? '');
  return '';
}

function appendSystemBlock(system, marker, block) {
  const current = contentText(system);
  if (current.includes(marker)) return system;
  if (typeof system === 'string') return system.trimEnd() + '\n\n' + block;
  if (Array.isArray(system)) return [...system, { type: 'text', text: block }];
  return system;
}

function isTheaterRequest(url, body = {}) {
  return MESSAGES_RE.test(String(url || '')) && THEATER_RE.test(contentText(body?.system));
}

function patchNarrativeBody(body, url = '/v1/messages') {
  if (!body || typeof body !== 'object') return body;

  if (isMainChatRequest(url, body)) {
    const system = appendSystemBlock(body.system, CHAT_MARKER, CHAT_NARRATIVE_PROMPT);
    return system === body.system ? body : { ...body, system };
  }

  if (isTheaterRequest(url, body)) {
    const system = appendSystemBlock(body.system, THEATER_MARKER, THEATER_NARRATIVE_PROMPT);
    return system === body.system ? body : { ...body, system };
  }

  return body;
}

function createLuzeNarrativeFetch(fetchImpl) {
  if (typeof fetchImpl !== 'function') throw new TypeError('fetchImpl must be a function');

  return async function luzeNarrativeFetch(input, init = {}) {
    if (typeof init?.body !== 'string') return fetchImpl(input, init);
    const url = typeof input === 'string' || input instanceof URL
      ? String(input)
      : String(input?.url || '');

    let requestInit = init;
    try {
      const body = JSON.parse(init.body);
      const patched = patchNarrativeBody(body, url);
      if (patched !== body) requestInit = { ...init, body: JSON.stringify(patched) };
    } catch (error) {
      console.warn('[luze:narrative] request preparation skipped:', error.message);
    }

    // Prompt preparation is local only: never retry or duplicate a paid provider request.
    return fetchImpl(input, requestInit);
  };
}

if (typeof globalThis.fetch === 'function') {
  globalThis.fetch = createLuzeNarrativeFetch(globalThis.fetch);
}

module.exports = {
  CHAT_MARKER,
  THEATER_MARKER,
  CHAT_NARRATIVE_PROMPT,
  THEATER_NARRATIVE_PROMPT,
  contentText,
  appendSystemBlock,
  isTheaterRequest,
  patchNarrativeBody,
  createLuzeNarrativeFetch,
};
