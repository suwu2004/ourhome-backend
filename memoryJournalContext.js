'use strict';

const MAX_HISTORY_MESSAGES = 8;
const MAX_HISTORY_CHARS = 3600;
const MAX_THREAD_CONTEXT_CHARS = 2400;

function compact(value, max = 1200) {
  return String(value ?? '')
    .replace(/<intimacy_control\b[^<>]*\/>/gi, '')
    .replace(/<scheduler_control\b[^<>]*\/>/gi, '')
    .replace(/<external_flow_control\b[^<>]*\/>/gi, '')
    .replace(/(?:\r?\n)?<intimacy_control\b[^\r\n<>]*$/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

function timestamp(value) {
  const date = new Date(value || '');
  if (Number.isNaN(date.getTime())) return '';
  const parts = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const get = key => parts.find(part => part.type === key)?.value || '';
  return [get('year'), '-', get('month'), '-', get('day'), ' ', get('hour'), ':', get('minute')].join('');
}

function roleName(role) {
  if (role === 'user' || role === 'me') return '叶檀';
  if (role === 'assistant' || role === 'ai') return '陆泽';
  return '';
}

function formatHistoryLine(row = {}) {
  const speaker = roleName(row.role);
  if (!speaker) return null;
  const content = compact(row.content, 1050);
  const attachment = compact(row.attachment_summary, 260);
  const attachmentName = compact(row.attachment_name, 100);
  const parts = [
    content,
    attachment ? '附件摘要：' + attachment : '',
    !attachment && attachmentName ? '附件：' + attachmentName : '',
  ].filter(Boolean);
  if (!parts.length) return null;
  const time = timestamp(row.created_at);
  return (time ? '[历史时间：' + time + '] ' : '') + speaker + '：' + parts.join('；');
}

function compareRows(left, right) {
  const leftTime = Date.parse(left?.created_at || '');
  const rightTime = Date.parse(right?.created_at || '');
  if (Number.isFinite(leftTime) && Number.isFinite(rightTime) && leftTime !== rightTime) {
    return leftTime - rightTime;
  }
  const leftId = Number(left?.id);
  const rightId = Number(right?.id);
  return Number.isFinite(leftId) && Number.isFinite(rightId) ? leftId - rightId : 0;
}

function formatMemoryJournalHistory(rows = [], options = {}) {
  const maxMessages = Math.max(2, Math.min(16, Number(options.maxMessages) || MAX_HISTORY_MESSAGES));
  const maxChars = Math.max(600, Math.min(8000, Number(options.maxChars) || MAX_HISTORY_CHARS));
  const candidates = (Array.isArray(rows) ? rows : [])
    .slice()
    .sort(compareRows)
    .slice(-maxMessages)
    .map(row => ({ row, text: formatHistoryLine(row) }))
    .filter(item => item.text);

  const chosen = [];
  let used = 0;
  for (let index = candidates.length - 1; index >= 0; index -= 1) {
    const item = candidates[index];
    const cost = item.text.length + (chosen.length ? 2 : 0);
    if (chosen.length && used + cost > maxChars) break;
    const text = item.text.length > maxChars ? item.text.slice(-maxChars) : item.text;
    chosen.push({ ...item, text });
    used += text.length + (chosen.length > 1 ? 2 : 0);
  }
  chosen.reverse();

  return {
    text: chosen.map(item => item.text).join('\n\n'),
    sourceMessageIds: chosen.map(item => String(item.row.id || '').trim()).filter(Boolean),
  };
}

function formatEventChain(chain = {}) {
  if (!chain || typeof chain !== 'object' || Array.isArray(chain)) return '';
  const labels = [
    ['trigger', '起因'],
    ['context', '背景'],
    ['user_action', '叶檀的表达或行动'],
    ['assistant_action', '陆泽的回应或处理'],
    ['outcome', '结果与当前状态'],
    ['next_step', '后续或待确认事项'],
  ];
  return labels.map(([key, label]) => {
    const value = compact(chain[key], 150);
    return value ? label + '：' + value : '';
  }).filter(Boolean).join('；');
}

function formatMemoryThreadContext(marks = [], options = {}) {
  const maxChars = Math.max(600, Math.min(5000, Number(options.maxChars) || MAX_THREAD_CONTEXT_CHARS));
  const maxMarks = Math.max(1, Math.min(8, Number(options.maxMarks) || 5));
  const blocks = [];
  for (const mark of Array.isArray(marks) ? marks.slice(0, maxMarks) : []) {
    const topic = compact(mark?.topic, 80) || '未命名事项';
    const date = timestamp(mark?.updated_at || mark?.created_at);
    const current = compact(mark?.summary, 500);
    const header = '【' + topic + (date ? '｜最近更新 ' + date : '') + '】';
    const versions = Array.isArray(mark?.metadata?.memory_versions)
      ? mark.metadata.memory_versions.slice(-2)
      : [];
    const history = versions.map(version => {
      const when = timestamp(version?.recorded_at);
      const summary = compact(version?.summary, 360);
      const chain = formatEventChain(version?.event_chain);
      return [when ? '较早版本（' + when + '）' : '较早版本', summary, chain].filter(Boolean).join('：');
    }).filter(Boolean);
    const currentChain = formatEventChain(mark?.metadata?.event_chain);
    const block = [
      header,
      current ? '当前记录：' + current : '',
      currentChain ? '当前事件脉络：' + currentChain : '',
      ...history,
    ].filter(Boolean).join('\n');
    if (block) blocks.push(block);
  }

  let output = '';
  for (const block of blocks) {
    const next = output ? output + '\n\n' + block : block;
    if (next.length > maxChars) {
      const remaining = maxChars - output.length - (output ? 2 : 0);
      if (remaining > 80) output = output ? output + '\n\n' + block.slice(0, remaining) : block.slice(0, maxChars);
      break;
    }
    output = next;
  }
  return output;
}

module.exports = {
  MAX_HISTORY_MESSAGES,
  MAX_HISTORY_CHARS,
  MAX_THREAD_CONTEXT_CHARS,
  compact,
  timestamp,
  formatHistoryLine,
  formatMemoryJournalHistory,
  formatEventChain,
  formatMemoryThreadContext,
};
