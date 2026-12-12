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

function isSupportedGameEndpoint(connection) {
  try {
    const host = new URL(String(connection?.url || '')).hostname.toLowerCase();
    return host === 'agent-inception.com' || host === 'www.agent-inception.com';
  } catch {
    return false;
  }
}

function filterGameMcpTools(connection, tools) {
  const list = Array.isArray(tools) ? tools : [];
  if (connection?.config?.game_mode !== true || !isSupportedGameEndpoint(connection)) {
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
    && isSupportedGameEndpoint(connection)
    && GAME_WRITE_TOOL_ALLOWLIST.has(String(tool?.name || ''));
}

module.exports = { GAME_WRITE_TOOL_ALLOWLIST, isSupportedGameEndpoint, filterGameMcpTools, canCallGameMcpTool };
