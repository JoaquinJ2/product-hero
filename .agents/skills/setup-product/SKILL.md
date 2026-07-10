---
name: ph-setup-product
description: Sequential interview filling five strategic context pillars — business model, personas, principles, OKRs, and product stack.
---

# Setup Product

Fill `.product-hero/context/` with long-term product memory through a structured interview.

## English persistence

The user may chat in any language. All persisted content in `context/*.md` and `CONTEXT.md` must be written in English.

## Config first

Read `.product-hero/product-hero.config.json`. Use `{{vocabulary.user_target}}`, `{{core_entities.parent_unit}}`, `{{core_entities.delivery_unit}}`, and related keys in questions and outputs — never hardcode "PRD" or "Feature".

## Preconditions

Requires bootstrapped `product-hero.config.json` (`domain` not `unset`). Skips context completeness gate — this skill fills the gap. See `skills/context-map.md`.

Verify bootstrap ran: `npx product-hero gate` should redirect to `/ph-setup-product`, not `/ph-bootstrap`.

## Process

1. Read config. Run `npx product-hero gate` to list incomplete context files (if any).
2. Interview sequentially on five pillars (one file each). Use config vocabulary in prompts:
   - **Finance** → `context/business-model.md` — revenue, pricing, metrics, unit economics
   - **Archetypes** → `context/user-personas.md` — primary `{{vocabulary.user_target}}` personas
   - **Principles** → `context/product-principles.md` — non-negotiable product principles
   - **OKRs** → `context/current-okrs.md` — current objectives and key results
   - **Product stack** → `context/product-stack.md` — surfaces, integrations, PM-relevant constraints
3. Before writing each file, translate agreed answers to concise English prose. Remove all `TODO` placeholders.
4. Cross-check terminology against `.product-hero/CONTEXT.md`; update glossary inline if new canonical terms were resolved (English only).
5. After all five files are written, run `npx product-hero gate` — it must exit 0 ("Preconditions met").
6. Suggest next step: `/ph-grill-docs` or `/ph` for routing.

## Implementation helpers

- `cli/lib/ph-setup-product.js` — `CONTEXT_PILLARS`, `auditContextPillars()`, `writeContextPillar()`
- `cli/lib/context.js` — `isContextComplete()`, `findIncompleteContextFiles()`
- `cli/lib/gate.js` — `runPreconditionGate()` (used by `npx product-hero gate`)

## Side effects

- Writes: `.product-hero/context/*.md`, optionally `.product-hero/CONTEXT.md`
- Reads: `.product-hero/product-hero.config.json`, existing `.product-hero/context/*.md`
