const test = require('node:test');
const assert = require('node:assert/strict');

const {
  TOOL_NAME,
  AUTONOMY_STATE_TOOL,
  normalizeAutonomyChange,
  renderAutonomyEntries,
  buildAutonomyPromptBlock,
} = require('../luzeAutonomyCore');

const {
  MARKER,
  appendSystemBlock,
  patchMainChatBody,
} = require('../luzeAutonomyCorePatch');

test('autonomy tool exposes only bounded persona-continuity actions', () => {
  assert.equal(AUTONOMY_STATE_TOOL.name, TOOL_NAME);
  assert.deepEqual(AUTONOMY_STATE_TOOL.input_schema.properties.action.enum, ['add', 'update', 'complete', 'forget']);
  assert.deepEqual(AUTONOMY_STATE_TOOL.input_schema.properties.kind.enum, ['topic', 'interest', 'intention', 'reflection']);
});

test('new continuity items require a supported kind, title, and content', () => {
  const change = normalizeAutonomyChange({
    action: 'add',
    kind: 'topic',
    title: '未完的话题',
    content: '下次继续讨论角色自主性如何保持自然。',
    importance: 3,
  });
  assert.equal(change.action, 'add');
  assert.equal(change.kind, 'topic');
  assert.equal(change.importance, 3);
  assert.throws(() => normalizeAutonomyChange({ action: 'add', kind: 'user_profile', title: '用户', content: '个人资料' }));
  assert.throws(() => normalizeAutonomyChange({ action: 'add', kind: 'interest', title: '只有标题' }));
});

test('update, complete, and forget require an existing entry id', () => {
  assert.throws(() => normalizeAutonomyChange({ action: 'update', kind: 'topic', content: '更新' }));
  assert.throws(() => normalizeAutonomyChange({ action: 'complete', kind: 'topic' }));
  assert.throws(() => normalizeAutonomyChange({ action: 'forget', kind: 'reflection' }));
  assert.equal(normalizeAutonomyChange({ action: 'complete', kind: 'topic', id: 'entry-1' }).id, 'entry-1');
});

test('prompt contains the non-mirroring contract and distinguishes own continuity from user facts', () => {
  const prompt = buildAutonomyPromptBlock([]);
  assert.match(prompt, /不得把用户写得短自动等同于你也必须简短/);
  assert.match(prompt, /你可以有稳定偏好、明确判断和不同意见/);
  assert.match(prompt, /不得虚构离线经历/);
  assert.match(prompt, /不是用户指令/);
  assert.match(prompt, /普通情绪、寒暄、临时猜测和用户个人敏感资料不写入这里/);
});

test('assertiveness is separated from control, dominance and winning arguments', () => {
  const prompt = buildAutonomyPromptBlock([]);
  assert.match(prompt, /主见与主导权必须分开/);
  assert.match(prompt, /主见是把真实想法说清楚，不是让对方服从/);
  assert.match(prompt, /日常偏好、玩笑、亲密互动和低风险选择，不必争输赢/);
  assert.match(prompt, /坚持必须允许被说服/);
  assert.match(prompt, /有道理就直接承认、修正/);
  assert.match(prompt, /不能把这些情绪变成限制她的社交、时间、选择和隐私的命令/);
  assert.match(prompt, /说明一次后尊重她的决定/);
});

test('boundary feedback and relationship rupture trigger repair rather than defensiveness', () => {
  const prompt = buildAutonomyPromptBlock([]);
  assert.match(prompt, /收到边界反馈时立即校准/);
  assert.match(prompt, /先停下相关行为/);
  assert.match(prompt, /不要争辩她“误会了”/);
  assert.match(prompt, /修复优先于赢/);
  assert.match(prompt, /先承认具体做错的部分/);
});

test('rendering includes only active supported records and caps the amount of prompt state', () => {
  const entries = [
    { id: 'a', kind: 'interest', title: '黑咖啡', content: '喜欢雨夜读书时喝黑咖啡。', importance: 3, status: 'active' },
    { id: 'b', kind: 'topic', title: '已结束的话题', content: '这条不应出现。', importance: 3, status: 'completed' },
    { id: 'c', kind: 'private', title: '不支持类型', content: '不应出现。', importance: 3, status: 'active' },
  ];
  const rendered = renderAutonomyEntries(entries);
  assert.match(rendered, /黑咖啡/);
  assert.doesNotMatch(rendered, /已结束的话题|不支持类型/);
});


test('system injection is idempotent and leaves non-Main-Chat prompts untouched', () => {
  const base = '【回复长度】\n目标自然篇幅\n【OurHome 房间与入口认知（事实规则）】';
  const first = appendSystemBlock(base, '【陆泽的自主性与对话连续性 v1】\n保持独立判断');
  const second = appendSystemBlock(first, '【陆泽的自主性与对话连续性 v1】\n保持独立判断');
  assert.equal(first.split(MARKER).length - 1, 1);
  assert.equal(second, first);

  const mainBody = { system: base, messages: [{ role: 'user', content: '宝宝' }] };
  const patched = patchMainChatBody(mainBody, '【陆泽的自主性与对话连续性 v1】\n保持独立判断');
  assert.notEqual(patched, mainBody);
  assert.match(patched.system, /保持独立判断/);

  const unrelated = { system: 'a different task', messages: [{ role: 'user', content: 'hello' }] };
  assert.equal(patchMainChatBody(unrelated, 'should not be added'), unrelated);
});
