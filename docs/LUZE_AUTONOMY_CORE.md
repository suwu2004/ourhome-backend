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

## Stage 2 — voluntary background contact

The existing heartbeat now receives the same persona continuity block as Main Chat and the autonomous diary. It does not have to send a message whenever the interval expires: the model must return an explicit JSON decision to send a concrete message or skip. Empty, malformed, generic, or repetitive output fails closed and is not stored or pushed.

Background contact is suppressed from 22:00 through 07:59 China time and for 90 minutes after the latest user message in the target conversation. The existing randomized 3–8 hour cadence is retained. This change reuses the current heartbeat and its existing low-cost background model route; it does not add a scheduler or a second model call.

The new settings field \`proactive_messages_enabled\` controls only unsolicited chat messages. Turning it off does not disable scheduled reminders, daily home memos, or the autonomous diary. The additive migration \`20261231130000_add_proactive_messages_enabled.sql\` defaults this field to true for existing installs. The setting is returned by the existing settings endpoint and can be changed from the frontend.

Apply both migrations before deploying the backend. No migration is executed by this pull request.


## Contact preference update

Luze's proactive chat is not restricted by quiet hours and is not held back after recent user messages. The user explicitly prefers proactive contact. The existing randomized 3–8 hour heartbeat cadence remains unchanged; this stage removes only the added time-of-day and recent-activity filters. The decision prompt now favors sending a natural thought, unfinished topic, personal viewpoint, discovery, or warm greeting instead of waiting for a major event. It still rejects fabricated experiences, invalid output, and mechanically repeated filler.
