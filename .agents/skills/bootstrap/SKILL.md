---
name: ph-bootstrap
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
2. **Matt detection (PRD §12.3):** Run `npx product-hero matt-info` (read-only). If `detected` is true, offer to import `provider` and `workspaceId` into `issue_tracker` in config. Do **not** modify `docs/agents/`, root `CONTEXT.md`, or `.scratch/`.
   - If root `CONTEXT.md` exists (`engineeringGlossaryDetected`), inform: "Engineering glossary detected — will read, not write."
3. Ask three questions (translate chat to English before persisting):
   - Business model → `business_type` (`agency`, `saas`, `consulting`, `physical`, `other`)
   - Delivery unit label → `core_entities.delivery_unit` (e.g. page, feature, deliverable)
   - Grouping criterion → `core_entities.parent_unit` (e.g. client, initiative, contract)
4. Ask for `domain` (product or company domain string) if still `unset`.
5. Build config using polymorphic defaults — vocabulary and `prioritization_framework` derive from `business_type`; never hardcode "PRD" or "Feature".
6. Write artifacts only under `.product-hero/`:
   - `product-hero.config.json` with `issue_tracker.provider: "none"` unless user accepts Matt import
   - Update `.product-hero/CONTEXT.md` glossary with resolved canonical terms in English
7. Run `npx product-hero validate` and fix any schema errors before continuing.
8. Redirect to `/ph-setup-product` to fill the five context pillars.
9. If the user wants tickets in an external tracker (not `provider: none`), recommend `/ph-setup-tracker` after `/ph-setup-product` — unless `docs/agents/issue-tracker.md` already exists (Matt or prior setup), in which case `/ph-setup-tracker` only syncs config.

## Implementation helpers

When scripting or automating bootstrap, use the package library (do not duplicate logic):

- `cli/lib/ph-bootstrap.js` — `buildBootstrapConfig()`, `updateContextGlossary()`, `writeBootstrapArtifacts()`
- `cli/lib/matt-import.js` — `readMattIssueTracker()` (read-only Matt detection)
- `cli/lib/interpolate.js` — `interpolate()` for `{{vocabulary.*}}` templates after config is saved

## Side effects

- Writes: `.product-hero/product-hero.config.json`, `.product-hero/CONTEXT.md`
- Reads: repo root, `docs/agents/issue-tracker.md` (optional, read-only)
- Never writes: `docs/agents/`, root `CONTEXT.md`, `.scratch/`
