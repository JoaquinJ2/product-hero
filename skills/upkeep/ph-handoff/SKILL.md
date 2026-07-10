---
name: ph-handoff
description: Compress the current session into telemetry/session-state.json for a clean handoff to the next session.
---

# Handoff

Save a compact session snapshot so the next conversation can resume without re-reading the full chat.

## English persistence

The user may chat in any language. `telemetry/session-state.json` content must be written in English.

## Config first

Read `.product-hero/product-hero.config.json` for paths and vocabulary in the summary (`{{core_entities.delivery_unit}}`, `{{core_entities.parent_unit}}`).

## Preconditions

Requires initialized `.product-hero/`. Does **not** require complete `context/` (handoff is useful mid-setup too). Does not run the full context gate.

## High token warning

When chat history exceeds ~30 messages, warn with:

`⚠️ High token window. Consider /ph-handoff.`

Use `shouldWarnHighTokenWindow()` / `buildHighTokenWarning()` from the CLI helpers. Persist `high_token_warning` and `chat_message_count` in `session-state.json` when applicable.

## Process

1. Review the current session: decisions made, artifacts created or modified, open questions.
2. List active `{{core_entities.delivery_unit}}` items and their spec or decision-map paths.
3. Note pending HITL actions or unresolved decision-map tickets.
4. Write `telemetry/session-state.json` with: timestamp, active units, file paths touched, pending HITL, decision-map notes, open questions, session summary, next recommended skill.
5. Print a short human-readable summary for the user.
6. Recommend `/ph` if the user is unsure what to run next.

## Session state shape

`writeSessionState()` writes JSON with:

- `timestamp`, `delivery_unit_label`, `parent_unit_label`
- `active_units[]` (`delivery_unit`, `parent_unit`, `spec_path`, `map_path`, `status`)
- `files_touched[]`, `pending_hitl[]`, `decision_map_notes[]`, `open_questions[]`
- `session_summary`, `next_recommended_skill`
- `chat_message_count`, `high_token_warning`

## Implementation helpers

When scripting or automating handoff, use the package library (do not duplicate logic):

- `cli/lib/handoff.js` — `resolveSessionStatePath()`, `buildSessionState()`, `writeSessionState()`, `readSessionState()`, `buildHandoffSummary()`, `shouldWarnHighTokenWindow()`, `buildHighTokenWarning()`
- `cli/lib/telemetry.js` — `recordHandoffUsageMetric()`, `maybeRecordHighTokenGateWarning()`, `appendUsageMetric()`, `appendEvolutionBacklogEntry()`
- `cli/lib/glossary.js` — `assertProductHeroWritePath()` before writing `telemetry/session-state.json`
- `cli/lib/decision-map.js` — `buildHandoffSummary()` for open decision-map tickets

`writeSessionState()` returns `{ sessionStatePath, summary, highTokenWarning, nextSkill: "/ph" }` and appends a `/ph-handoff` row to `telemetry/usage-metrics.json`.

## External systems

Handoff writes **only** under `.product-hero/telemetry/` (`session-state.json`, `usage-metrics.json`). Never mutate engineering-owned paths, specs, trackers, or any external system.

## Side effects

- Writes: `telemetry/session-state.json`, `telemetry/usage-metrics.json` (usage metric row)
- Reads: session context, config, recent artifacts, optional decision maps
- Never writes: `docs/agents/`, root `CONTEXT.md`, `.scratch/`, external tracker, specs, or maps (unless the user explicitly asks separately)
