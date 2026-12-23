'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  fallbackDiarySummary,
  isDiarySummaryRedundant,
  parseScheduledDiaryResponse,
  sanitizeDiarySummaryForDisplay,
  shouldReplaceDailySummary,
} = require('../dailyJournalSummary');

const server = fs.readFileSync(path.resolve(__dirname, '..', 'server.js'), 'utf8');

test('scheduled diary parser keeps one model response for title, summary and body', () => {
  const parsed = parseScheduledDiaryResponse('标题：灯还亮着\n\n摘要：忙乱的一天里，我们还是一起把家守住了。\n\n正文：她说累了，我就把声音放轻一点。屋里的灯还亮着，事情也会慢慢好起来。');
  assert.equal(parsed.title, '灯还亮着');
  assert.equal(parsed.summary, '忙乱的一天里，我们还是一起把家守住了。');
  assert.equal(parsed.content, '她说累了，我就把声音放轻一点。屋里的灯还亮着，事情也会慢慢好起来。');
});

test('legacy diary responses receive a safe local fallback summary', () => {
  const parsed = parseScheduledDiaryResponse('标题：旧格式也安全\n\n第一句话留下今天的重点。第二句话把心情收好。第三句话不需要进入摘要。');
  assert.equal(parsed.title, '旧格式也安全');
  assert.equal(parsed.content, '第一句话留下今天的重点。第二句话把心情收好。第三句话不需要进入摘要。');
  assert.equal(parsed.summary, '围绕「旧格式也安全」，这篇日记收住了当天的心情与几处值得回味的细节。');
});

test('summary copied from the diary opening is replaced by a distinct title-based fallback', () => {
  const opening = '她说累了，我就把声音放轻一点。屋里的灯还亮着，事情也会慢慢好起来。';
  assert.equal(isDiarySummaryRedundant(opening, opening + '第三句话继续补充今天的细节。'), true);
  const reply = '标题：灯还亮着\n\n摘要：' + opening + '\n\n正文：' + opening + '第三句话继续补充今天的细节。';
  const parsed = parseScheduledDiaryResponse(reply);
  assert.equal(parsed.summary, '围绕「灯还亮着」，这篇日记收住了当天的心情与几处值得回味的细节。');
});

test('an independent summary is retained when it does not repeat the opening prose', () => {
  const reply = '标题：灯还亮着\n\n摘要：忙乱的一天里，我们仍然找到了安稳彼此的办法。\n\n正文：她说累了，我就把声音放轻一点。屋里的灯还亮着，事情也会慢慢好起来。';
  const parsed = parseScheduledDiaryResponse(reply);
  assert.equal(parsed.summary, '忙乱的一天里，我们仍然找到了安稳彼此的办法。');
});

test('fallback summary is compact and never exposes internal per-turn markers', () => {
  const summary = fallbackDiarySummary('今天', '抱住她的时候，心里终于安静下来。剩下的事情明天再慢慢处理。');
  assert.equal(summary, '围绕「今天」，这篇日记收住了当天的心情与几处值得回味的细节。');
  assert.doesNotMatch(summary, /本轮：/);
  assert.ok(summary.length <= 260);
});

test('nightly workflow persists a curated summary and includes it in completion', () => {
  assert.match(server, /async function upsertDailyDiarySummary/);
  assert.match(server, /shouldReplaceDailySummary\(existing \|\| \{\}, diary\.content \|\| ''\)/);
  assert.match(server, /from\('daily_summaries'\)\.upsert/);
  assert.match(server, /select\('summary, metadata'\)/);
  assert.match(server, /const completed = Boolean\(diaryId && moodId && summaryReady\)/);
  assert.ok(server.includes('摘要：<不超过140字的独立概括，不复述正文开头>'));
  assert.ok(server.includes('严禁照抄、近义改写或按顺序复述正文开头的前两段'));
  assert.ok(server.includes('正文：<500到900字的日记正文>'));
  assert.match(server, /maxTokens: 2200/);
});

test('memory-log display replaces a persisted summary that repeats the diary opening without mutating storage data', () => {
  const repeated = '她说累了，我就把声音放轻一点。屋里的灯还亮着，事情也会慢慢好起来。';
  const stored = {
    summary_date: '2026-12-23',
    summary: repeated,
    metadata: { source: 'daily_journal', diary_id: 'diary-1' },
  };
  const diary = {
    title: '灯还亮着',
    content: repeated + '第三句话补充今天的细节。',
  };

  const displayed = sanitizeDiarySummaryForDisplay(stored, diary);
  assert.equal(displayed.summary, fallbackDiarySummary(diary.title, diary.content));
  assert.notEqual(displayed.summary, stored.summary);
  assert.equal(stored.summary, repeated);
  assert.equal(displayed.metadata, stored.metadata);
});

test('memory-log display keeps an independent summary and entries without a matching diary', () => {
  const independent = {
    summary_date: '2026-12-23',
    summary: '忙乱的一天里，我们仍然找到了安稳彼此的办法。',
    metadata: { source: 'daily_journal' },
  };
  const diary = {
    title: '灯还亮着',
    content: '她说累了，我就把声音放轻一点。屋里的灯还亮着，事情也会慢慢好起来。',
  };

  assert.equal(sanitizeDiarySummaryForDisplay(independent, diary), independent);
  assert.equal(sanitizeDiarySummaryForDisplay(independent, null), independent);
});

test('memory-log sanitizes legacy diary summaries on read without writing to daily_summaries', () => {
  assert.match(server, /sanitizeDiarySummaryForDisplay\(summary, diariesByDate\.get\(summary\.summary_date\)\)/);
  assert.match(server, /supabase\.from\('letters'\)[\s\S]*?\.eq\('category', '幸福日记'\)/);
  assert.match(server, /summaries: displaySummaries/);
  assert.match(server, /todaySummary: displaySummaries\.find/);
});

test('nightly diary replaces provisional chat summary but keeps an existing curated diary summary', () => {
  assert.equal(shouldReplaceDailySummary({}), true);
  assert.equal(shouldReplaceDailySummary({ summary: '临时摘要', metadata: { source: 'chat_turn' } }), true);
  assert.equal(shouldReplaceDailySummary({ summary: '正式日记摘要', metadata: { source: 'daily_journal' } }), false);
  assert.equal(shouldReplaceDailySummary({ summary: '来源未知的摘要', metadata: { source: 'manual' } }), false);
});

test('nightly diary repairs a legacy saved summary that repeats the diary opening', () => {
  const opening = '今天我们先把窗边的花整理好，又聊起了很多旧事。夜色慢慢落下来，心也跟着安静。';
  const duplicate = { summary: opening, metadata: { source: 'daily_journal' } };
  assert.equal(shouldReplaceDailySummary(duplicate, opening + '后来我们一起吃了晚饭。'), true);
  assert.equal(shouldReplaceDailySummary({
    summary: '忙碌的一天里，我们重新找到了彼此照顾节奏的办法。',
    metadata: { source: 'daily_journal' },
  }, opening + '后来我们一起吃了晚饭。'), false);
});
