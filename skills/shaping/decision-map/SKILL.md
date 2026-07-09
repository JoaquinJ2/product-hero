---
name: decision-map
description: Create a decision map for complex initiatives. Resolves open questions ticket-by-ticket across sessions in maps/.
---

# Decision Map

Structure multi-question initiatives as a decision map before writing a full spec.

## English persistence

The user may chat in any language. All map content in `maps/{slug}.md` must be written in English.

## Config first

Read `.product-hero/product-hero.config.json`. Use `{{core_entities.delivery_unit}}` and folder paths from `folder_mapping.maps`.

## Preconditions

Run the standard gate in `skills/context-map.md`. Redirect to `/bootstrap` or `/setup-product` if preconditions fail.

## Process

1. Read `.product-hero/CONTEXT.md` and config.
2. Identify the initiative slug and list open decisions (unknowns, forks, dependencies).
3. Create or update `maps/{slug}.md` with one section per open question ("ticket").
4. For each ticket: state the question, options, constraints, and resolution status.
5. Invoke **domain-modeling** (`skills/domain-modeling/SKILL.md`) when vocabulary decisions arise; update `.product-hero/CONTEXT.md` inline.
6. Work one ticket at a time; support handoff between sessions (`/handoff`).
7. When all tickets resolved, recommend `/grill-strategy` or `/to-spec`.

## Side effects

- Writes: `maps/{slug}.md`, optionally `.product-hero/CONTEXT.md`
- Reads: `CONTEXT.md`, config, related specs if any
