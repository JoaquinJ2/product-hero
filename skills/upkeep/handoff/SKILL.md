---
name: handoff
description: Compress the current session into telemetry/session-state.json for a clean handoff to the next session.
---

# Handoff

Save a compact session snapshot so the next conversation can resume without re-reading the full chat.

## English persistence

The user may chat in any language. `telemetry/session-state.json` content must be written in English.

## Config first

Read `.product-hero/product-hero.config.json` for paths and vocabulary in the summary.

## Preconditions

Requires initialized `.product-hero/`. Does not require complete `context/` (handoff is useful mid-setup too).

## Process

1. Review the current session: decisions made, artifacts created or modified, open questions.
2. List active `{{core_entities.delivery_unit}}` items and their spec paths.
3. Note pending HITL actions or unresolved decision-map tickets.
4. Write `telemetry/session-state.json` with: timestamp, active units, file paths touched, next recommended skill.
5. Print a short human-readable summary for the user.
6. Recommend `/ask-hero` if the user is unsure what to run next.

## Side effects

- Writes: `telemetry/session-state.json`
- Reads: session context, config, recent artifacts
