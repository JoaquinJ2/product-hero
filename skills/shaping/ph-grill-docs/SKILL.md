---
name: ph-grill-docs
description: Relentless interview sharpening the PM domain model. Updates .product-hero/CONTEXT.md live via domain-modeling.
---

# Grill With Docs

Stress-test product vocabulary and domain boundaries before writing specs.

## English persistence

The user may chat in any language. All glossary updates in `.product-hero/CONTEXT.md` must be written in English.

## Config first

Read `.product-hero/product-hero.config.json`. Frame questions using `{{core_entities.delivery_unit}}`, `{{core_entities.parent_unit}}`, and `{{vocabulary.spec_document_name}}`.

## Preconditions

Run the standard gate in `skills/context-map.md`. Redirect to `/ph-bootstrap` or `/ph-setup-product` if preconditions fail.

## Process

1. Read `.product-hero/CONTEXT.md` and all `context/*.md` files.
2. Load **domain-modeling** (`skills/ph-domain-modeling/SKILL.md`) — you will invoke it throughout the interview.
3. Optionally read repo root `CONTEXT.md` and codebase for technical alignment (Matt coexistence — read only).
4. Ask probing questions about fuzzy terms, edge cases, and entity boundaries.
5. **After each resolved term**, invoke domain-modeling and update `.product-hero/CONTEXT.md` inline immediately (never batch for end of session). Map chat-language labels to canonical English term names.
6. Challenge conflicts: "Your glossary defines X, but you seem to mean Y — which is it?"
7. Invent concrete scenarios to test relationships between `{{core_entities.parent_unit}}` and `{{core_entities.delivery_unit}}`.
8. Summarize sharpened vocabulary and recommend next step (`/ph-decision-map`, `/ph-grill-strategy`, or `/ph-to-spec`).

## Side effects

- Writes: `.product-hero/CONTEXT.md`
- Reads: config, `context/`, optional root `CONTEXT.md`, codebase
