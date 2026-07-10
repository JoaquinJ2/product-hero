---
name: ph-domain-modeling
description: Build and sharpen the PM domain glossary in .product-hero/CONTEXT.md. Model-invoked by grill-with-docs, to-spec, decision-map, and synthesis when vocabulary needs sharpening.
---

# Domain Modeling (model-invoked)

**Not a slash command.** Invoked inline by `/ph-grill-docs`, `/ph-to-spec`, `/ph-decision-map`, `/ph-synthesis`, and future shaping skills when vocabulary needs sharpening.

Read this skill when another skill says "invoke domain-modeling" or when the user is resolving fuzzy product language.

## Target glossary

Product Hero maintains PM vocabulary in **`.product-hero/CONTEXT.md`** — not the repo root `CONTEXT.md` (that is Matt's engineering glossary). Read root `CONTEXT.md` for technical terms; write PM terms only under `.product-hero/`.

## When to invoke

- User uses a term that conflicts with the existing glossary
- Fuzzy or overloaded language needs a canonical term
- A new `{{core_entities.delivery_unit}}` or `{{core_entities.parent_unit}}` concept is introduced
- Domain relationships are being discussed and need precision

## During the session

### Challenge against the glossary

When the user uses a term that conflicts with `.product-hero/CONTEXT.md`, call it out: "Your glossary defines 'cancellation' as X, but you seem to mean Y — which is it?"

### Sharpen fuzzy language

Propose precise canonical terms: "You're saying 'account' — do you mean the Customer or the User?"

### Discuss concrete scenarios

Invent edge-case scenarios to probe boundaries between `parent_unit` and `delivery_unit`.

### Cross-reference with code

When the user states how something works, check the codebase. Surface contradictions between domain language and implementation.

### Map chat language to canonical English

The user may chat in any language. Before persisting:

1. Agree the concept in the user's language during the interview.
2. Choose a **canonical English term name** for the glossary entry.
3. Write the definition and `_Avoid_` list in English.

Example:

```
User (ES): "Cada cliente tiene varias páginas web"
→ Canonical term: **Client Site**
→ Definition (EN): "A deployable web property belonging to one client account."
```

Use `canonicalName` when the user's label differs from the English glossary heading (see `cli/lib/glossary.js`).

### Update CONTEXT.md inline

When a term is resolved, update `.product-hero/CONTEXT.md` **immediately**. Do not batch updates for the end of the session.

Use the format in [CONTEXT-FORMAT.md](./CONTEXT-FORMAT.md):

```markdown
**Term Name**:
One-sentence definition using config vocabulary where applicable.
_Avoid_: overloaded alternatives
```

`CONTEXT.md` is a glossary only — no implementation details, no specs, no scratch notes.

Optional CLI helper for deterministic upserts: `cli/lib/glossary.js` (`upsertGlossaryTerm`, `assertProductHeroWritePath`).

### Offer PDRs sparingly

Product Decision Records live in `.product-hero/decisions/` and are created by `/ph-ship-spec` (v1.1), not by domain-modeling during shaping. During v1, note strategic decisions in decision maps or spec drafts; do not create PDR files prematurely.

## Preconditions

Model-invoked skills inherit the caller's gate. If the caller is a user-invoked skill (`/ph-grill-docs`, `/ph-to-spec`, etc.), the standard gate in `skills/context-map.md` must pass first:

- Missing config → redirect to `/ph-bootstrap`
- Incomplete `context/*.md` → redirect to `/ph-setup-product`

## Matt coexistence

- **Read** repo root `CONTEXT.md` for engineering vocabulary when writing specs
- **Never write** to root `CONTEXT.md`, `docs/agents/`, or `.scratch/`
- **Write** only under `.product-hero/`

## English persistence

All glossary entries must be written in English regardless of chat language. See PRD §5.4 and `.cursor/rules/product-hero.mdc`.
