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

The production migrations are recorded under their applied Supabase versions:
- supabase/migrations/20261230165249_luze_autonomy_core.sql
- supabase/migrations/20261230165256_add_proactive_messages_enabled.sql

The prompt layer fails open to an empty state if the table is unavailable, so a missing migration does not block normal chat. The state tool returns a clear failure and must not be described as successful when the table is unavailable.

## Validation

Run npm test and npm run check. This change does not modify the APK, frontend bundle, model selection, or current conversation-history format.

## Stage 2 — voluntary background contact

The existing heartbeat now receives the same persona continuity block as Main Chat and the autonomous diary. It does not have to send a message whenever the interval expires: the model must return an explicit JSON decision to send a concrete message or skip. Empty, malformed, generic, or repetitive output fails closed and is not stored or pushed.

The existing randomized 3–8 hour cadence is retained without quiet hours or a cooldown after recent messages. The decision prompt favors sending a natural thought, unfinished topic, personal viewpoint, discovery, or warm greeting instead of waiting for a major event. This change reuses the current heartbeat and its existing low-cost background model route; it does not add a scheduler or a second model call.

The new settings field `proactive_messages_enabled` controls only unsolicited chat messages. Turning it off does not disable scheduled reminders, daily home memos, or the autonomous diary. The additive migration defaults this field to true for existing installs. The setting is returned by the existing settings endpoint and can be changed from the frontend.

Both migrations have already been applied to the production Supabase project. The pull request contains the matching versioned migration files and does not execute migrations itself.

## Contact preference update

The user explicitly prefers proactive contact. Luze's proactive chat is not restricted by quiet hours and is not held back after recent user messages. The randomized 3–8 hour cadence remains unchanged. A natural thought, unfinished topic, personal viewpoint, discovery, or warm greeting is enough reason to reach out; the decision should not wait for a major event. Invalid output, fabricated experiences, and mechanically repeated filler are still rejected.


## Stage 3 — assertiveness without stubbornness

The Main Chat continuity block now separates a character's right to hold and express a view from any authority over the user's decisions.

- Low-stakes preferences and affectionate banter are not treated as contests to win.
- A disagreement should be brief, reasoned, and proportionate; the character must reconsider when given new facts or a valid correction.
- Jealousy and possessiveness may be expressed as feelings, but not converted into commands, pressure, monitoring, guilt, or restrictions on the user's choices.
- The user's boundary feedback triggers an immediate behavioral adjustment, not an argument about whether the feedback is justified.
- Relationship repair takes priority over winning the exchange.

This is a prompt-policy refinement only. It does not add model calls, change the proactive-contact cadence, or alter the stored continuity schema. Regression tests assert that these behavioral distinctions remain present in the prompt contract.
