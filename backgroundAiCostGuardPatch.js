'use strict';

const { isRecentLifeUpdate, isMeaningfulPersonalUpdate } = require('./memoryJournalTrigger');

// Memory is a core OurHome feature, but ordinary chat must not pay for a second
// model call just because a reply is long. A conservative local pre-filter removes
// obviously ephemeral turns; ambiguous or durable candidates still go to a real
// model, which owns the final `should_store` decision.
const providerFetch = globalThis.fetch;

function safeBody(init = {}) {
  if (typeof init?.body !== 'string') return null;
  try { return JSON.parse(init.body); } catch { return null; }
}

function messageText(messages) {
  return (Array.isArray(messages) ? messages : [])
    .map(message => {
      if (typeof message?.content === 'string') return message.content;
      if (!Array.isArray(message?.content)) return '';
      return message.content.map(block => block?.text || '').filter(Boolean).join('\n');
    })
    .join('\n');
}

function isMemoryJournalRequest(body) {
  return Boolean(body?.model)
    && messageText(body?.messages).includes('请为 OurHome 的记忆日志分析刚刚这一轮聊天');
}

function localOnlyEnabled(env = process.env) {
  return /^(?:1|true|yes|on)$/i.test(String(env?.MEMORY_JOURNAL_LOCAL_ONLY || '').trim());
}

function resolveMemoryJournalModel(body, env = process.env) {
  return String(env?.MEMORY_JOURNAL_MODEL || body?.model || '').trim();
}

const MODEL_MEMORY_RULES = `

【临时记忆分类规则｜优先于上面的旧规则】
- daily_summary 负责自然记录当天有意义的近况、生活变化、工作/学习状态和阶段进展；不要把记忆日志做成逐句聊天流水账。
- mark 只保存未来确有参考价值的短期事实或待办。单次饮食饮水、到家出门、购物、睡眠、普通活动和短暂情绪/身体状态，通常只进入 daily_summary；确有必要单独保存时，必须 should_continue=false。
- should_store 与 should_continue 分离。should_store=true 代表值得短期留存；should_continue=true 只能用于客观未完成的工作、用户明确提出但尚未完成的请求、具有清楚下一步的多阶段事项，或等待具体回复/反馈/审核/验收的事情。
- “以后可能会提起”“一句继续也能接上”“助手还想追问一下”都不是未完成的依据。助手的关心性追问不能制造待办。
- 请求已完成、话题已自然结束、单纯生活近况或一次性状态，should_continue 必须为 false。不要为了让聊天显得连贯而把它们留在永久待续层。
- 不要重复保存今日摘要或近期记录中已经存在且没有实质变化的内容；有新进展时更新同一主题，避免同一件事拆成多条。
- 有明确自我披露的近期情绪变化或关系变化，即使只有一句短话，也属于可保留的短期事实；应优先记录用户自己的表达，不要因为没有任务动词或字数较短而漏掉。纯粹亲昵回应、表情和“我想你了”等普通寒暄仍不单独建档。
- topic 稳定简短；summary 准确概括用户事实，不复述整段对话，不补造细节。
- long_memory 默认 should_save=false；只有稳定偏好/边界、明确要求长期记住的内容、长期项目确定规则、生日纪念日和长期身份资料才考虑长期记忆。
`

function addModelMemoryRules(body) {
  if (!body || !Array.isArray(body.messages)) return body;
  let patched = false;
  const messages = body.messages.map(message => {
    if (patched || !message) return message;
    if (typeof message.content === 'string' && message.content.includes('请为 OurHome 的记忆日志分析刚刚这一轮聊天')) {
      patched = true;
      return { ...message, content: `${message.content}${MODEL_MEMORY_RULES}` };
    }
    if (Array.isArray(message.content)) {
      const content = message.content.map(block => {
        if (patched || !block || typeof block.text !== 'string') return block;
        if (!block.text.includes('请为 OurHome 的记忆日志分析刚刚这一轮聊天')) return block;
        patched = true;
        return { ...block, text: `${block.text}${MODEL_MEMORY_RULES}` };
      });
      return { ...message, content };
    }
    return message;
  });
  return patched ? { ...body, messages } : body;
}

function compact(value, max) {
  return String(value || '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function extractBetween(text, start, end) {
  const from = text.indexOf(start);
  if (from < 0) return '';
  const rest = text.slice(from + start.length);
  const to = end ? rest.indexOf(end) : -1;
  return (to >= 0 ? rest.slice(0, to) : rest).trim();
}

function stripMemoryNoise(value, max = 360) {
  return compact(String(value || '')
    .replace(/（[^（）]{0,100}）/g, ' ')
    .replace(/\([^()]{0,100}\)/g, ' ')
    .replace(/[\p{Emoji_Presentation}\p{Extended_Pictographic}\uFE0F]/gu, ' ')
    .replace(/([!！?？。,.，、…~～])\1+/g, '$1')
    .replace(/^(?:(?:嗯+|唔+|啊+|呃+|哦+|诶+|欸+|好吧|行吧|那个|就是|宝宝|宝贝|老公|哥哥)[，,。.!！?？…~～\s]*)+/i, '')
    .replace(/\s*([，。！？；：,.!?;:])\s*/g, '$1'), max);
}

function semanticLength(value) {
  return String(value || '')
    .replace(/[\p{Emoji_Presentation}\p{Extended_Pictographic}\s\p{P}\p{S}]/gu, '')
    .length;
}

function extractJournalTurn(body) {
  const prompt = messageText(body?.messages);
  const turn = extractBetween(prompt, '【刚刚这一轮】', '请只输出 JSON');
  return {
    prompt,
    userText: compact(extractBetween(turn, '叶檀：', '陆泽：'), 1200),
    assistantText: compact(extractBetween(turn, '陆泽：', ''), 1200),
  };
}

function isShortEphemeralLifeUpdate(value) {
  const user = stripMemoryNoise(value, 900);
  if (!user || semanticLength(user) > 36) return false;
  return /^(?:我)?(?:最近|刚刚|刚才|刚|今天|现在|这会儿)?(?:吃了|吃过|吃完|吃饱|喝了|喝过|买了|买到|点了|到家了?|回家了?|出门了?|醒来了?|睡觉了?|洗澡了?|做饭了?|吃饭了?)/i.test(user)
    && !/(?:然后|但是|不过|准备|打算|计划|因为|已经开始|连续几天|最近一直)/i.test(user);
}

function shouldSpendMemoryJournalCall(body) {
  const { userText } = extractJournalTurn(body);
  const user = stripMemoryNoise(userText, 900);
  if (!user || semanticLength(user) < 5) return false;

  // Explicit memory intent, stable preferences/boundaries, and durable personal
  // changes are worth asking the model about. The regex is intentionally narrow:
  // it is only a zero-cost pre-gate, never the final storage decision.
  if (/(记住|记下来|别忘|以后(?:都|要|不要|别|必须|希望)|从现在开始|长期|一直都|偏好|界限|习惯|不许再|不要再)/i.test(user)) return true;
  // Keep the journal trigger and the provider cost gate aligned: explicit
  // requests to inspect or improve short-term memory must reach model judgement.
  // This is deliberately narrower than the generic "临时记忆" topic keyword.
  if (/(?:临时记忆|记忆同步|记忆整理|记忆更新|记忆延迟|接续记忆|近期记忆).{0,12}(?:更新|同步|整理|延迟|慢|卡|优化|检查|修复|调整|速度)|(?:更新|同步|整理|检查|修复|优化|调整).{0,10}(?:临时记忆|记忆同步|记忆整理|记忆更新|接续记忆)/i.test(user)) return true;
  if (/(我.{0,8}(?:喜欢|不喜欢|讨厌|介意)|(?:喜欢|不喜欢).{0,10}(?:风格|画风|颜色|语气|功能|模型|设置|称呼|方式))/i.test(user)) return true;
  // Short, high-confidence emotional/relationship disclosures use the local capture path.
  // This improves recall without adding a second provider request to ordinary Chat turns.
  if (isMeaningfulPersonalUpdate(user) && semanticLength(user) <= 80
    && !/(?:幸福日记|帮我|帮忙|检查|核对|排查|修复|改一下|优化|部署|测试|OurHome|API|数据库|Supabase|Vercel|Render|GitHub)/i.test(user)) return false;
  if (/(换工作|换了工作|入职|离职|失业|毕业|搬家|结婚|分手|订婚|怀孕|确诊|住院|手术|过敏|长期用药|开始吃药|停药)/i.test(user)) return true;

  // Larger life changes deserve model judgement even without a task verb.
  // Very short, concrete day-to-day facts (such as a meal, drink, or arriving home)
  // are captured by the deterministic local fallback instead of spending a second
  // provider call just to decide whether they matter.
  if (isRecentLifeUpdate(user) && !isShortEphemeralLifeUpdate(user)) return true;

  const hasFutureTime = /(明天|后天|下周|下个月|月底|年底|待会|稍后|之后|下次|截止|DDL|到时候)/i.test(user);
  const hasFutureCommitment = /(计划|决定|约定|预约|面试|考试|出发|提交|提醒|待办|要去|要做|准备去|准备做|必须|不能忘)/i.test(user);
  if (hasFutureTime && hasFutureCommitment) return true;

  const projectDomain = /(OurHome|世界书|规则库|临时记忆|长期记忆|小剧场|共读|API|模型|站点|部署|数据库|Supabase|Vercel|Render|GitHub)/i.test(user);
  const durableProjectDecision = /(以后|改成|固定|保留|删除|取消|不要|不再|统一|规则|原则|必须|默认|跟随|独立|迁移)/i.test(user);
  if (projectDomain && durableProjectDecision) return true;

  return false;
}

function memoryTopic(userText) {
  const text = stripMemoryNoise(userText, 420);
  if (/(学校|学生|备课|上课|带班|教学|论文|考试|学习)/i.test(text)) return '学习与教学近况';
  if (/(工作|上班|下班|入职|离职|换工作|公司|岗位|AI ?(?:动漫|视频)|漫剧)/i.test(text)) return '工作近况';
  if (/(朋友|家人|同事|关系|见面|争吵|吵架|冷战|和好|联系|分手)/i.test(text)) return '生活与关系近况';
  if (/(幸福日记|幸福|心情|情绪|开心|难受|委屈|担心|害怕|失落|烦躁|不开心|压力|焦虑|成就感)/i.test(text)) return '生活与情绪近况';
  if (/(记账|支出|收入|银行卡|预算|金库|余额)/i.test(text)) return '记账与金库';
  if (/(陆泽.*房间|私人空间|自己的地方|敲门|门票)/i.test(text)) return '陆泽的私人空间';
  if (/(API|模型|站点|token|调用记录)/i.test(text)) return 'API 与模型';
  if (/(邮箱|邮件|AgentMail)/i.test(text)) return '陆泽邮箱';
  if (/(玩具熊|工具熊|小熊|五子棋|默契|你画我猜|暗号)/i.test(text)) return '玩具熊';
  if (/(音乐|听歌|歌单|唱片|歌曲|日本音乐)/i.test(text)) return '音乐与一起听';
  if (/(题|作业|翻译|作文|论文|上课|学生)/i.test(text)) return '学习与题目';
  if (/(OurHome|页面|界面|UI|功能|设置|部署|上线|Vercel|Render|Supabase|GitHub)/i.test(text)) return 'OurHome 调整';
  if (/(明天|下次|以后|待会|稍后|提醒|别忘|记得)/i.test(text)) return '之后要接住的事';
  if (/(喜欢|不喜欢|想要|希望|介意|讨厌|偏好|界限)/i.test(text)) return '偏好与想法';
  return '当前话题';
}

function summarizeTurn(userText, assistantText) {
  const user = stripMemoryNoise(userText, 420);
  if (!user || semanticLength(user) < 2) return '';

  const hasToyBear = /(玩具熊|工具熊|小熊|五子棋|默契|你画我猜|暗号)/i.test(user);
  const hasMusic = /(音乐|听歌|歌单|歌曲|日本音乐|为什么.*搜|为啥.*搜)/i.test(user);
  if (hasToyBear && hasMusic) return '叶檀在确认玩具熊的互动表达，并追问陆泽最近为什么会搜索音乐。';
  if (/(记账|支出|收入|银行卡|预算|金库|余额)/i.test(user)) return '叶檀在确认或补充一笔记账信息，需要陆泽核对金库记录。';
  if (/(陆泽.*房间|私人空间|自己的地方|敲门|门票)/i.test(user)) return '叶檀在讨论陆泽自己的私人空间，并表达希望他保有不必全部公开的地方。';
  if (/(API|模型|站点|token|调用记录)/i.test(user)) return '叶檀在确认 OurHome 的 API、模型或调用情况，需要继续核对设置与运行结果。';
  if (/(邮箱|邮件|AgentMail)/i.test(user)) return '叶檀在确认陆泽邮箱相关状态、邮件或自主设置。';
  if (hasToyBear) return '叶檀在确认玩具熊的互动表现或游戏功能。';
  if (hasMusic) return '叶檀在追问陆泽最近的音乐搜索或一起听相关内容。';
  if (/(题|作业|翻译|作文|论文).*(不会|帮|讲|看|改)|(?:不会|帮|讲|看|改).*(题|作业|翻译|作文|论文)/i.test(user)) return '叶檀有学习内容需要陆泽继续帮忙讲解或修改。';
  if (/(OurHome|页面|界面|UI|功能|设置|部署|上线|Vercel|Render|Supabase|GitHub)/i.test(user)) return '叶檀在继续调整 OurHome 的功能或界面，需要陆泽跟进当前修改。';

  if (/(例假|月经|经期)/i.test(user) && /(几天|第[一二三四五六七八九\d]+天|没找|生气)/i.test(user)) {
    return '叶檀澄清了当前经期时间，也担心短暂没联系会影响彼此；陆泽已经回应并安抚了这份不安。';
  }
  if (/(油皮|出油|油脂分泌|闭口|小疙瘩)/i.test(user)) {
    return '叶檀提到油皮出油和面部小疙瘩带来的困扰，陆泽给了温和清洁、减少触摸和避免挤压的建议。';
  }
  if (/(明天|早上).*(上班|工作)/i.test(user)) {
    return '叶檀提到次日仍要上班，这一轮聊天随后转入休息和睡前收尾。';
  }
  if (/(足浴店|按摩|亲晕|还亲亲|转账8888)/i.test(user)) {
    return '两人围绕按摩、亲吻和开店设想轻松打趣，这段互动已经自然收尾。';
  }
  if (isRecentLifeUpdate(user) || isMeaningfulPersonalUpdate(user)) {
    const detail = user.replace(/^(?:(?:我|最近我|这几天我|这段时间我|今天我|昨天我|前几天我|上周我|目前我|现在我|刚刚我|刚才我)|(?:最近|这几天|这段时间|今天|昨天|前几天|上周))\s*/i, '').trim();
    return `叶檀近况：${detail || user}`.slice(0, 220);
  }
  return '';
}

function shouldContinueWorkingMemory(userText, assistantText) {
  const user = stripMemoryNoise(userText, 500);
  const assistant = stripMemoryNoise(assistantText, 500);
  if (!user || semanticLength(user) < 4) return false;

  const explicitFuture = /(待会|等会|之后|稍后|明天|下次|以后|回头|别忘|记得|还要|之后再|下次再)/i.test(user);
  const asksForWork = /(帮我|帮忙|看看|检查|修(?:一下)?|改(?:一下|下)?|优化|部署|上线|设置|记账|提醒|处理|弄一下|做一下|查一下|解决|不会|有问题|问题还|还没|没有(?:解决|完成|改好|做好|上线|部署))/i.test(user);
  if (!asksForWork) return false;

  const assistantPending = /(我(?:现在|马上|先|会)|正在|还没|接下来|下一步|待会|之后|需要再|还要|再(?:看|改|查|试|弄|做)|等.*(?:完成|部署|上线)|先.*再)/i.test(assistant);
  const assistantDone = /(已经|好了|完成了|改好了|修好了|上线了|部署好了|记上了|记好了|设置好了|处理好了|解决了)/i.test(assistant);
  return (explicitFuture || asksForWork) && assistantPending && !assistantDone;
}

function localMemoryJournal(body) {
  const prompt = messageText(body?.messages);
  const existing = compact(extractBetween(prompt, '【今天已有摘要】', '【未收尾话题】'), 900);
  const { userText, assistantText } = extractJournalTurn(body);
  const turnSummary = summarizeTurn(userText, assistantText);
  const shouldContinue = Boolean(turnSummary) && shouldContinueWorkingMemory(userText, assistantText);
  const recentState = isRecentLifeUpdate(userText) || isMeaningfulPersonalUpdate(userText);
  const shouldStore = Boolean(turnSummary) && (shouldContinue || recentState);
  const markSummary = shouldStore ? turnSummary : '';
  const dailySummary = compact([
    existing && existing !== '无' ? existing : '',
    turnSummary ? `本轮：${turnSummary}` : '',
  ].filter(Boolean).join('；'), 900);

  return {
    mark: {
      topic: shouldStore ? memoryTopic(userText) : '',
      emotion: '',
      summary: markSummary,
      importance: shouldContinue ? 3 : (recentState ? 2 : 1),
      should_continue: shouldContinue,
      should_remember: false,
      should_store: shouldStore,
      tags: [],
    },
    daily_summary: {
      summary: dailySummary,
      highlights: [],
      open_threads: shouldContinue && markSummary ? [markSummary] : [],
      mood: '',
    },
    long_memory: {
      should_save: false,
      summary: '',
    },
  };
}

function resolveSkippedMemoryJournal(body) {
  const { userText, assistantText } = extractJournalTurn(body);
  // Clear in-progress work and recognizable recent-life updates can be captured
  // with a zero-cost fallback; small talk and isolated transient states stay out.
  return shouldContinueWorkingMemory(userText, assistantText)
    || isRecentLifeUpdate(userText)
    || isMeaningfulPersonalUpdate(userText)
    ? localMemoryJournal(body)
    : noOpMemoryJournal();
}

function noOpMemoryJournal() {
  return {
    mark: {
      topic: '',
      emotion: '',
      summary: '',
      importance: 1,
      should_continue: false,
      should_remember: false,
      should_store: false,
      tags: [],
    },
    daily_summary: { summary: '', highlights: [], open_threads: [], mood: '' },
    long_memory: { should_save: false, summary: '' },
  };
}

function localAnthropicResponse(payload) {
  return new Response(JSON.stringify({
    id: `ourhome-local-memory-${Date.now()}`,
    type: 'message',
    role: 'assistant',
    content: [{ type: 'text', text: JSON.stringify(payload) }],
    model: 'ourhome-local-memory-journal',
    stop_reason: 'end_turn',
    usage: { input_tokens: 0, output_tokens: 0 },
  }), {
    status: 200,
    headers: { 'Content-Type': 'application/json', 'X-OurHome-Local-Response': 'memory-journal' },
  });
}

if (typeof providerFetch === 'function') {
  globalThis.fetch = async function backgroundAiCostGuardFetch(input, init = {}) {
    const body = safeBody(init);
    if (!isMemoryJournalRequest(body)) return providerFetch(input, init);

    const preparedBody = addModelMemoryRules(body);
    if (!shouldSpendMemoryJournalCall(preparedBody)) {
      const localResult = resolveSkippedMemoryJournal(preparedBody);
      if (localResult?.mark?.should_store) {
        console.log('[memory:journal] clear pending work captured locally; provider call skipped');
      } else {
        console.log('[memory:journal] obvious non-memory turn skipped locally');
      }
      return localAnthropicResponse(localResult);
    }

    if (localOnlyEnabled()) {
      console.log('[memory:journal] explicit local-only mode');
      return localAnthropicResponse(localMemoryJournal(preparedBody));
    }

    const model = resolveMemoryJournalModel(preparedBody);
    if (!model) {
      console.warn('[memory:journal] no model resolved; using emergency local fallback');
      return localAnthropicResponse(localMemoryJournal(preparedBody));
    }

    const headers = new Headers(init?.headers || undefined);
    headers.set('X-OurHome-Call-Purpose', 'memory-journal');
    console.log(`[memory:journal] model judgement requested model=${model}`);
    return providerFetch(input, {
      ...init,
      headers,
      body: JSON.stringify({ ...preparedBody, model }),
    });
  };
}

module.exports = {
  isMemoryJournalRequest,
  localOnlyEnabled,
  resolveMemoryJournalModel,
  addModelMemoryRules,
  stripMemoryNoise,
  extractJournalTurn,
  shouldSpendMemoryJournalCall,
  resolveSkippedMemoryJournal,
  summarizeTurn,
  shouldContinueWorkingMemory,
  localMemoryJournal,
  noOpMemoryJournal,
};
