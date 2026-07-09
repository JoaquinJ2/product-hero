---
name: setup-product
description: Sequential interview filling five strategic context pillars — business model, personas, principles, OKRs, and product stack.
---

# Setup Product

Fill `.product-hero/context/` with long-term product memory through a structured interview.

## English persistence

The user may chat in any language. All persisted content in `context/*.md` and `CONTEXT.md` must be written in English.

## Config first

Read `.product-hero/product-hero.config.json`. Use `{{vocabulary.user_target}}`, `{{core_entities.parent_unit}}`, and related keys in questions and outputs.

## Preconditions

Requires valid `product-hero.config.json` (from `/bootstrap`). Skips context completeness gate — this skill fills the gap. See `skills/context-map.md`.

## Process

1. Read config and list which `context/*.md` files are missing, empty, or contain `TODO`.
2. Interview sequentially on five pillars (one file each):
   - **Finance** → `context/business-model.md`
   - **Archetypes** → `context/user-personas.md`
   - **Principles** → `context/product-principles.md`
   - **OKRs** → `context/current-okrs.md`
   - **Product stack** → `context/product-stack.md`
3. Replace `TODO` placeholders with concise English prose; remove placeholder markers.
4. Cross-check terminology against `.product-hero/CONTEXT.md`; update glossary terms inline if resolved.
5. Confirm all five files are complete before declaring setup done.
6. Suggest next step: `/grill-with-docs` or `/ask-hero` for routing.

## Side effects

- Writes: `context/*.md`, optionally `CONTEXT.md`
- Reads: `product-hero.config.json`, existing `context/*.md`
