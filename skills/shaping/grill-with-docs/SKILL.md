---
name: grill-with-docs
description: Relentless interview sharpening the PM domain model. Updates CONTEXT.md live via domain-modeling patterns.
---

# Grill With Docs

Stress-test product vocabulary and domain boundaries before writing specs.

## English persistence

The user may chat in any language. All glossary updates in `.product-hero/CONTEXT.md` must be written in English.

## Config first

Read `.product-hero/product-hero.config.json`. Frame questions using `{{core_entities.delivery_unit}}`, `{{core_entities.parent_unit}}`, and `{{vocabulary.spec_document_name}}`.

## Preconditions

Run the standard gate in `skills/context-map.md`. Redirect to `/bootstrap` or `/setup-product` if preconditions fail.

## Process

1. Read `.product-hero/CONTEXT.md` and all `context/*.md` files.
2. Optionally read repo root `CONTEXT.md` and codebase for technical alignment (Matt coexistence — read only).
3. Ask probing questions about fuzzy terms, edge cases, and entity boundaries.
4. Invoke **domain-modeling** (`skills/domain-modeling/REFERENCE.md`) to update `CONTEXT.md` inline as terms crystallize.
5. Challenge conflicts: "Your glossary defines X, but you seem to mean Y — which is it?"
6. Invent concrete scenarios to test relationships between `{{core_entities.parent_unit}}` and `{{core_entities.delivery_unit}}`.
7. Summarize sharpened vocabulary and recommend next step (`/decision-map`, `/grill-strategy`, or `/to-spec`).

## Side effects

- Writes: `.product-hero/CONTEXT.md`
- Reads: config, `context/`, Matt root `CONTEXT.md`, codebase
