'use strict';

// Audit-only inventory of modules loaded by the production runtime bootstrap.
// Keep this list in the exact source order used by runtimeBootstrap.js.
// It is deliberately not used to dynamically load or reorder runtime modules.
const RUNTIME_BOOTSTRAP_SEQUENCE = Object.freeze([
  'chatIdempotencyPatch',
  'supabaseQuotaCircuitPatch',
  'neonFailoverFetchPatch',
  'theaterMemoryFactDedupPatch',
  'memoryLayerPatch',
  'modelTokenLimitPatch',
  'thinkingTransportPatch',
  'apiUsageAuditPatch',
  'nonChatBudgetPatch',
  'backgroundAiCostGuardPatch',
  'modelCallSingleflightPatch',
  'theaterMemoryEconomyPatch',
  'theaterMemoryPatch',
  'theaterRawTurnsPatch',
  'theaterPromptAutonomyPatch',
  'renderFrontendIntegrityGuard',
  'renderFrontdoorPatch',
  'memoryJournalPresentationPatch',
  'luzeDoorCostGuardPatch',
  'luzeLearningResiliencePatch',
  'runtimeTimeoutGuardPatch',
  'photoRetentionPatch',
  'photoMemoryVisionPatch',
  'mainChatPayloadBudgetPatch',
  'chatCurrentTurnGuardPatch',
  'contextLedgerPatch',
  'lorebookPatch',
  'intimacyFlowAutonomyPatch',
  'chatPromptCleanupPatch',
  'chatToolEconomyPatch',
  'chatHistorySearchResiliencePatch',
  'theaterMessagePagingPatch',
  'theaterBranchActionsPatch',
  'toyboxRoutePatch',
  'toyboxSocialRoutePatch',
  'toyboxFarmPatch',
  'toyboxDrawingPersistencePatch',
  'drawingRoutePatch',
  'luzePrivateRoomPatch',
  'luzeAutonomySettingsPatch',
  'intimacyFlowPatch',
  'theaterPromptBudgetPatch',
  'theaterContextWindowPatch',
  'theaterReplyLengthGuardPatch',
  'theaterThinkingPatch',
  'sessionSummaryEconomyPatch',
  'luzeAutonomyCorePatch',
  'luzeNarrativePatch',
]);

// These modules are imported directly by server.js after the bootstrap and
// have import-time side effects that affect shared runtime behavior.
const SERVER_ENTRY_SIDE_EFFECT_MODULES = Object.freeze([
  'memoryJournalPolicy',
]);

module.exports = {
  RUNTIME_BOOTSTRAP_SEQUENCE,
  SERVER_ENTRY_SIDE_EFFECT_MODULES,
};
