'use strict';

const WORKING_MEMORY_WINDOW_HOURS = 72;

function compact(value, max) {
  return String(value || '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function clampImportance(value) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) return 2;
  return Math.max(1, Math.min(5, parsed));
}

const EXPLICIT_INCOMPLETE_RE = /(?:还没(?:有)?(?:完成|做完|处理|解决|改好|修好|提交|发出|收到|回复|确认)|尚未(?:完成|解决|处理|提交|确认)|仍在(?:等|等待|处理|跟进)|待(?:回复|反馈|确认|审核|验收|处理|提交)|等(?:待)?[^。！？!?]{0,16}(?:回复|反馈|结果|确认|报价|截图|验收)|后续(?:还要|需要|继续)|下一步(?:要|需要)|还需要(?:检查|核对|修改|处理|完成|提交|部署|测试|跟进))/i;
const EXPLICIT_WORK_REQUEST_RE = /(?:帮我|帮忙|请你|麻烦你|检查一下|核对一下|排查一下|修(?:一下|下|好)?|改(?:一下|下|好)?|优化(?:一下)?|部署(?:一下)?|上线(?:一下)?|制作(?:一下)?|整理(?:一下)?|润色(?:一下)?|处理(?:一下)?|解决(?:一下)?|测试(?:一下)?|查一下|看一下)/i;
const PROJECT_CONTEXT_RE = /(?:OurHome|API|模型|数据库|记忆|页面|界面|部署|代码|功能|同步|连接|报错|故障|上传|下载|教案|课件|论文|备课|考试|报名|工作|项目)/i;
const PROJECT_ISSUE_RE = /(?:问题|异常|故障|失败|报错|不正常|不更新|不保存|太多|过多|堆积|又有了|连接中|用不了|打不开|没有反应|出错|卡住)/i;
const FUTURE_ACTION_RE = /(?:明天|后天|周末|下周|稍后|待会|之后|月底).{0,24}(?:要|准备|计划|必须|需要|提交|报名|考试|面试|预约|联系|检查|修改|完成|处理|部署|测试)/i;
const LONG_TERM_MEMORY_INTENT_RE = /(?:记住|记下来|长期记忆|稳定偏好|喜欢|不喜欢|界限|习惯)/i;
const ASSISTANT_PENDING_RE = /(?:我(?:现在|马上|先|会|来|这就)|正在|还没|接下来|下一步|待会|之后|需要再|还要|再(?:看|改|查|试|弄|做|测)|等.{0,12}(?:完成|部署|上线|回复|反馈|确认|结果)|先.{0,16}再)/i;
const ASSISTANT_COMPLETED_RE = /(?:已经(?:完成|做完|处理好|解决|改好|修好|上线|部署|提交|确认|回复|收到|看完)|(?:改好了|修好了|上线了|部署好了|处理好了|解决了|完成了|做完了|看完了|提交成功|测试通过))/i;

function isExplicitOpenThread({ shouldContinue, userText, assistantText } = {}) {
  if (shouldContinue !== true) return false;
  const user = compact(userText, 1200);
  const assistant = compact(assistantText, 1200);
  if (!user || ASSISTANT_COMPLETED_RE.test(assistant)) return false;
  if (EXPLICIT_INCOMPLETE_RE.test(user) || FUTURE_ACTION_RE.test(user)) return true;
  if (LONG_TERM_MEMORY_INTENT_RE.test(user) && !EXPLICIT_INCOMPLETE_RE.test(user) && !FUTURE_ACTION_RE.test(user)) {
    return false;
  }
  if (EXPLICIT_WORK_REQUEST_RE.test(user)) {
    return ASSISTANT_PENDING_RE.test(assistant);
  }
  return PROJECT_CONTEXT_RE.test(user)
    && PROJECT_ISSUE_RE.test(user)
    && ASSISTANT_PENDING_RE.test(assistant);
}

function normalizeMemoryEventChain(value = {}) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const fields = ['trigger', 'context', 'user_action', 'assistant_action', 'outcome', 'next_step'];
  const chain = {};
  for (const field of fields) {
    const text = compact(value[field], 180);
    if (text) chain[field] = text;
  }
  return Object.keys(chain).length ? chain : null;
}

function normalizeJournalMark(value = {}, context = {}) {
  const summary = compact(value.summary, 620);
  const shouldRemember = Boolean(value.should_remember);
  // A model's "continue" flag is not sufficient. Only an explicitly unfinished,
  // actionable request or a concrete waiting/incomplete state remains open.
  // A conversational detail that may be referenced later is not an open task.
  const shouldContinue = isExplicitOpenThread({
    shouldContinue: value.should_continue === true,
    userText: context.userText,
    assistantText: context.assistantText,
  });
  const shouldStore = value.should_store === true;
  return {
    summary,
    importance: clampImportance(value.importance),
    shouldContinue,
    shouldRemember,
    shouldStore: Boolean(summary) && shouldStore,
    eventChain: normalizeMemoryEventChain(value.event_chain),
  };
}

function workingMemoryCutoff(now = new Date()) {
  return new Date(now.getTime() - WORKING_MEMORY_WINDOW_HOURS * 60 * 60 * 1000).toISOString();
}

function workingMemoryExpiry(now = new Date()) {
  return new Date(now.getTime() + WORKING_MEMORY_WINDOW_HOURS * 60 * 60 * 1000).toISOString();
}

// The chat prompt historically queried memory_marks with `should_continue=true`.
// That is correct for unfinished threads, but it accidentally hid short-lived facts
// that the journal model explicitly chose to store (for example a meal from yesterday).
// Keep the database schema stable and broaden only the dedicated 72h working-memory
// query to include all active/continued marks in that window. The memory-log page,
// which is a user-facing list of unfinished threads, keeps its original semantics.
const previousFetch = globalThis.fetch;

function requestMethod(input, init = {}) {
  return String(init?.method || input?.method || 'GET').toUpperCase();
}

function requestUrl(input) {
  if (typeof input === 'string' || input instanceof URL) return String(input);
  return String(input?.url || '');
}

function isWorkingMemoryMarksRead(input, init = {}) {
  if (requestMethod(input, init) !== 'GET') return false;
  const raw = requestUrl(input);
  if (!raw) return false;
  try {
    const url = new URL(raw);
    if (!/\/rest\/v1\/memory_marks$/i.test(url.pathname)) return false;
    const query = url.search;
    return /(?:created_at|updated_at)=gte\./i.test(query)
      && /expires_at\.(?:is\.null|gt\.)/i.test(query)
      && /should_continue=eq\.true/i.test(query);
  } catch {
    return false;
  }
}

function broadenWorkingMemoryRead(input, init = {}) {
  const raw = requestUrl(input);
  if (!raw) return null;
  try {
    const url = new URL(raw);
    url.searchParams.delete('should_continue');
    return url.toString();
  } catch {
    return null;
  }
}

function markStoreMetadata(input, init = {}) {
  if (requestMethod(input, init) !== 'POST') return null;
  const raw = requestUrl(input);
  if (!/\/rest\/v1\/memory_marks$/i.test(raw)) return null;
  const body = init?.body;
  if (typeof body !== 'string') return null;
  try {
    const parsed = JSON.parse(body);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    parsed.metadata = {
      ...(parsed.metadata && typeof parsed.metadata === 'object' ? parsed.metadata : {}),
      should_store: true,
    };
    return JSON.stringify(parsed);
  } catch {
    return null;
  }
}

if (typeof previousFetch === 'function') {
  globalThis.fetch = async function memoryJournalPolicyFetch(input, init = {}) {
    if (isWorkingMemoryMarksRead(input, init)) {
      const broadenedUrl = broadenWorkingMemoryRead(input, init);
      if (broadenedUrl) return previousFetch(broadenedUrl, init);
    }

    const metadataBody = markStoreMetadata(input, init);
    if (metadataBody) return previousFetch(input, { ...init, body: metadataBody });
    return previousFetch(input, init);
  };
}

module.exports = {
  WORKING_MEMORY_WINDOW_HOURS,
  normalizeJournalMark,
  isExplicitOpenThread,
  workingMemoryCutoff,
  workingMemoryExpiry,
};
