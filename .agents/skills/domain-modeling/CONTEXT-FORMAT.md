# CONTEXT.md format (Product Hero)

Product Hero maintains PM vocabulary in **`.product-hero/CONTEXT.md`**. This is separate from the repo root `CONTEXT.md` (Matt's engineering glossary).

## Structure

```md
# Product Glossary

Domain vocabulary for this project. Terms are defined during `/ph-bootstrap` and sharpened by `/ph-grill-docs`.

> **Language policy:** All persisted artifacts are written in English. The user may chat in any language.

## Core entities

**Parent Unit**:
Groups related delivery units under a single parent.
_Avoid_: Epic (when business is not SaaS), Project (ambiguous)

**Delivery Unit**:
Minimum unit through the full cycle: /ph-to-spec → /ph-to-tickets → /ph-ship-spec.
_Avoid_: Feature (when business is not SaaS), Ticket, Story
```

## Term block format

Each term uses this exact shape:

```md
**Term Name**:
One or two sentence definition using config vocabulary where applicable.
_Avoid_: overloaded alternatives
```

## Rules

- **English only** in persisted entries. Map chat-language labels to canonical English term names before writing.
- **Be opinionated.** Pick one canonical term; list overloaded alternatives under `_Avoid_`.
- **Keep definitions tight.** One or two sentences. Define what it IS, not implementation detail.
- **Glossary only.** No specs, scratch notes, or code references in `CONTEXT.md`.
- **Update inline.** When a term is resolved during a session, write it immediately — do not batch at the end.
- **Use config vocabulary** for `parent_unit`, `delivery_unit`, and `spec_document_name` — never hardcode "PRD" or "Feature".

## CLI helper

When automating glossary updates from tooling, use `cli/lib/glossary.js`:

- `upsertGlossaryTerm(content, { name, canonicalName?, definition, avoid? })`
- `assertProductHeroWritePath('.product-hero/CONTEXT.md')` — enforces Matt coexistence
