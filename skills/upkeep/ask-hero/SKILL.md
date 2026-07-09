---
name: ask-hero
description: Router skill — translates user intent into the right Product Hero pipeline command.
---

# Ask Hero

Help the user find the right skill for their current need.

## English persistence

The user may chat in any language. Any artifacts written as a result of routing must be in English.

## Config first

Read `.product-hero/product-hero.config.json` to tailor recommendations to `{{core_entities.delivery_unit}}` vocabulary.

## Preconditions

Light gate only: if `.product-hero/` is missing, recommend `npx product-hero init` then `/bootstrap`. See `skills/context-map.md` for full pipeline.

## Process

1. Understand what the user wants (discover, shape, spec, tickets, upkeep).
2. Check initialization state: config exists? context complete?
3. Map intent to v1 pipeline:
   - Not initialized → `npx product-hero init` + `/bootstrap`
   - Config but empty context → `/setup-product`
   - Vague idea → `/grill-with-docs`
   - Complex open questions → `/decision-map`
   - Strategy validation → `/grill-strategy`
   - Ready to document → `/to-spec`
   - Ready to break down → `/to-tickets`
   - End of session → `/handoff`
4. Explain why that skill fits; offer to run it.
5. Optionally consult global skill registry for v1.1+ skills not yet installed.

## Side effects

- Writes: none (router only)
- Reads: config, `context/`, `telemetry/session-state.json` if present
