---
name: to-spec
description: Generate or iterate a polymorphic spec in specs/draft/. Uses live specs as baseline when they exist.
---

# To Spec

Write or iterate a `{{vocabulary.spec_document_name}}` for a `{{core_entities.delivery_unit}}` in draft specs folder.

## English persistence

The user may chat in any language. The full spec body and frontmatter values must be written in English.

## Config first

Read `.product-hero/product-hero.config.json`. Paths from `folder_mapping.delivery_specs_draft` and `folder_mapping.delivery_specs_live`. Never hardcode "PRD".

## Preconditions

Run the standard gate in `skills/context-map.md`. Redirect to `/bootstrap` or `/setup-product` if preconditions fail.

## Process

1. Read config, all `context/*.md`, and `.product-hero/CONTEXT.md`.
2. Read Matt root `CONTEXT.md` and explore codebase for technical constraints (read only).
3. Determine `parent_unit` and `delivery_unit` slugs; use `_unassigned/` bucket only when parent is genuinely unclear.
4. If a live spec exists for this unit, enter **iteration mode** — read live as baseline, write changes to draft.
5. Invoke **domain-modeling** (`skills/domain-modeling/SKILL.md`) for any new terms introduced in the spec; update `.product-hero/CONTEXT.md` inline.
6. Write spec to `specs/draft/{parent_unit}/{delivery-unit}.md` with YAML frontmatter (`delivery_unit`, `parent_unit`, optional `tracker_refs`).
7. Promote entry in `roadmap.md` from Next → Now when appropriate.
8. Suggest `/to-tickets` for vertical slices.

## Side effects

- Writes: `specs/draft/`, `roadmap.md`, optionally `.product-hero/CONTEXT.md`
- Reads: config, `context/`, `specs/live/`, codebase, Matt `CONTEXT.md`
