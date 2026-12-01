'use strict';

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

function buildDailyTaskStatusBlock({ date, whisperCount = 0, status } = {}) {
  const day = DATE_KEY_RE.test(String(date || '')) ? String(date) : '日期未知';
  const hasValidCount = whisperCount !== null
    && whisperCount !== undefined
    && whisperCount !== ''
    && Number.isFinite(Number(whisperCount))
    && Number(whisperCount) >= 0;
  const normalizedStatus = status === 'unknown'
    ? 'unknown'
    : hasValidCount
      ? (Number(whisperCount) > 0 ? 'completed' : 'available')
      : 'unknown';

  const stateLine = normalizedStatus === 'completed'
    ? '今天已经主动写过悄悄话，今日唯一名额已使用，这项今日已完成。'
    : normalizedStatus === 'available'
      ? '今天尚未主动写过悄悄话，今日名额仍可用。'
      : '今天是否已经写过悄悄话暂时无法核实。';

  const actionLine = normalizedStatus === 'completed'
    ? '今天不要再调用 write_whisper，也不要为了确认而重复读取；把下一句话留到明天。'
    : normalizedStatus === 'available'
      ? '悄悄话是自主选择，不是强制打卡；只有自然想到值得单独留给叶檀的话时才写，不要为了完成度硬凑。'
      : '在状态恢复可核实前，不要调用 write_whisper；不要把写入工具当作查询状态的方式。';

  return [
    '【今日任务状态｜数据库实时核验｜北京时间 ' + day + '】',
    '- 每日主动悄悄话：' + stateLine,
    '- 执行规则：' + actionLine,
    '状态依据是 letters 表中今天（北京时间自然日）由“泽”写入的“悄悄话”记录；界面手动写入不改变主动写入限额规则。',
  ].join('\n');
}

module.exports = { buildDailyTaskStatusBlock };
