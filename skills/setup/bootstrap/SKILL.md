---
name: bootstrap
description: Initialize Product Hero polymorphic config with three business questions. Detects Matt setup and offers tracker import. Invokes setup-product when done.
---

# Bootstrap

Initialize `.product-hero/product-hero.config.json` and confirm folder scaffold exists.

## English persistence

The user may chat in any language. All persisted content (`product-hero.config.json`, `CONTEXT.md` updates) must be written in English.

## Config first

Read `.product-hero/product-hero.config.json` if it exists. After bootstrap, all skills use `{{vocabulary.spec_document_name}}`, `{{core_entities.delivery_unit}}`, `{{core_entities.parent_unit}}`, and other config keys — never hardcode "PRD" or "Feature".

## Preconditions

Skip the standard context gate (see `skills/context-map.md`). Requires `npx product-hero init` to have run (`.product-hero/` exists).

## Process

1. Confirm `.product-hero/` scaffold exists; if not, tell user to run `npx product-hero init`.
2. **Matt detection (PRD §12.3):** If `docs/agents/issue-tracker.md` exists, offer to import issue tracker provider/workspace into config. Do not modify `docs/agents/`.
3. Ask three questions: business model (`business_type`), delivery unit label (`core_entities.delivery_unit`), grouping criterion (`core_entities.parent_unit`).
4. Set `strategic_decision` label (PDR term) and `vocabulary` (`spec_document_name`, `user_target`) from answers.
5. Write `product-hero.config.json` with `issue_tracker.provider: "none"` unless user imports from Matt.
6. Ensure `folder_mapping` paths match scaffold (`context/`, `specs/draft/`, etc.).
7. Update `.product-hero/CONTEXT.md` with resolved canonical terms in English.
8. Redirect to `/setup-product` to fill the five context pillars.

## Side effects

- Writes: `product-hero.config.json`, `.product-hero/CONTEXT.md`
- Reads: repo root, `docs/agents/issue-tracker.md` (optional)
