import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// One shared list for CI and install-time validation. Keep every path explicit
// so missing or retired modules fail with a readable message.
const files = Object.freeze([
  "longMemoryCandidate.js",
  "theaterRawTurnsPatch.js",
  "theaterMemorySupport.js",
  "runtimeBootstrap.js",
  "toyboxFarmPatch.js",
  "tests/toyboxFarmPatch.test.js",
  "server.js",
  "luzeLearningPlanFallback.js",
  "tests/luzeLearningPlanFallback.test.js",
  "modelCallSingleflightPatch.js",
  "relayContextBudgetPatch.js",
  "mainChatPayloadBudget.js",
  "mainChatPayloadBudgetPatch.js",
  "tests/mainChatPayloadBudget.test.js",
  "chatHistoryContext.js",
  "contextLedgerSupport.js",
  "contextLedgerPatch.js",
  "memoryRecallScoring.js",
  "memoryJournalPresentationPatch.js",
  "memoryLayerPatch.js",
  "dailyJournalSummary.js",
  "dailyTaskStatus.js",
  "tests/dailyTaskStatus.test.js",
  "memoryContextPresentation.js",
  "tests/memoryContextPresentation.test.js",
  "memoryEmbeddingMaintenance.js",
  "tests/memoryEmbeddingMaintenance.test.js",
  "tests/memoryConfirmation.test.js",
  "memoryProvenance.js",
  "tests/memoryProvenance.test.js",
  "chatContextCompiler.js",
  "tests/chatContextCompiler.test.js",
  "chatContextWindow.js",
  "sessionSummaryQueue.js",
  "chatContextBoundary.js",
  "chatCurrentTurnGuardPatch.js",
  "chatPromptCleanup.js",
  "chatPromptCleanupPatch.js",
  "modelCallDiagnostics.js",
  "modelRequestPolicy.js",
  "tests/modelCallDiagnostics.test.js",
  "tests/modelRequestPolicy.test.js",
  "chatRecentHistory.js",
  "chatToolRouter.js",
  "backgroundPersona.js",
  "scripts/buildRenderFrontend.js",
  "scripts/migrateSupabaseStorageToOss.js",
  "renderFrontdoorPatch.js",
  "ossStorage.js",
  "ossStoragePatch.js",
  "r2ShadowStorage.js",
  "r2ShadowPatch.js",
  "chatIdempotencyPatch.js",
  "supabaseQuotaCircuitPatch.js",
  "neonFailoverFetchPatch.js",
  "neonFailoverReplay.js",
  "runtimeTimeoutGuard.js",
  "runtimeTimeoutGuardPatch.js",
  "imageCompression.js",
  "photoRetention.js",
  "photoRetentionPatch.js",
  "chatToolEconomy.js",
  "chatToolEconomyPatch.js",
  "chatHistorySearchResiliencePatch.js",
  "theaterMessagePaging.js",
  "theaterMessagePagingPatch.js",
  "theaterMemoryEconomyPatch.js",
  "theaterPromptAutonomyPatch.js",
  "theaterLiveTurnGuardPatch.js",
  "theaterContinuityGuardPatch.js",
  "chatFullHistoryPaging.js",
  "chatFullHistoryPagingPatch.js",
  "toyboxRoutePatch.js",
  "toyboxAssistant.js",
  "toyboxSocialRoutePatch.js",
  "toyboxDrawingPersistencePatch.js",
  "drawingService.js",
  "drawingRoutePatch.js",
  "drawingAssistant.js",
  "luzePrivateRoomPatch.js",
  "luzeAutonomyCore.js",
  "luzeAutonomyBackground.js",
  "luzeAutonomyCorePatch.js",
  "luzeDoorCostGuardPatch.js",
  "intimacyFlowSupport.js",
  "intimacyFlowAutonomyPatch.js",
  "intimacyFlowPatch.js",
  "memoryLayers.js",
  "modelTokenLimits.js",
  "roomOutputLimits.js",
  "modelTokenLimitPatch.js",
  "thinkingTransportPatch.js",
  "apiUsageAuditPatch.js",
  "nonChatBudgetPatch.js",
  "backgroundAiCostGuardPatch.js",
  "nativePush.js",
  "runtimeConfig.js",
  "integrations.js",
  "mcpSchema.js",
  "modelCompatibility.js",
  "replyLength.js",
  "promptRules.js",
  "attachmentContext.js",
  "thinkingSupport.js",
  "visibleThinkingFallback.js",
  "readingStore.js",
  "readingAnnotations.js",
  "readingAssistant.js",
  "readingNotes.js",
  "readingToolSafety.js",
  "theaterRuleStore.js",
  "vaultStore.js",
  "agentMail.js",
  "agentMailService.js",
  "agentMailDecision.js",
  "agentMailContext.js",
  "emailPrivacy.js",
  "memoryJournalPolicy.js",
  "gameMcpPolicy.js",
  "runtimePatchRegistry.js",
  "tests/runtimePatchRegistry.test.js",
  "tests/gameMcpPolicy.test.js",
  "tests/luzeAutonomyCore.test.js",
  "tests/luzeAutonomyBackground.test.js",
  "tests/heartbeatAutonomy.test.js",
  "scripts/check-source.mjs"
]);

const failures = [];
for (const file of files) {
  if (!existsSync(path.join(repoRoot, file))) {
    failures.push({ file, detail: 'file does not exist' });
    continue;
  }

  const result = spawnSync(process.execPath, ['--check', file], {
    cwd: repoRoot,
    encoding: 'utf8',
    // Syntax-only child processes must not inherit an app-level Node preload
    // (for example NODE_OPTIONS=--require=./runtimeBootstrap).
    env: { ...process.env, NODE_OPTIONS: '' },
  });

  if (result.error || result.status !== 0) {
    failures.push({
      file,
      detail: result.error?.message || result.stderr?.trim() || `node --check exited with status ${result.status}`,
    });
  }
}

if (failures.length) {
  for (const failure of failures) {
    process.stderr.write(`[source-check] FAIL ${failure.file}: ${failure.detail}\n`);
  }
  process.exitCode = 1;
} else {
  process.stdout.write(`[source-check] ${files.length} files passed syntax validation\n`);
}
