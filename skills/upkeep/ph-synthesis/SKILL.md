---
name: ph-synthesis
description: Cluster unstructured dumps into grouped opportunities, update user personas, and emit roadmap-ready synthesis lines for /ph-prioritize.
---

# Synthesis

Turn unstructured input (transcripts, notes, `/ph-capture-feedback` synthesis notes) into grouped opportunities for roadmap planning (PRD §6.4).

## English persistence

The user may chat in any language. Opportunity summaries, persona updates, and roadmap lines must be written in English.

## Config first

Read `.product-hero/product-hero.config.json` first:

- `{{core_entities.delivery_unit}}`, `{{core_entities.parent_unit}}`
- `{{vocabulary.user_target}}`, `{{vocabulary.spec_document_name}}`

Never hardcode static terms like "PRD" or "Feature". Use config vocabulary throughout.

## Preconditions

Run the standard gate in `skills/context-map.md`. Redirect to `/ph-bootstrap` or `/ph-setup-product` when the gate fails.

## Process

1. Run `runPreconditionGate()` from `cli/lib/gate.js`.
2. Frame the session with `buildSynthesisBrief()`.
3. Accept unstructured text and/or prior `/ph-capture-feedback` notes (`buildSynthesisInputNotes()` format).
4. Parse input with `parseSynthesisInput()` (auto-detects capture-feedback vs raw dumps).
5. Cluster signals into opportunities with `clusterOpportunities()`.
6. Present grouped opportunities in chat or Canvas via `buildSynthesisOpportunitiesDocument()`.
7. Emit roadmap-ready Later/Next lines with `buildRoadmapOpportunityLines()` using `source: synthesis-YYYY-MM-DD`.
8. When persona archetype signals emerge, update `context/user-personas.md` with `writeUserPersonaUpdates()`.
9. When glossary terms shift, invoke **domain-modeling** (`skills/ph-domain-modeling/SKILL.md`) and update `.product-hero/CONTEXT.md` inline.
10. Recommend `/ph-prioritize` to score and place roadmap lines, or `/ph-to-spec` when one opportunity is ready to shape.

## Input formats

| Format | Parser | Typical source |
|---|---|---|
| Capture-feedback notes | `parseCaptureFeedbackNotes()` | `/ph-capture-feedback` synthesis notes in chat |
| Unstructured dump | `parseUnstructuredInput()` | Transcripts, support notes, pasted bullets |
| Auto | `parseSynthesisInput()` | Either format |

## Roadmap output

`/ph-synthesis` does **not** rewrite `roadmap.md` directly — `/ph-prioritize` remains the sole writer of strategic order. Emit lines like:

```markdown
- [bulk-invite-from-csv] parent: acme-corp | source: synthesis-2026-07-09
```

Hand these lines to `/ph-prioritize` or paste into the Later/Next discussion.

## Domain modeling

When `detectDomainTermsNeedingModeling()` returns terms, invoke domain-modeling before persisting glossary-sensitive summaries. Map chat-language labels to canonical English term names in `.product-hero/CONTEXT.md`.

## Implementation helpers

- `cli/lib/synthesis.js` — `getSynthesisVocabulary()`, `buildSynthesisBrief()`, `parseSynthesisInput()`, `clusterOpportunities()`, `buildSynthesisOpportunitiesDocument()`, `buildRoadmapOpportunityLines()`, `detectPersonaArchetypeUpdates()`, `writeUserPersonaUpdates()`, `detectDomainTermsNeedingModeling()`, `suggestNextSkill()`, `runSynthesis()`
- `cli/lib/capture-feedback.js` — `buildSynthesisInputNotes()` for prior feedback sessions
- `cli/lib/gate.js` — `runPreconditionGate()`
- `cli/lib/glossary.js` — `assertProductHeroWritePath()` before persona writes

`runSynthesis()` returns `{ signals, opportunities, document, roadmapLines, sourceTag, personaUpdates, domainTerms, shouldInvokeDomainModeling, nextSkill, personasWrite }`.

## Side effects

- Writes: `context/user-personas.md` when archetype updates are applied
- May write: `.product-hero/CONTEXT.md` via domain-modeling when terms shift
- Reads: config, `context/user-personas.md`, optional `/ph-capture-feedback` notes, codebase for domain language
- Never writes: `roadmap.md` (defer to `/ph-prioritize`), specs, engineering-owned paths (`docs/agents/`, root `CONTEXT.md`, `.scratch/`)
