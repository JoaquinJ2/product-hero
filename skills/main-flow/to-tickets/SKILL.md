---
name: to-tickets
description: Create vertical slices from a draft spec — embedded in spec for md-only mode, or in issue tracker with HITL when connected.
---

# To Tickets

Break a draft spec into executable vertical slices (tracer bullets).

## English persistence

The user may chat in any language. Slice titles, descriptions, acceptance criteria, and spec updates must be written in English.

## Config first

Read `.product-hero/product-hero.config.json`. Behavior depends on `issue_tracker.provider` and `sync_mode`.

## Preconditions

Run the standard gate in `skills/context-map.md`. Requires an existing draft spec for the target `{{core_entities.delivery_unit}}`.

## Process

1. Read the target draft spec, config, and relevant codebase areas.
2. **md-only** (`provider: none`): write `## Vertical Slices` section inside the draft spec with slice titles, scope, and acceptance criteria.
3. **Tracker connected**: draft vertical slices, then present HITL consent table before creating issues in Jira/Linear/GitHub.
4. On tracker write approval (`[Y]`), create tickets and update spec frontmatter with `tracker_refs` / `tracker_parent`.
5. Ensure slices cut through all layers end-to-end (vertical, not horizontal).
6. Never store local ticket copies when tracker is connected — refs in frontmatter only.
7. Suggest `/handoff` after slices are created.

## Side effects

- Writes: draft spec MD; tracker (HITL only)
- Reads: draft spec, config, codebase
