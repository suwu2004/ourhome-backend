'use strict';

function compactText(value, max = 260) {
  return String(value || '')
    .replace(/\r/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, max);
}

function normalizeForComparison(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}]+/gu, '');
}

function bigrams(value) {
  const chars = Array.from(String(value || ''));
  const result = new Set();
  for (let index = 0; index < chars.length - 1; index += 1) {
    result.add(chars[index] + chars[index + 1]);
  }
  return result;
}

function isDiarySummaryRedundant(summary, content) {
  const normalizedSummary = normalizeForComparison(summary);
  const normalizedOpening = normalizeForComparison(compactText(content, 1800));
  if (normalizedSummary.length < 12 || !normalizedOpening) return false;
  if (normalizedOpening.includes(normalizedSummary)) return true;

  const summaryPairs = bigrams(normalizedSummary);
  if (!summaryPairs.size) return false;
  const minWindow = Math.max(24, Math.floor(normalizedSummary.length * 0.75));
  const maxWindow = Math.min(normalizedOpening.length, Math.ceil(normalizedSummary.length * 1.45));
  const step = Math.max(10, Math.floor(normalizedSummary.length / 5));
  for (let width = minWindow; width <= maxWindow; width += Math.max(8, Math.floor((maxWindow - minWindow) / 3))) {
    for (let start = 0; start + width <= normalizedOpening.length; start += step) {
      const windowPairs = bigrams(normalizedOpening.slice(start, start + width));
      let overlap = 0;
      for (const pair of summaryPairs) if (windowPairs.has(pair)) overlap += 1;
      if (overlap / summaryPairs.size >= 0.68) return true;
    }
  }
  return false;
}

function fallbackDiarySummary(title, content, max = 260) {
  const cleanTitle = compactText(title, 48);
  const cleanContent = compactText(content, Math.max(max * 2, 520));
  if (!cleanContent) return cleanTitle;
  const distinctSummary = cleanTitle
    ? `围绕「${cleanTitle}」，这篇日记收住了当天的心情与几处值得回味的细节。`
    : '这篇日记收住了当天的心情与几处值得回味的细节。';
  return compactText(distinctSummary, max);
}

function parseScheduledDiaryResponse(replyText) {
  const text = String(replyText || '').replace(/\r/g, '').trim();
  const titleMatch = text.match(/^标题[：:]\s*(.+)$/m);
  const summaryMatch = text.match(/^摘要[：:]\s*(.+)$/m);
  const bodyMatch = text.match(/^正文[：:]\s*([\s\S]+)$/m);
  const title = compactText(titleMatch?.[1] || '今天的小幸福', 12);

  let content = bodyMatch?.[1]?.trim() || text;
  if (!bodyMatch) {
    if (titleMatch) content = content.replace(titleMatch[0], '');
    if (summaryMatch) content = content.replace(summaryMatch[0], '');
    content = content.replace(/^正文[：:]?\s*/m, '').trim();
  }

  const candidateSummary = compactText(summaryMatch?.[1], 260);
  const summary = candidateSummary && !isDiarySummaryRedundant(candidateSummary, content)
    ? candidateSummary
    : fallbackDiarySummary(title, content);

  return {
    title,
    content,
    summary,
  };
}

function sanitizeDiarySummaryForDisplay(summaryEntry, diaryEntry) {
  if (!summaryEntry || !diaryEntry?.content) return summaryEntry;
  if (!isDiarySummaryRedundant(summaryEntry.summary, diaryEntry.content)) return summaryEntry;
  return {
    ...summaryEntry,
    summary: fallbackDiarySummary(diaryEntry.title, diaryEntry.content),
  };
}

function shouldReplaceDailySummary(existing = {}, diaryContent = '') {
  const existingSummary = String(existing?.summary || '').trim();
  if (!existingSummary) return true;

  // Repair a legacy nightly summary if it merely repeats the diary's opening.
  // This check intentionally outranks source metadata: old daily_journal summaries
  // were sometimes saved before the opening-paragraph guard existed.
  if (diaryContent && isDiarySummaryRedundant(existingSummary, diaryContent)) return true;

  // The nightly Happiness Diary may replace a provisional chat-turn rollup, but
  // otherwise preserves curated/manual summaries that are genuinely independent.
  return String(existing?.metadata?.source || '') === 'chat_turn';
}

module.exports = {
  compactText,
  fallbackDiarySummary,
  isDiarySummaryRedundant,
  parseScheduledDiaryResponse,
  sanitizeDiarySummaryForDisplay,
  shouldReplaceDailySummary,
};
