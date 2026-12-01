'use strict';

function compact(value, max = 120) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function uniqueLines(values, maxItems = 8) {
  const seen = new Set();
  const output = [];
  for (const value of Array.isArray(values) ? values : []) {
    const line = compact(value);
    if (!line) continue;
    const key = line.toLocaleLowerCase('zh-CN');
    if (seen.has(key)) continue;
    seen.add(key);
    output.push(line);
    if (output.length >= maxItems) break;
  }
  return output;
}

function buildTodayMemoryPromptBlock({ summary, openMarks } = {}) {
  const blocks = [];
  if (summary?.summary) blocks.push('【今日摘要】\n' + compact(summary.summary, 1200));

  const highlights = uniqueLines(summary?.highlights, 5);
  if (highlights.length) {
    blocks.push('【今日重点】\n' + highlights.map(item => '- ' + item).join('\n'));
  }

  const marks = Array.isArray(openMarks) ? openMarks : [];
  const recentFacts = uniqueLines(
    marks.filter(mark => mark?.should_continue !== true).map(mark => mark?.summary || mark?.topic),
    6,
  );
  if (recentFacts.length) {
    blocks.push([
      '【近期短期事实与状态】',
      '这些是近期发生过或当时状态的辅助线索，不是待办事项，也不代表现在仍然如此；仅在当前对话相关时使用。',
      ...recentFacts.map(item => '- ' + item),
    ].join('\n'));
  }

  const openThreads = uniqueLines([
    ...(Array.isArray(summary?.open_threads) ? summary.open_threads : []),
    ...marks.filter(mark => mark?.should_continue === true).map(mark => mark?.summary || mark?.topic),
  ], 8);
  if (openThreads.length) {
    blocks.push('【仍需接续的事项】\n' + openThreads.map(item => '- ' + item).join('\n'));
  }
  return blocks.join('\n\n');
}

module.exports = { buildTodayMemoryPromptBlock, uniqueLines };
