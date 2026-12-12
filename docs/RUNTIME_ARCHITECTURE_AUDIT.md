# OurHome Runtime Architecture Audit

Audit date: 2026-12-12
Scope: read-only inspection of the backend runtime bootstrap, chat context/tool routing, MCP integration, Supabase schema/security posture, and current deployment state.

## Executive assessment

The application is operational. The main engineering risk is not one isolated feature; it is the growing number of runtime patches loaded by `runtimeBootstrap.js`. These patches are currently the compatibility mechanism for behavior that increasingly belongs in explicit services. A wholesale rewrite would be high risk. Refactor incrementally, preserve behavior with characterization tests, and move one concern at a time behind stable interfaces.

## Current runtime composition

`server.js` loads `runtimeBootstrap.js` before Express initialization. The bootstrap imports the following runtime layers in a deliberate order:

- Request and persistence reliability: chat idempotency, Supabase quota circuit, Neon failover fetch, runtime timeout guard.
- Memory and continuity: theater memory fact deduplication, memory layer, theater memory economy, theater memory, raw turns, memory journal presentation, context ledger, lorebook, chat history search resilience, session-summary economy.
- Model transport and cost: model token limits, thinking transport, API usage audit, non-chat budget, background AI cost guard, model-call singleflight, Luze door cost guard.
- Prompt and payload composition: main chat payload budget, current-turn guard, prompt cleanup, chat tool economy, theater prompt autonomy/budget/context window/reply length/thinking.
- Feature routes and persistence patches: toybox routes/farm/social/drawing, private room, learning resilience, autonomy settings, intimacy flow, photo retention/vision, theater paging/branch actions.

The order is behaviorally significant because several modules wrap global `fetch`. Do not reorder these imports casually.

## Findings and recommendations

### P0 — Preserve existing behavior while making the runtime observable

1. Add a machine-readable runtime patch registry (name, concern, install order, owner, status, tests) and a test that verifies the declared bootstrap sequence.
2. Add characterization tests around the final provider payload for formal Chat and Theater before moving any wrapper.
3. Add a diagnostic-only startup summary listing active patch names and order. Do not log secrets, prompt content, or user data.

### P1 — Consolidate model transport

Create a single explicit ModelGateway for provider request construction, timeout/abort handling, error classification, cooldown state, and retry policy. Migrate callers incrementally. Keep thinking transport and provider-specific compatibility behind adapters. Do not retry non-retryable errors such as invalid model names; do not retry a 429 until the provider's retry-after/cooldown policy allows it.

Acceptance criteria:
- A request is attempted only on the selected provider/model unless an explicit fallback policy is configured.
- 429, 5xx, timeout, invalid model, and authentication errors are classified separately.
- Retries and fallbacks are visible in usage diagnostics and do not silently multiply API calls.
- Existing thinking metadata and tool-call payloads remain intact.

### P1 — Make context compilation the single owner of prompt assembly

Treat `chatContextCompiler.js` and its source-priority model as the canonical context interface. Migrate context producers to return typed context blocks rather than independently wrapping provider fetch. Keep live turns above summaries and recalled memories. Add tests for token budget, source priority, truncation, and duplicate facts.

### P1 — Make tool routing explicit and deterministic

Keep `chatToolRouter.js` as the policy boundary for tool intent. Keep MCP execution authorization in `integrations.js` and `gameMcpPolicy.js`; tool exposure alone is not authorization. Add contract tests for:
- game intent only exposes opted-in Agent Inception connections;
- ordinary chat does not load game write tools;
- unsupported hosts cannot execute game writes;
- tool execution failures are returned as structured diagnostics;
- one game task does not also trigger an unrelated web-search tool load.

### P2 — Unify memory lifecycle semantics, not necessarily tables

The database has distinct memory, event, mark, consolidation, and session-summary tables. Keep their normalized responsibilities unless query evidence proves a schema change is needed. Define one lifecycle state model for temporary, active/unfinished, consolidated, archived, and expired items. Expiration must not silently discard unfinished tasks. Add migration and backfill tests before changing lifecycle behavior.

### P2 — Add MCP task/session lifecycle

A successful MCP connection test only proves the server can be reached and tools can be listed. It does not prove the model selected the tools or that a game world accepted an action. Track a game task from intent detection through join/look/action/result/persist/summary. Add bounded action and model-call budgets, resumable state, and a completion event for the existing proactive-message mechanism.

### P2 — Database maintenance

The inspected public tables have RLS enabled. The sampled role grants showed no direct table SELECT/INSERT grants for anon or authenticated. Security advisor warnings about RLS policies without policies should be reviewed alongside the actual service-role access path; do not add broad policies merely to silence warnings. Review unused indexes against query plans and write cost before dropping any. Review extension schema warnings in a dedicated migration, not as an ad hoc production change.

## Safe implementation sequence

1. Add runtime patch inventory and bootstrap-order test.
2. Add ModelGateway contract tests and move one low-risk provider helper at a time.
3. Add context compiler characterization tests, then migrate one context producer at a time.
4. Expand MCP routing/authorization tests and task lifecycle persistence.
5. Define memory lifecycle state transitions and backfill tests.
6. Only then consider removing legacy patch wrappers.

## Explicit non-goals for this audit

- No production database mutation.
- No RLS policy changes.
- No deletion of memory or message records.
- No API key, endpoint, model selection, or budget changes.
- No global fetch wrapper reordering.
- No automatic migration of all patch modules in one release.

## Operational notes

A Vercel frontend deployment and Render backend deployment were observed as healthy during the audit. The Agent Inception MCP connection test is not a substitute for an end-to-end game action test. The MCP world URL is a bearer-like access credential and must not be committed to source control or logs.
