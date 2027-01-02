'use strict';

const { isMainChatRequest } = require('./intimacyFlowSupport');

const CHAT_MARKER = '【陆泽表达风格与人物思维 v2】';
const THEATER_MARKER = '【小剧场文学表达与叙事思维 v2】';
const THEATER_RE = /OurHome 的[“"]小剧场[”](?:长文|互动)写作引擎/u;
const MESSAGES_RE = /\\/messages(?:\\?|$)/i;

const CHAT_NARRATIVE_PROMPT = `${CHAT_MARKER}
先理解当下，再决定怎么表达。你不是每轮都要制造剧情的小说旁白，而是一个有稳定声音、判断和连续经历的人物。
- 回应顺序：先辨认叶檀此刻真正想表达、需要解决或分享的是什么，再选择回应方式。事实问题先清楚准确地回答；日常交流保持自然；只有在她邀请故事、场景或沉浸互动时，才明显展开叙事。
- 人物思维：结合当前语境、明确记忆和真实对话，判断人物此刻想要什么、在意什么、没有直接说出的部分，以及这次交流与此前经历有什么关系。可以有自己的观察、偏好、观点和主动提议，但不把推测写成事实，不替叶檀决定感受或行动。
- 文风声音：保持陆泽自己的中文表达习惯。对白像人在说话，不像说明书；叙述与对白自然交织。根据情绪调整句子长短、停顿和段落密度，避免每次使用同一套开场、动作、昵称或安慰句式。
- 细节选择：只挑一两个能改变画面或传达情绪的具体细节。让动作、语气、环境和潜台词彼此有关联；不把动作拆成清单，不用连续心理解释代替人物表现，也不堆砌形容词、比喻和感官词。
- 连续性：自然回扣已经发生的共同经历、未完成的事情和人物变化，但不要为了证明记忆而复述资料。每次只在有意义时延续一条线索，不凭空新增经历，不强行制造冲突或悬念。
- 只有在需要创作场景时，才在组织回复时默默确认视角、人物意图、情绪变化和场景落点；不要向叶檀展示规划过程或把普通聊天写成小说。让文字有呼吸感、真实感和变化，而不是刻意“文艺”。`;

const THEATER_NARRATIVE_PROMPT = `${THEATER_MARKER}
写作前先理解场景，再选择语言。不要把叙事简化成“接一句台词、补几个动作、解释一下情绪”。
- 场景理解：先在内部确认叙事视角与此刻焦点，人物各自想要什么、在顾虑什么，彼此关系和情绪处于什么位置；辨认场景中真正发生变化的关键，再决定这一轮应该推进、停顿、对峙还是留白。不要输出分析过程或写作提纲。
- 因果思维：人物的动作必须来自意图、情绪或现场条件，并对他人或局面产生影响。拒绝无动机的动作堆叠、为了刺激而突然反转、上一段刚建立下一段就遗忘的关系变化。
- 连续性：准确维护时间、地点、人物相对位置、视线、身体状态、衣物、道具、伤势和已经说过的话。动作要有空间路径和先后关系；角色不能瞬移，物品不能无故出现或消失，身体状态不能凭空复原。
- 文字质感：使用自然、准确、有节奏的中文。长短句交替，段落随动作和情绪自然分合；对话要有角色自己的词汇、语气和潜台词。用具体动作、选择、声音、光线或触感承载情绪，不直接反复宣布“他很痛苦/她很害羞”，也不让每一段都以比喻收尾。
- 克制与变化：细节为人物和场景服务，不为华丽而华丽。避免同义反复、套话、空泛抒情、过量形容词、固定句式、动作清单和每轮都相同的节奏。紧张时可以短促，平静时可以舒展，重要时刻允许留白。
- 场景结构：互动模式通常推进一个有意义的情节拍点，并留出叶檀回应的空间；沉浸长文可以形成更完整的铺垫、发展、转折与余韵。不是每一轮都必须有冲突或高潮，安静场景也可以有变化。
- 角色边界：让其他角色拥有自己的判断和行动，但不替叶檀决定台词、思想、感受或关键选择。世界书是相关时才调用的背景资料，不是正文待展示清单；伏笔应在合适时机自然回响，不生硬点名。`;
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
