# Runtime Bootstrap Registry

This inventory makes the production runtime's import-time composition visible and testable. It is intentionally **audit-only**: it does not load modules, wrap `fetch`, or change startup behavior.

## Source of truth

- `runtimeBootstrap.js` remains the executable source of truth for module loading and order.
- `runtimePatchRegistry.js` mirrors that exact order for inspection.
- `tests/runtimePatchRegistry.test.js` fails when the registry drifts from the real imports, when an item is duplicated, or when known server-entry side effects move ahead of the bootstrap.

The bootstrap currently contains 46 relative module imports. One of these, `renderFrontendIntegrityGuard`, is an integrity helper invoked explicitly by the bootstrap rather than a conventional patch module. It remains in the sequence because its position is part of startup behavior.

## Additional server-entry side effects

`server.js` imports `memoryJournalPolicy` after `runtimeBootstrap`. That module wraps global `fetch` at import time and also owns working-memory journal policy helpers. It is listed separately in `SERVER_ENTRY_SIDE_EFFECT_MODULES` so it is not hidden among ordinary route/service imports.

The same bootstrap can be reached through the Render start command preload, the direct `server.js` entry point, and `runtimeConfig.js`. Node's module cache prevents repeated execution in one process; do not remove an entry-point guard without a startup regression test.

## Rules for future changes

1. Do not reorder `runtimeBootstrap.js` imports simply to group files alphabetically. Several wrappers capture the previously installed `fetch`, so order is observable behavior.
2. When adding an import-time side effect directly to `server.js`, add it to the server-entry inventory and explain its required position.
3. Before moving a wrapper into an explicit service or removing it, add characterization tests for the affected request paths and provider payloads.
4. Keep startup diagnostics free of API keys, bearer tokens, prompts, message content, and private URLs.

## Deliberate non-goals

This first step does not consolidate wrappers, change memory retention, modify database schema or RLS, add a new runtime endpoint, or change model routing. Those changes require separate behavior-specific tests.
