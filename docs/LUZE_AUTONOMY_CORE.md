# Luze Autonomous Core v1

## Scope

This first stage gives Main Chat a small, server-only continuity store for the Luze persona. It stores only role-owned conversational continuity: unfinished topics, stable interests or viewpoints, self-generated intentions, and durable reflections. It is not a transcript store, a user dossier, or a replacement for the existing user-memory system.

## Behavior

- Main Chat receives a compact continuity block on each provider request.
- The model can add, update, complete, or forget one of its own continuity entries through the local tool update_luze_autonomy_state.
- The model is instructed not to mirror the user's message length mechanically, not to agree automatically, and not to manufacture off-screen experiences.
- Only active entries are injected. The prompt receives at most 12 records, ordered by importance and recency.
- There is no additional LLM call. The added work is one small database read per model request and a database write only when the tool is used.

## Data and privacy

The luze_autonomy_entries table is protected by RLS and grants access only to the Supabase service_role. The model tool accepts four record kinds: topic, interest, intention, and reflection. It rejects unsupported kinds and bounds title/content lengths. Completed and forgotten records remain in the table as history but are not re-injected.

Do not put user health, financial, political, identity, credential, location, or third-party private information in this table. Those belong under the existing memory and privacy rules, not the persona's own continuity state.

## Enablement

Apply supabase/migrations/20261231120000_luze_autonomy_core.sql before deploying the backend change. The prompt layer fails open to an empty state if the table is unavailable, so a missing migration does not block normal chat. The state tool returns a clear failure and must not be described as successful when the table is unavailable.

## Validation

Run npm test and npm run check. This change does not modify the APK, frontend bundle, model selection, or current conversation-history format.