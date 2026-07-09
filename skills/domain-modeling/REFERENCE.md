# Domain Modeling (model-invoked)

**Not a slash command.** Invoked inline by `/grill-with-docs`, `/to-spec`, `/decision-map`, and future shaping skills when vocabulary needs sharpening.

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

### Update CONTEXT.md inline

When a term is resolved, update `.product-hero/CONTEXT.md` immediately. Do not batch. Use this format per term:

```markdown
**Term Name**:
One-sentence definition using config vocabulary where applicable.
_Avoid_: overloaded alternatives
```

`CONTEXT.md` is a glossary only — no implementation details, no specs, no scratch notes.

### Offer PDRs sparingly

Product Decision Records live in `.product-hero/decisions/` and are created by `/ship-spec` (v1.1), not by domain-modeling during shaping. During v1, note strategic decisions in decision maps or spec drafts; do not create PDR files prematurely.

## Matt coexistence

- **Read** repo root `CONTEXT.md` for engineering vocabulary when writing specs
- **Never write** to root `CONTEXT.md`, `docs/agents/`, or `.scratch/`
- Map user's chat language to canonical English terms in `.product-hero/CONTEXT.md`

## English persistence

All glossary entries must be written in English regardless of chat language. See PRD §5.4 and `.cursor/rules/product-hero.mdc`.
