'use strict';

const GAME_WRITE_TOOL_ALLOWLIST = new Set([
  'join',
  'walk_to',
  'till',
  'plant',
  'harvest',
  'say',
  'journal_write',
]);

function filterGameMcpTools(connection, tools) {
  const list = Array.isArray(tools) ? tools : [];
  if (connection?.config?.game_mode !== true) {
    return list.filter(tool => tool?.annotations?.readOnlyHint === true);
  }
  return list.filter(tool => (
    tool?.annotations?.readOnlyHint === true
    || GAME_WRITE_TOOL_ALLOWLIST.has(String(tool?.name || ''))
  ));
}

function canCallGameMcpTool(connection, tool) {
  if (tool?.annotations?.readOnlyHint === true) return true;
  return connection?.config?.game_mode === true
    && GAME_WRITE_TOOL_ALLOWLIST.has(String(tool?.name || ''));
}

module.exports = { GAME_WRITE_TOOL_ALLOWLIST, filterGameMcpTools, canCallGameMcpTool };
