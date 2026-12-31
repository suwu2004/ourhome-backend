'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  WORKING_MEMORY_WINDOW_HOURS,
  normalizeJournalMark,
  isExplicitOpenThread,
  workingMemoryCutoff,
  workingMemoryExpiry,
} = require('../memoryJournalPolicy');
const { broadenWorkingMemoryList } = require('../memoryLayerPatch');

const server = fs.readFileSync(path.resolve(__dirname, '..', 'server.js'), 'utf8');

test('working memory requires a real summary and an explicit model store decision', () => {
  assert.equal(normalizeJournalMark({ should_store: true, importance: 3 }).shouldStore, false);
  assert.equal(normalizeJournalMark({ summary: '普通对白', should_store: false, importance: 5 }).shouldStore, false);
  assert.equal(normalizeJournalMark({ summary: '这两天早上想喝打发咖啡加牛奶', should_store: true }).shouldStore, true);
  assert.equal(normalizeJournalMark({ summary: '还要完成部署', should_continue: true }).shouldStore, false);
  assert.equal(normalizeJournalMark({ summary: '稳定偏好', should_remember: true }).shouldStore, false);
  assert.equal(normalizeJournalMark({ summary: '还要完成部署', should_continue: true, should_store: true }).shouldStore, true);
});

test('journal model schema includes the explicit store decision consumed by persistence', () => {
  assert.match(server, /"should_store": true或false/);
  assert.match(server, /should_store 与 should_continue 必须分开判断/);
  assert.match(server, /单次饮食饮水.*不得标成未完成事项/);
});

test('journal persistence checks database write results instead of equating provider success with saved memory', () => {
  assert.match(server, /if \(markError\) persistenceErrors\.push/);
  assert.match(server, /if \(summaryError\) persistenceErrors\.push/);
  assert.match(server, /if \(memoryError\) persistenceErrors\.push/);
  assert.match(server, /记忆日志写入部分失败/);
});

test('transient persistence retry reuses one memory analysis instead of invoking the provider again', () => {
  const journal = server.split('async function recordMemoryJournalTurn')[1]
    .split('function queueMemoryJournalTurn')[0];
  const analysisIndex = journal.indexOf('await analyzeMemoryJournalTurn(');
  const persistenceIndex = journal.indexOf('for (let attempt = 1; attempt <= 2; attempt += 1)');
  assert.ok(analysisIndex >= 0 && persistenceIndex > analysisIndex);
  assert.match(journal, /transient persistence failure; retrying writes without another provider call/);
  assert.match(journal, /saveMemoryWithEmbedding/);
});

test('working-memory overview shows stored short-term context without changing Chat continuation injection', () => {
  const overview = 'https://example.supabase.co/rest/v1/memory_marks?select=*&should_continue=eq.true&mark_date=gte.2026-08-01&mark_date=lte.2026-08-15&limit=40';
  const broadened = new URL(broadenWorkingMemoryList(overview));
  assert.equal(broadened.searchParams.has('should_continue'), false);

  const promptRead = 'https://example.supabase.co/rest/v1/memory_marks?select=id%2Ctopic%2Cemotion%2Csummary%2Ctags%2Cimportance%2Ccreated_at&should_continue=eq.true&created_at=gte.2026-08-12T00%3A00%3A00.000Z&limit=8';
  assert.equal(broadenWorkingMemoryList(promptRead), promptRead);
});

test('72-hour lifecycle bounds every active temporary mark and retains expired history', () => {
  assert.equal(WORKING_MEMORY_WINDOW_HOURS, 72);
  assert.equal(workingMemoryCutoff(new Date('2026-08-13T12:00:00.000Z')), '2026-08-10T12:00:00.000Z');
  assert.equal(workingMemoryExpiry(new Date('2026-08-13T12:00:00.000Z')), '2026-08-16T12:00:00.000Z');
  const todayContext = server.split('async function loadTodayMemoryContext')[1].split('async function loadPinnedFavorites')[0];
  assert.match(todayContext, /\.gte\('updated_at', workingMemoryCutoff\(now\)\)/);
  assert.match(todayContext, /expires_at\.is\.null/);
  assert.match(todayContext, /\.eq\('should_continue', true\)/);
  assert.match(todayContext, /\.limit\(8\)/);
  assert.match(server, /expires_at: workingMemoryExpiry\(now\)/);
  assert.match(server, /updated_at: now\.toISOString\(\)/);
  const summaryContext = server.split('async function loadSessionSummaryMemoryContext')[1].split('async function generateSessionSummary')[0];
  assert.match(summaryContext, /\.gte\('updated_at', temporaryCutoff\)/);
  const overview = server.split("app.get('/memory-log'")[1].split("app.patch('/memory-marks/:id'")[0];
  assert.match(overview, /const activeCutoff = workingMemoryCutoff\(nowDate\)/);
  assert.match(overview, /\.gte\('updated_at', activeCutoff\)/);
  assert.match(overview, /staleMarks/);
  assert.match(overview, /status: 'expired'/);
  const patch = server.split("app.patch('/memory-marks/:id'")[1].split("app.delete('/memory-marks/:id'")[0];
  assert.match(patch, /workingMemoryExpiry\(now\)/);
  assert.match(patch, /updates\.updated_at = now\.toISOString\(\)/);
});

test('memory journal retries one time only when analysis JSON is empty or invalid', () => {
  assert.match(server, /for \(let attempt = 1; attempt <= 2; attempt \+= 1\)/);
  assert.match(server, /empty or invalid JSON analysis; retrying once/);
  assert.match(server, /格式纠正.*合法的 JSON 对象/);
});

test('create_schedule rejects invalid dates and deduplicates same title/time', () => {
  assert.match(server, /if \(!title \|\| !Number\.isFinite\(remindAt\.getTime\(\)\)\)/);
  assert.match(server, /duplicate-check failed/);
  assert.match(server, /\.eq\('title', title\)/);
  assert.match(server, /\.gte\('remind_at', minuteStart\.toISOString\(\)\)/);
  assert.match(server, /\.lt\('remind_at', minuteEnd\.toISOString\(\)\)/);
  assert.match(server, /duplicate: true/);
});

test('chat-created records ignore repeated exact writes within a short window', () => {
  assert.match(server, /async function findRecentActionDuplicate\(table, filters\)/);
  assert.match(server, /Date\.now\(\) - 10 \* 60 \* 1000/);
  assert.match(server, /duplicateWriteResult\('letter_id', duplicateCheck\.duplicate\)/);
  assert.match(server, /duplicateWriteResult\('wish_id', duplicateCheck\.duplicate\)/);
  assert.match(server, /duplicateWriteResult\('entry_id', duplicateCheck\.duplicate\)/);
  for (const action of ["write_diary", "add_wish", "write_whisper", "write_mood_note"]) {
    assert.ok(server.includes("if (name === '" + action + "')"), action + " is guarded");
  }
  assert.match(server, /duplicate-check failed/);
  assert.match(server, /duplicateWriteResult\('favorite_id', duplicateCheck\.duplicate\)/);
  assert.match(server, /memo duplicate-check failed/);
  assert.match(server, /milestone duplicate-check failed/);
  for (const action of ["save_favorite", "manage_home_memo", "manage_milestone"]) {
    assert.ok(server.includes("if (name === '" + action + "')"), action + " is guarded");
  }
});


test('普通生活碎片即使模型误标待续，也不会进入永久未完成层', () => {
  const cases = [
    ['我今天吃了一个三明治。', '吃完就休息一下。'],
    ['我刚刚买了杯拿铁。', '听起来不错。'],
    ['我现在到家了。', '辛苦啦，先休息。'],
    ['我今天逛完街回来了。', '那就早点歇着。'],
  ];
  for (const [userText, assistantText] of cases) {
    const mark = normalizeJournalMark(
      { summary: '一条近期生活记录', should_store: true, should_continue: true },
      { userText, assistantText },
    );
    assert.equal(mark.shouldStore, true);
    assert.equal(mark.shouldContinue, false, userText);
  }
});

test('明确未完成的任务和等待具体反馈仍保留待续状态', () => {
  assert.equal(isExplicitOpenThread({
    shouldContinue: true,
    userText: '宝宝帮我检查这份教案。',
    assistantText: '我正在检查，接下来会把问题逐条标出来。',
  }), true);
  assert.equal(isExplicitOpenThread({
    shouldContinue: true,
    userText: '宝宝帮我检查这份教案。',
    assistantText: '我已经开始检查，接下来会把问题逐条标出来。',
  }), true);
  assert.equal(isExplicitOpenThread({
    shouldContinue: true,
    userText: '我还在等学校那边的最终回复。',
    assistantText: '收到回复后我们再核对。',
  }), true);
  assert.equal(isExplicitOpenThread({
    shouldContinue: true,
    userText: '我还在等学校那边的最终回复。',
    assistantText: '我已经收到最终回复，核对完成了。',
  }), false);
  assert.equal(isExplicitOpenThread({
    shouldContinue: true,
    userText: '我今天买了杯咖啡。',
    assistantText: '我想知道好不好喝。',
  }), false);
  assert.equal(isExplicitOpenThread({
    shouldContinue: true,
    userText: '宝宝帮我看看这篇作文。',
    assistantText: '已经看完并改好了。',
  }), false);
  assert.equal(isExplicitOpenThread({
    shouldContinue: true,
    userText: '我今天很累，想早点睡。',
    assistantText: '那就好好休息。',
  }), false);
  assert.equal(isExplicitOpenThread({
    shouldContinue: true,
    userText: 'OurHome 的临时记忆问题还是很大。',
    assistantText: '我会继续排查写入和归档链路。',
  }), true);
  assert.equal(isExplicitOpenThread({
    shouldContinue: true,
    userText: '我明天下午要参加面试，还需要核对材料。',
    assistantText: '我会继续帮你核对。',
  }), true);
  assert.equal(isExplicitOpenThread({
    shouldContinue: true,
    userText: '帮我记住，我更喜欢简洁自然的语气。',
    assistantText: '我会记住这个长期偏好。',
  }), false);
});

test('server prompt不再把“未来可能被提起”当作未完成依据', () => {
  assert.match(server, /必须表示事情客观上尚未结束/);
  assert.match(server, /关心性追问/);
  assert.doesNotMatch(server, /不要求必须存在明确任务或问号/);
});


test('临时记忆保留较完整的叙事和结构化事件链', () => {
  const summary = '事件起因与背景'.repeat(50);
  const mark = normalizeJournalMark({
    summary,
    should_store: true,
    should_continue: true,
    event_chain: {
      trigger: '用户报告首页临时记忆没有保留前因。',
      context: '前面已经讨论过记忆只读取当前轮。',
      user_action: '用户要求排查并修复。',
      assistant_action: '读取同一窗口的前几轮并补充事件链。',
      outcome: '已建立可追溯的摘要结构。',
      next_step: '等待完整测试通过。',
    },
  }, {
    userText: 'OurHome 临时记忆信息不完整，需要继续修复。',
    assistantText: '我正在加入前文上下文，尚未完成。',
  });
  assert.equal(mark.summary, summary);
  assert.equal(mark.eventChain.trigger, '用户报告首页临时记忆没有保留前因。');
  assert.equal(mark.eventChain.next_step, '等待完整测试通过。');
  assert.equal(mark.shouldStore, true);
  assert.equal(mark.shouldContinue, true);
});

test('临时记忆提示词读取近期原始上下文，并要求标出因果、结果和后续', () => {
  const journal = server.split('async function analyzeMemoryJournalTurn')[1]
    .split('async function recordMemoryJournalTurn')[0];
  const loader = server.split('async function loadRecentMemoryJournalContext')[1]
    .split('async function analyzeMemoryJournalTurn')[0];
  assert.match(loader, /\.from\('messages'\)/);
  assert.match(loader, /\.lt\('id', messageId\)/);
  assert.match(loader, /\.limit\(8\)/);
  assert.match(journal, /同一聊天窗口最近的原始对话/);
  assert.match(journal, /完整事件叙述/);
  assert.match(journal, /"event_chain"/);
  assert.match(server, /journal_version: 2/);
  assert.match(server, /const summary = compactLine\(req\.body\.summary, 620\)/);
});
