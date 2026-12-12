const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
const ledger = fs.readFileSync(path.join(root, 'contextLedgerPatch.js'), 'utf8');

test('所有主 Chat 生成路径都用最新用户消息进行 MCP 发现和工具路由', () => {
  const contexts = server.match(/const routingContext = \[\.\.\.recentHistory, \{ role: 'user', content:/g) || [];
  const discovery = server.match(/buildDynamicTools\(\{ routingContext \}\)/g) || [];
  const selection = server.match(/selectChatTools\(\[\.\.\.ACTION_TOOLS, \.\.\.dynamic\.tools\], routingContext\)/g) || [];
  assert.equal(contexts.length, 3);
  assert.equal(discovery.length, 3);
  assert.equal(selection.length, 3);
  assert.doesNotMatch(server, /const toolsParam = \[\.\.\.ACTION_TOOLS, \.\.\.dynamic\.tools\]/);
});

test('Chat 与滚动账本共享 max_context_tokens 窗口', () => {
  assert.match(server, /maxTokens: settings\?\.max_context_tokens/);
  assert.match(server, /const maxContextTokens = settings\?\.max_context_tokens \|\| 0/g);
  assert.match(ledger, /select\('max_context_rounds, max_context_tokens'\)/);
  assert.match(ledger, /selectRecentHistory\(candidates/);
  assert.match(server, /loadRecentVisibleHistory\(supabase, session_id/);
});

test('Chat 最近信件只注入短悄悄话，剧场规则不再误入', () => {
  assert.match(server, /\.eq\('category', '悄悄话'\)[\s\S]*?\.is\('parent_id', null\)/);
  assert.match(server, /compactBlock\(letter\.content, 420\)/);
  assert.match(server, /compileChatContext\(/);
  assert.match(server, /SOURCE_PRIORITY\.recentConversation/);
});

test('小剧场生成直接读取启用中的范围化规则', () => {
  assert.match(server, /async function readEffectiveTheaterRules/);
  assert.match(server, /loadCompiledRules\(supabase, 'theater'\)/);
  assert.equal((server.match(/compactBlock\(await readEffectiveTheaterRules\(\), 20000\)/g) || []).length, 2);
});
